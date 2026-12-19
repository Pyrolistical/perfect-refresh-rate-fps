import type { Frame, HitMark } from "./frame";

export interface RenderRequest {
  time: number;
  frame: Frame;
  cap: number | null;
  field: number;
  mark: HitMark | null;
  tint: boolean;
}

export interface RenderFigure {
  age: number;
  presented: number;
  full: number;
  stretched: number;
}

export interface Picture {
  width: number;
  height: number;
  rgba: Uint8Array<ArrayBuffer>;
}

export interface Difference {
  largest: number;
  bar: number;
}
