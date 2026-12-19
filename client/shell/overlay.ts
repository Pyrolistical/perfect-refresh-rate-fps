import type { Overview } from "../interface/shell";
import { type Opening, type Reading, SIZE } from "./reading";

const WINDOW = 1_000_000;

class Rate {
  private readonly time: number[] = [];

  present(time: number): number | null {
    this.time.push(time);
    this.time.splice(
      0,
      this.time.findIndex((shown) => time - shown <= WINDOW),
    );
    const span = time - (this.time[0] ?? time);
    return span === 0 ? null : ((this.time.length - 1) * 1_000_000) / span;
  }
}

function offscreen(
  canvas: HTMLCanvasElement,
  { width, height }: { width: number; height: number },
): OffscreenCanvas {
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  return canvas.transferControlToOffscreen();
}

export class Overlay {
  private readonly rate = new Rate();

  private constructor(private readonly worker: Worker) {}

  static open(
    canvas: Record<"sheet" | "label", HTMLCanvasElement>,
    signal: AbortSignal,
  ): Overlay {
    const worker = new Worker(new URL("overlay-worker.js", location.href), {
      type: "module",
    });
    worker.addEventListener("error", ({ message }) => {
      throw new Error(`overlay: ${message}`);
    });
    signal.addEventListener("abort", () => {
      worker.terminate();
    });
    const opening: Opening = {
      kind: "open",
      sheet: offscreen(canvas.sheet, SIZE.sheet),
      label: offscreen(canvas.label, SIZE.label),
    };
    worker.postMessage(opening, [opening.sheet, opening.label]);
    return new Overlay(worker);
  }

  show(
    { time, knob, frame, render, mark }: Overview,
    view: { overlay: boolean; tint: boolean },
  ): void {
    const reading: Reading = {
      kind: "reading",
      scale: devicePixelRatio,
      ...view,
      knob,
      rate: this.rate.present(time),
      age: render.age,
      figure: frame.figure,
      target: frame.target?.state ?? null,
      rewind: frame.rewind,
      mark,
    };
    this.worker.postMessage(reading);
  }
}
