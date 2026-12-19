import { constant, UNIT } from "./interface/constant";
import type { DrawnTarget, NetcodeFigure } from "./interface/frame";
import type { Knob } from "./interface/knob";
import { CommonPartialModule } from "./interface/module";
import type { RenderFigure } from "./interface/renderer";
import type { ReplayResult, Trace } from "./interface/replay";
import type { Overview } from "./interface/shell";
import { encodeSetting } from "./interface/wire";
import { WorkerLink } from "./link";
import { ClientNetcode } from "./netcode/netcode";
import type { StageRenderer } from "./render/render";
import { EventInput } from "./shell/event-input";
import { HitMarker } from "./shell/hit-mark";
import { START } from "./shell/knob-store";

const SETTLE = 1_000_000;
const FLIGHT = 8;

async function digest(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)).toHex();
}

function step(
  path: readonly number[],
  quantum: number,
): { x: number; travel: number } {
  const x = path[quantum];
  const next = path[quantum + 1];
  if (x === undefined || next === undefined) {
    throw new Error(`the path table ends before quantum ${quantum + 1}`);
  }
  return { x, travel: next - x };
}

function measureInterpolation(
  path: readonly number[],
  { time, span, position }: DrawnTarget,
  error: { between: number; across: number },
): void {
  const at = Math.floor(time / constant.quantum);
  const from = step(path, at);
  const truth =
    from.x +
    Math.trunc((from.travel * (time % constant.quantum)) / constant.quantum);
  const [first, last] = span;
  const heading = Math.sign(step(path, first).travel);
  let kind: keyof typeof error = "between";
  for (let index = first + 1; index < last; index += 1) {
    if (Math.sign(step(path, index).travel) !== heading) {
      kind = "across";
    }
  }
  error[kind] = Math.max(
    error[kind],
    Math.abs(position[0] * UNIT.metre - truth),
  );
}

export async function replay(
  trace: Trace,
  renderer: StageRenderer,
  signal: AbortSignal,
  show: (overview: Overview) => void,
): Promise<ReplayResult> {
  let now = 0;
  const clock = () => now;
  const marker = new HitMarker();
  const link = await WorkerLink.open(
    clock,
    { kind: "replay", offset: trace.offset },
    signal,
  );
  const netcode = new ClientNetcode({
    clock,
    link,
    input: new EventInput([...trace.event], () => trace.preference.sensitivity),
    partial: await CommonPartialModule.load(),
  });
  const change = [...trace.knob];
  const server = new Map<number, string>();
  const interpolation = trace.path.length ? { between: 0, across: 0 } : null;
  let clockError: number | null = null;
  const flight: Promise<void>[] = [];
  let knob: Knob = START;
  let figure: NetcodeFigure | undefined;
  let render: RenderFigure | undefined;
  for (let quantum = 1; quantum <= trace.length; quantum += 1) {
    const time = quantum * constant.quantum;
    now = time;
    const stepped = await link.step(time);
    server.set(stepped.quantum, stepped.hash);
    netcode.receive();
    while (change[0] !== undefined && change[0].time < time) {
      const { cap, tick, latency } = change[0];
      knob = { cap, tick, latency };
      link.send(encodeSetting(knob));
      change.shift();
    }
    if (
      Math.floor(time / trace.refresh) ===
      Math.floor((time - constant.quantum) / trace.refresh)
    ) {
      continue;
    }
    if (flight.length === FLIGHT) {
      await flight.shift();
    }
    const frame = netcode.frame();
    const mark = marker.mark(frame.news, time);
    render = renderer.present({
      time,
      frame,
      cap: knob.cap,
      field: trace.preference.field,
      mark,
      tint: false,
    });
    show({ time, knob, frame, render, mark });
    flight.push(renderer.submitted());
    figure = frame.figure;
    if (interpolation && frame.target?.state === "interpolated") {
      measureInterpolation(trace.path, frame.target, interpolation);
    }
    if (time >= SETTLE) {
      clockError = Math.max(
        clockError ?? 0,
        Math.abs(figure.offset - trace.offset),
      );
    }
  }
  if (figure === undefined || render === undefined) {
    throw new Error("the trace presents no frame");
  }
  const { predicted, shot } = netcode.summary();
  const { picture, stretched } = await renderer.read();
  const { width, height, rgba } = picture;
  const hash = server.get(predicted.quantum);
  if (hash === undefined) {
    throw new Error("the trace ends before a snapshot arrives");
  }
  return {
    hash: { client: predicted, server: { quantum: predicted.quantum, hash } },
    shot,
    error: {
      prediction: figure.predictionError,
      interpolation,
      clock: clockError,
    },
    figure,
    render: {
      ...render,
      stretched,
      picture: { width, height, digest: await digest(rgba) },
      difference: await renderer.difference(),
      error: renderer.error(),
    },
  };
}
