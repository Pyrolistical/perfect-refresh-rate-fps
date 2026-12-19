import type { Frame, HitMark } from "./frame";
import type { Knob } from "./knob";
import type { RenderFigure } from "./renderer";

export interface Overview {
  time: number;
  knob: Knob;
  frame: Frame;
  render: RenderFigure;
  mark: HitMark | null;
}
