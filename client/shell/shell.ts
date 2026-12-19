import { errorText } from "../../library/error";
import type { Overview } from "../interface/shell";
import { EventInput } from "./event-input";
import { requireFeature } from "./feature";
import { actionOf } from "./key";
import { KnobStore } from "./knob-store";
import { LiveInput } from "./live-input";
import { Overlay } from "./overlay";
import { Panel, type PanelElement } from "./panel";

export interface PageElement {
  stage: HTMLCanvasElement;
  sheet: HTMLCanvasElement;
  label: HTMLCanvasElement;
  panel: PanelElement;
}

async function named(name: string, work: Promise<unknown>): Promise<void> {
  try {
    await work;
  } catch (error) {
    throw new Error(`${name}: ${errorText(error)}`, { cause: error });
  }
}

export class PageShell {
  private visible = true;
  private paused = true;
  private overlay: Overlay | undefined;

  private constructor(
    readonly input: EventInput,
    readonly knob: KnobStore,
    private readonly live: LiveInput,
    private readonly panel: Panel,
    private readonly element: PageElement,
    private readonly signal: AbortSignal,
  ) {}

  static create(element: PageElement, signal: AbortSignal): PageShell {
    const knob = KnobStore.load();
    const input = new EventInput([], () => knob.preference().sensitivity);
    return new PageShell(
      input,
      knob,
      new LiveInput(input),
      Panel.of(element.panel, knob),
      element,
      signal,
    );
  }

  async start(): Promise<GPUAdapter> {
    await this.panel.asked("");
    const adapter = await requireFeature();
    await this.enter();
    const { sheet, label } = this.element;
    this.overlay = Overlay.open({ sheet, label }, this.signal);
    this.listen();
    this.follow();
    return adapter;
  }

  show(overview: Overview): void {
    this.overlay?.show(overview, {
      overlay: this.visible,
      tint: this.knob.tint(),
    });
  }

  private locked(): boolean {
    return document.pointerLockElement === this.element.stage;
  }

  private async enter(): Promise<void> {
    const lock = named(
      "pointer lock with unadjustedMovement",
      this.element.stage.requestPointerLock({ unadjustedMovement: true }),
    );
    const full =
      document.fullscreenElement === null
        ? named(
            "fullscreen",
            document.documentElement.requestFullscreen({
              navigationUI: "hide",
            }),
          )
        : undefined;
    try {
      await Promise.all([lock, full]);
      await named("keyboard lock", navigator.keyboard.lock());
    } catch (error) {
      document.exitPointerLock();
      throw error;
    }
    this.paused = false;
  }

  private listen(): void {
    const { signal, live } = this;
    const press = (held: boolean, code: string, event: Event) => {
      if (!this.locked()) {
        return;
      }
      event.preventDefault();
      this.act(code, held, event);
    };
    document.addEventListener(
      "pointerrawupdate",
      (event) => {
        if (this.locked() && event instanceof PointerEvent) {
          live.move(event);
        }
      },
      { signal },
    );
    for (const [name, held] of [
      ["keydown", true],
      ["keyup", false],
    ] as const) {
      document.addEventListener(
        name,
        (event) => {
          press(held, event.code, event);
        },
        { signal },
      );
    }
    for (const [name, held] of [
      ["mousedown", true],
      ["mouseup", false],
    ] as const) {
      document.addEventListener(
        name,
        (event) => {
          press(held, `Mouse${event.button}`, event);
        },
        { signal },
      );
    }
    document.addEventListener(
      "pointerlockchange",
      (event) => {
        if (!this.locked()) {
          live.release(event.timeStamp);
          this.follow();
        }
      },
      { signal },
    );
  }

  private act(code: string, held: boolean, event: Event): void {
    const action = actionOf(code);
    const repeated = event instanceof KeyboardEvent && event.repeat;
    if (action?.kind === "hold") {
      if (!repeated) {
        this.live.hold(action.key, held, event.timeStamp);
      }
      return;
    }
    if (action === null || !held) {
      return;
    }
    if (action.kind === "step") {
      this.knob.step(action.knob, action.by);
      return;
    }
    if (repeated) {
      return;
    }
    if (action.kind === "pause") {
      document.exitPointerLock();
    } else if (action.view === "tint") {
      this.knob.toggleTint();
    } else {
      this.visible = !this.visible;
    }
  }

  private follow(): void {
    if (!this.locked() && !this.paused) {
      this.paused = true;
      void this.resume();
    }
  }

  private async resume(): Promise<void> {
    let message = "Paused";
    while (this.paused) {
      await this.panel.asked(message);
      try {
        await this.enter();
      } catch (error) {
        console.error(error);
        message = errorText(error);
      }
    }
    this.follow();
  }
}
