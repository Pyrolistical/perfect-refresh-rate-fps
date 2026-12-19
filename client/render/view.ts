import { constant, TURN } from "../interface/constant";
import type { Camera } from "../interface/frame";
import type { Plane } from "./clip";

type Vector = readonly [number, number, number];
type Clip = readonly [number, number, number];
type Column = readonly [number, number, number, number];

export type Matrix = readonly [Column, Column, Column, Column];

export interface Window {
  left: number;
  top: number;
  width: number;
  height: number;
}

export const NEAR = 0.05;
const MARGIN = 1.1;

function dot(a: Vector, b: Vector): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function over([x, y, w]: Clip, by: number): Clip {
  return [x / by, y / by, w / by];
}

function column([x, y, w]: Clip, depth: number): Column {
  return [x, y, depth, w];
}

export function focal(height: number, field: number): number {
  const { view } = constant;
  return (
    (height * view.width) /
    (2 * view.height * Math.tan((field * Math.PI) / TURN))
  );
}

export class View {
  private constructor(
    private readonly position: Vector,
    private readonly right: Vector,
    private readonly up: Vector,
    private readonly forward: Vector,
    private readonly scale: readonly [number, number],
    private readonly centre: readonly [number, number],
  ) {}

  static of(
    { position, yaw, pitch }: Camera,
    size: readonly [number, number],
    pixels: number,
    window: Window,
  ): View {
    const [sine, cosine] = [Math.sin(yaw), Math.cos(yaw)];
    const [rise, level] = [Math.sin(pitch), Math.cos(pitch)];
    return new View(
      position,
      [sine, -cosine, 0],
      [-rise * cosine, -rise * sine, level],
      [level * cosine, level * sine, rise],
      [(2 * pixels) / window.width, (2 * pixels) / window.height],
      [
        (size[0] - 2 * window.left) / window.width - 1,
        1 - (size[1] - 2 * window.top) / window.height,
      ],
    );
  }

  world(offset: Vector = [0, 0, 0]): Float32Array<ArrayBuffer> {
    const { position } = this;
    const [x, y, w] = this.project([
      offset[0] - position[0],
      offset[1] - position[1],
      offset[2] - position[2],
    ]);
    const axis = (vector: Vector) => {
      const clip = this.project(vector);
      return [clip[0], clip[1], 0, clip[2]];
    };
    return new Float32Array([
      ...axis([1, 0, 0]),
      ...axis([0, 1, 0]),
      ...axis([0, 0, 1]),
      ...[x, y, NEAR, w],
    ]);
  }

  side(): Plane[] {
    const plane =
      (axis: 0 | 1, sign: number): Plane =>
      (x, y, z) => {
        const { position } = this;
        const clip = this.project([
          x - position[0],
          y - position[1],
          z - position[2],
        ]);
        return clip[2] * MARGIN + sign * clip[axis];
      };
    return [plane(0, 1), plane(0, -1), plane(1, 1), plane(1, -1)];
  }

  held(): Float32Array<ArrayBuffer> {
    const { scale, centre } = this;
    return new Float32Array([
      ...[scale[0], 0, 0, 0],
      ...[0, scale[1], 0, 0],
      ...[-centre[0], -centre[1], 0, -1],
      ...[0, 0, NEAR, 0],
    ]);
  }

  reproject(to: View): Matrix {
    const { scale, centre, position } = this;
    const across = over(to.project(this.right), scale[0]);
    const along = over(to.project(this.up), scale[1]);
    const forward = to.project(this.forward);
    const moved = to.project([
      position[0] - to.position[0],
      position[1] - to.position[1],
      position[2] - to.position[2],
    ]);
    return [
      column(across, 0),
      column(along, 0),
      column(over(moved, NEAR), 1),
      column(
        [
          forward[0] - centre[0] * across[0] - centre[1] * along[0],
          forward[1] - centre[0] * across[1] - centre[1] * along[1],
          forward[2] - centre[0] * across[2] - centre[1] * along[2],
        ],
        0,
      ),
    ];
  }

  private project(vector: Vector): Clip {
    const distance = dot(this.forward, vector);
    return [
      this.scale[0] * dot(this.right, vector) + this.centre[0] * distance,
      this.scale[1] * dot(this.up, vector) + this.centre[1] * distance,
      distance,
    ];
  }
}
