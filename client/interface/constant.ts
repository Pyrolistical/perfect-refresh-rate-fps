import * as json from "../../library/json";

declare const CONSTANT: unknown;

const Count = json.integer(0);
const Signed = json.integer(-(2 ** 31));
const Vector = json.triple(Signed);

const Constant = json.exactObject({
  quantum: Count,
  rewind: json.exactObject({ cap: Count }),
  format: json.exactObject({
    position: Count,
    geometry: Count,
    direction: Count,
  }),
  arena: json.exactObject({
    width: Count,
    depth: Count,
    box: json.array(
      json.exactObject({ name: json.string, least: Vector, most: Vector }),
    ),
  }),
  player: json.exactObject({
    size: Vector,
    eye: Count,
    spawn: json.exactObject({
      x: Signed,
      y: Signed,
      yaw: Signed,
      pitch: Signed,
    }),
    pitch: Count,
    speed: Count,
    acceleration: Count,
  }),
  target: json.exactObject({
    body: json.exactObject({ size: Vector }),
    head: json.exactObject({ size: Vector }),
    line: json.exactObject({ y: Signed, least: Signed, most: Signed }),
    start: json.exactObject({ x: Signed, direction: Signed }),
    speed: Count,
    reversal: json.exactObject({ least: Count, most: Count, seed: Count }),
  }),
  weapon: json.exactObject({ range: Count, cooldown: Count }),
  view: json.exactObject({
    field: Count,
    width: Count,
    height: Count,
    count: Count,
  }),
  interpolation: json.exactObject({ delay: Count, extrapolation: Count }),
  knob: json.exactObject({
    cap: json.array(Count),
    tick: json.exactObject({ value: json.array(Count), start: Count }),
    latency: json.exactObject({ most: Count, step: Count, start: Count }),
  }),
});

export const constant = Constant(CONSTANT, "constant");

export const METRE = 1000;
export const DEGREE = 1000;
export const TURN = 360 * DEGREE;
export const UNIT = {
  metre: 2 ** constant.format.position,
  turn: 2 ** 32,
} as const;
