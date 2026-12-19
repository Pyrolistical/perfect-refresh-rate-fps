import type { Colour } from "../../render/colour";
import {
  labelOf,
  type Opening,
  type Reading,
  type Row,
  sheetOf,
  SIZE,
} from "../reading";

const PERIOD = 100;
const EDGE = 12;
const LINE = 20;
const GAP = 10;
const COLUMN = { value: 246, key: 264 };
const FONT = "14px system-ui, sans-serif";
const INK = "oklch(96% 0.01 260)";
const QUIET = "oklch(82% 0.03 260)";
const PAPER = "oklch(20% 0.03 260 / 88%)";

class Surface {
  private scale = 0;

  private constructor(
    private readonly canvas: OffscreenCanvas,
    private readonly context: OffscreenCanvasRenderingContext2D,
    private readonly size: { width: number; height: number },
  ) {}

  static of(
    canvas: OffscreenCanvas,
    size: { width: number; height: number },
  ): Surface {
    const context = canvas.getContext("2d");
    if (context === null) {
      throw new Error("the canvas gives no 2d context");
    }
    return new Surface(canvas, context, size);
  }

  clear(scale: number): void {
    const { canvas, context, size } = this;
    if (scale !== this.scale) {
      this.scale = scale;
      canvas.width = Math.round(size.width * scale);
      canvas.height = Math.round(size.height * scale);
      context.scale(scale, scale);
      context.font = FONT;
      context.textBaseline = "middle";
    }
    context.clearRect(0, 0, size.width, size.height);
  }

  paper(width: number, height: number, x = 0): void {
    const { context } = this;
    context.fillStyle = PAPER;
    context.beginPath();
    context.roundRect(x, 0, width, height, 6);
    context.fill();
  }

  text(
    text: string,
    [x, y]: readonly [number, number],
    colour: string,
    align: CanvasTextAlign = "left",
  ): void {
    const { context } = this;
    context.fillStyle = colour;
    context.textAlign = align;
    context.fillText(text, x, y);
  }

  swatch(colour: Colour, [x, y]: readonly [number, number]): void {
    const { context } = this;
    context.fillStyle = `color(srgb-linear ${colour.join(" ")})`;
    context.fillRect(x, y - 6, 24, 12);
    context.strokeStyle = QUIET;
    context.strokeRect(x, y - 6, 24, 12);
  }

  measure(text: string): number {
    return this.context.measureText(text).width;
  }
}

class Painter {
  private newest: Reading | undefined;
  private resting = false;
  private label = "";
  private scale = 0;

  constructor(private readonly surface: Record<"sheet" | "label", Surface>) {}

  read(reading: Reading): void {
    this.newest = reading;
    const label = labelOf(reading.mark);
    if (label !== this.label || reading.scale !== this.scale) {
      this.label = label;
      this.scale = reading.scale;
      this.drawLabel(label, reading.scale);
    }
    if (!this.resting) {
      this.draw();
    }
  }

  private draw(): void {
    const { newest } = this;
    this.newest = undefined;
    this.resting = newest !== undefined;
    if (newest === undefined) {
      return;
    }
    this.drawSheet(sheetOf(newest), newest.scale);
    setTimeout(() => {
      this.draw();
    }, PERIOD);
  }

  private drawLabel(text: string, scale: number): void {
    const { label } = this.surface;
    const { width, height } = SIZE.label;
    label.clear(scale);
    if (text === "") {
      return;
    }
    const wide = label.measure(text) + 2 * EDGE;
    label.paper(wide, height, (width - wide) / 2);
    label.text(text, [width / 2, height / 2], INK, "center");
  }

  private drawSheet(group: readonly (readonly Row[])[], scale: number): void {
    const { sheet } = this.surface;
    sheet.clear(scale);
    if (!group.length) {
      return;
    }
    sheet.paper(
      SIZE.sheet.width,
      2 * EDGE + group.flat().length * LINE + (group.length - 1) * GAP,
    );
    let y = EDGE + LINE / 2;
    for (const row of group) {
      for (const { label, value, key, swatch } of row) {
        sheet.text(label, [EDGE, y], QUIET);
        sheet.text(value, [COLUMN.value, y], INK, "right");
        sheet.text(key, [COLUMN.key, y], INK);
        if (swatch !== null) {
          sheet.swatch(swatch, [COLUMN.key, y]);
        }
        y += LINE;
      }
      y += GAP;
    }
  }
}

let painter: Painter | undefined;

self.addEventListener(
  "message",
  ({ data }: MessageEvent<Opening | Reading>) => {
    if (data.kind === "open") {
      painter = new Painter({
        sheet: Surface.of(data.sheet, SIZE.sheet),
        label: Surface.of(data.label, SIZE.label),
      });
      return;
    }
    if (painter === undefined) {
      throw new Error("a reading came before the canvases");
    }
    painter.read(data);
  },
);
