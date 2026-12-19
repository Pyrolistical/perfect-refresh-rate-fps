import { errorText } from "../library/error";
import * as json from "../library/json";
import { liveClock } from "./interface/clock";
import { CommonPartialModule } from "./interface/module";
import { Trace } from "./interface/replay";
import { encodeSetting, type Setting } from "./interface/wire";
import { WorkerLink } from "./link";
import { ClientNetcode } from "./netcode/netcode";
import { StageRenderer } from "./render/render";
import { replay } from "./replay";
import { requireFeature } from "./shell/feature";
import { HitMarker } from "./shell/hit-mark";
import { Overlay } from "./shell/overlay";
import { PageShell } from "./shell/shell";

function element<T extends Element>(name: string, kind: new () => T): T {
  const found = document.querySelector(name);
  if (!(found instanceof kind)) {
    throw new Error(`the page has no ${name}`);
  }
  return found;
}

function raise(renderer: StageRenderer): void {
  const [failure] = renderer.error();
  if (failure !== undefined) {
    throw new Error(failure);
  }
}

async function live(
  shell: PageShell,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
): Promise<void> {
  const adapter = await shell.start();
  const renderer = await StageRenderer.create(
    await adapter.requestDevice(),
    canvas,
  );
  const link = await WorkerLink.open(liveClock, { kind: "live" }, signal);
  const netcode = new ClientNetcode({
    clock: liveClock,
    link,
    input: shell.input,
    partial: await CommonPartialModule.load(),
  });
  const marker = new HitMarker();
  let sent: Setting | undefined;
  const present = () => {
    raise(renderer);
    if (signal.aborted) {
      return;
    }
    const knob = shell.knob.knob();
    if (sent?.tick !== knob.tick || sent.latency !== knob.latency) {
      sent = knob;
      link.send(encodeSetting(knob));
    }
    netcode.receive();
    const frame = netcode.frame();
    const time = liveClock();
    const mark = marker.mark(frame.news, time);
    const render = renderer.present({
      time,
      frame,
      cap: knob.cap,
      field: shell.knob.preference().field,
      mark,
      tint: shell.knob.tint(),
    });
    shell.show({ time, knob, frame, render, mark });
    requestAnimationFrame(present);
  };
  requestAnimationFrame(present);
}

async function page(): Promise<void> {
  const closed = new AbortController();
  addEventListener("pagehide", () => {
    closed.abort();
  });
  const canvas = element("canvas", HTMLCanvasElement);
  const output = element("#failure", HTMLOutputElement);
  const form = element("form", HTMLFormElement);
  const sheet = element("#sheet", HTMLCanvasElement);
  const label = element("#label", HTMLCanvasElement);
  const stop = (error: unknown) => {
    output.value ||= errorText(error);
    closed.abort();
  };
  addEventListener("error", ({ error, message }: ErrorEvent) => {
    stop(error ?? message);
  });
  addEventListener("unhandledrejection", ({ reason }) => {
    stop(reason);
  });
  const source = new URLSearchParams(location.search).get("replay");
  if (source === null) {
    const shell = PageShell.create(
      {
        stage: canvas,
        sheet,
        label,
        panel: {
          form,
          distance: element("#distance", HTMLInputElement),
          resolution: element("#resolution", HTMLInputElement),
          field: element("#field", HTMLInputElement),
          message: element("#message", HTMLOutputElement),
        },
      },
      closed.signal,
    );
    await live(shell, canvas, closed.signal);
    return;
  }
  form.remove();
  const adapter = await requireFeature();
  const renderer = await StageRenderer.create(
    await adapter.requestDevice(),
    canvas,
  );
  const response = await fetch(new URL(source, location.href), {
    signal: closed.signal,
  });
  if (!response.ok) {
    throw new Error(`${source} answered ${response.status}`);
  }
  const trace = json.text(Trace, await response.text(), source);
  const result = document.createElement("script");
  result.type = "application/json";
  result.id = "result";
  const overlay = Overlay.open({ sheet, label }, closed.signal);
  try {
    result.textContent = JSON.stringify(
      await replay(trace, renderer, closed.signal, (overview) => {
        overlay.show(overview, { overlay: true, tint: false });
      }),
    );
    document.body.append(result);
  } finally {
    raise(renderer);
  }
}

await page();
