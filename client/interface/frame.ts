import type { Part } from "./wire";

export interface Camera {
  position: readonly [number, number, number];
  yaw: number;
  pitch: number;
}

export interface DrawnTarget {
  time: number;
  span: readonly [number, number];
  position: readonly [number, number];
  state: "interpolated" | "extrapolated" | "held";
}

export interface ShotMark {
  id: number;
  quantum: number;
  guess: Part;
  decision: Part | null;
  asked: number | null;
  granted: number | null;
}

export interface HitMark {
  kind: "guess" | "confirmed" | "refused";
  part: Part;
}

export interface ShotNews {
  sequence: number;
  mark: HitMark;
}

export interface Rewind {
  asked: number;
  granted: number;
}

export interface NetcodeFigure {
  offset: number;
  lead: number;
  delay: number;
  predictionError: number;
  shot: number;
  body: number;
  head: number;
  refused: number;
  dropped: number;
}

export interface Frame {
  camera: Camera;
  target: DrawnTarget | null;
  news: { guess: ShotNews | null; verdict: ShotNews | null };
  rewind: Rewind | null;
  figure: NetcodeFigure;
}
