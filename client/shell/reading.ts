import { METRE, UNIT } from "../interface/constant";
import type {
  DrawnTarget,
  HitMark,
  NetcodeFigure,
  Rewind,
} from "../interface/frame";
import type { Knob } from "../interface/knob";
import type { Part } from "../interface/wire";
import { BEYOND, type Colour, STRETCHED } from "../render/colour";
import { LEGEND } from "./key";

export interface Reading {
  kind: "reading";
  scale: number;
  overlay: boolean;
  tint: boolean;
  knob: Knob;
  rate: number | null;
  age: number;
  figure: NetcodeFigure;
  target: DrawnTarget["state"] | null;
  rewind: Rewind | null;
  mark: HitMark | null;
}

export const SIZE = {
  sheet: { width: 396, height: 560 },
  label: { width: 360, height: 28 },
} as const;

export interface Opening {
  kind: "open";
  sheet: OffscreenCanvas;
  label: OffscreenCanvas;
}

export interface Row {
  label: string;
  value: string;
  key: string;
  swatch: Colour | null;
}

const PART: Record<Part, string> = {
  none: "miss",
  arena: "miss",
  body: "body hit",
  head: "head hit",
};

const MARK: Record<HitMark["kind"], string> = {
  guess: "Guess: ",
  confirmed: "Confirmed: ",
  refused: "Refused: server saw ",
};

function row(
  label: string,
  value: string,
  key = "",
  swatch: Colour | null = null,
): Row {
  return { label, value, key, swatch };
}

const OTHER = LEGEND.other.map(({ does, cap }) => row(does, "", cap));
const TINT = [
  row("Stretched", "", "", STRETCHED),
  row("Beyond the cached view", "", "", BEYOND),
];

function millisecond(time: number | undefined): string {
  return time === undefined ? "none" : `${(time / 1000).toFixed(1)} ms`;
}

function knobRow(knob: Knob): Row[] {
  const value: Record<keyof Knob, string> = {
    cap: knob.cap === null ? "none" : `${knob.cap} Hz`,
    tick: `${knob.tick} ms`,
    latency: `${knob.latency} ms`,
  };
  return (["cap", "tick", "latency"] as const).map((name) =>
    row(LEGEND.knob[name].does, value[name], LEGEND.knob[name].cap),
  );
}

function figureRow({ rate, age, figure, target, rewind }: Reading): Row[] {
  const error = (figure.predictionError / UNIT.metre) * METRE;
  return Object.entries({
    "Display rate": rate === null ? "none" : `${rate.toFixed(1)} Hz`,
    "Environment age": millisecond(age),
    "Prediction error": `${error.toFixed(3)} mm`,
    "Interpolation delay": millisecond(figure.delay),
    "Target drawn": target ?? "none",
    "Last rewind asked": millisecond(rewind?.asked),
    "Last rewind got": millisecond(rewind?.granted),
    Shots: String(figure.shot),
    "Body hits": String(figure.body),
    "Head hits": String(figure.head),
    "Refused guesses": String(figure.refused),
  }).map(([label, value]) => row(label, value));
}

export function sheetOf(reading: Reading): Row[][] {
  const tint = reading.tint ? [TINT] : [];
  return reading.overlay
    ? [knobRow(reading.knob), figureRow(reading), OTHER, ...tint]
    : tint;
}

export function labelOf(mark: HitMark | null): string {
  return mark === null ? "" : `${MARK[mark.kind]}${PART[mark.part]}`;
}
