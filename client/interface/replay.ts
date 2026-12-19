import * as json from "../../library/json";
import type { NetcodeFigure, ShotMark } from "./frame";
import type { Stepped } from "./link";
import type { Difference, RenderFigure } from "./renderer";

const Time = json.integer(0);
const Count = json.integer(-(2 ** 31));

export const Trace = json.exactObject({
  length: json.integer(1),
  refresh: json.integer(1),
  offset: Time,
  preference: json.exactObject({
    sensitivity: json.number,
    field: json.number,
  }),
  knob: json.array(
    json.exactObject({
      time: Time,
      cap: json.nullable(json.integer(1)),
      tick: json.integer(1),
      latency: Time,
    }),
  ),
  event: json.array(
    json.exactObject({
      time: Time,
      x: Count,
      y: Count,
      key: json.exactObject({
        forward: json.boolean,
        back: json.boolean,
        left: json.boolean,
        right: json.boolean,
        trigger: json.boolean,
      }),
    }),
  ),
  path: json.array(Time),
});
export type Trace = ReturnType<typeof Trace>;

export interface ReplayResult {
  hash: { client: Stepped; server: Stepped };
  shot: readonly ShotMark[];
  error: {
    prediction: number;
    interpolation: { between: number; across: number } | null;
    clock: number | null;
  };
  figure: NetcodeFigure;
  render: RenderFigure & {
    picture: { width: number; height: number; digest: string };
    difference: Difference | null;
    error: readonly string[];
  };
}
