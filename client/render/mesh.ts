import { constant, METRE } from "../interface/constant";
import { type Colour, oklch, shade } from "./colour";

type Vector = readonly [number, number, number];
type Axis = 0 | 1 | 2;
type Place = readonly [number, number];
type Corners = readonly [Place, Place, Place];

export type Vertex = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];
export type Triangle = readonly [Vertex, Vertex, Vertex];

const PLAIN: Place = [0.5, 0.5];
const QUAD = [
  [
    [0, 0],
    [1, 0],
    [1, 1],
  ],
  [
    [0, 0],
    [1, 1],
    [0, 1],
  ],
] as const;
const AXIS = [0, 1, 2] as const;
const NEXT = { 0: 1, 1: 2, 2: 0 } as const;
const LIGHT: Vector = [-0.36, -0.48, 0.8];

const PALETTE = {
  floor: oklch(0.5, 0.02, 260),
  west: oklch(0.5, 0.07, 250),
  east: oklch(0.64, 0.05, 285),
  south: oklch(0.44, 0.04, 260),
  north: oklch(0.57, 0.06, 262),
  cover: oklch(0.7, 0.06, 305),
  body: oklch(0.86, 0.07, 255),
  head: oklch(0.99, 0, 0),
  weapon: oklch(0.36, 0.03, 265),
  barrel: oklch(0.26, 0.02, 265),
} as const;

export const FLOATS = 8;

function lit(colour: Colour, normal: Vector): Colour {
  const facing =
    normal[0] * LIGHT[0] + normal[1] * LIGHT[1] + normal[2] * LIGHT[2];
  return shade(colour, 0.72 + 0.28 * facing);
}

function faces(corner: (place: Place) => Vertex): [Triangle, Triangle] {
  const face = ([first, second, third]: Corners): Triangle => [
    corner(first),
    corner(second),
    corner(third),
  ];
  return [face(QUAD[0]), face(QUAD[1])];
}

function turned([first, second, third]: Triangle): Triangle {
  return [third, second, first];
}

function box(
  least: Vector,
  most: Vector,
  colour: Colour,
  tile: number | null,
): Triangle[] {
  return AXIS.flatMap((axis) =>
    ([0, 1] as const).flatMap((side) => {
      const u = NEXT[axis];
      const v = NEXT[u];
      const normal: Vector = [
        axis === 0 ? 2 * side - 1 : 0,
        axis === 1 ? 2 * side - 1 : 0,
        axis === 2 ? 2 * side - 1 : 0,
      ];
      const [near, far] = faces(([first, second]) => {
        const pick = (index: Axis) => {
          const across = index === u ? first : second;
          const far = index === axis ? side : across;
          return (far === 1 ? most : least)[index];
        };
        const position: Vector = [pick(0), pick(1), pick(2)];
        const place: Place =
          tile === null
            ? PLAIN
            : [
                (position[u] - least[u]) / tile,
                (position[v] - least[v]) / tile,
              ];
        return [...position, ...lit(colour, normal), ...place];
      });
      return side === 1 ? [near, far] : [turned(far), turned(near)];
    }),
  );
}

function metre([x, y, z]: Vector): Vector {
  return [x / METRE, y / METRE, z / METRE];
}

function wall(name: string): { colour: Colour; tile: number } {
  switch (name) {
    case "west":
    case "east":
    case "south":
    case "north":
      return { colour: PALETTE[name], tile: 1 };
    default:
      return { colour: PALETTE.cover, tile: 0.5 };
  }
}

export function arena(): Triangle[] {
  const { width, depth } = constant.arena;
  return [
    ...faces(([east, north]) => {
      const place: Place = [(east * width) / METRE, (north * depth) / METRE];
      return [...place, 0, ...PALETTE.floor, ...place];
    }),
    ...constant.arena.box.flatMap(({ name, least, most }) => {
      const { colour, tile } = wall(name);
      return box(metre(least), metre(most), colour, tile);
    }),
  ];
}

function standing(
  [width, depth, height]: Vector,
  floor: number,
  colour: Colour,
): Triangle[] {
  return box(
    metre([-width / 2, -depth / 2, floor]),
    metre([width / 2, depth / 2, floor + height]),
    colour,
    null,
  );
}

export function target(): Triangle[] {
  const { body, head } = constant.target;
  return [
    ...standing(body.size, 0, PALETTE.body),
    ...standing(head.size, body.size[2], PALETTE.head),
  ];
}

export function weapon(): Triangle[] {
  const { weapon: frame, barrel } = PALETTE;
  return [
    ...box([0.048, -0.08, -0.17], [0.07, -0.05, -0.06], frame, null),
    ...box([0.0545, -0.066, -0.25], [0.0635, -0.057, -0.17], barrel, null),
    ...box([0.056, -0.05, -0.15], [0.062, -0.044, -0.08], barrel, null),
  ];
}
