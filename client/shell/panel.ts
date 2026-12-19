import { DEGREE } from "../interface/constant";
import { type KnobStore, LIMIT } from "./knob-store";

export interface PanelElement {
  form: HTMLFormElement;
  distance: HTMLInputElement;
  resolution: HTMLInputElement;
  field: HTMLInputElement;
  message: HTMLOutputElement;
}

export class Panel {
  private constructor(
    private readonly element: PanelElement,
    private readonly store: KnobStore,
  ) {}

  static of(element: PanelElement, store: KnobStore): Panel {
    const { distance, resolution, field } = element;
    const setting = store.setting();
    distance.min = String(LIMIT.distance.least);
    distance.max = String(LIMIT.distance.most);
    distance.valueAsNumber = setting.distance;
    resolution.min = String(LIMIT.resolution.least);
    resolution.max = String(LIMIT.resolution.most);
    resolution.valueAsNumber = setting.resolution;
    field.min = String(LIMIT.field.least / DEGREE);
    field.max = String(LIMIT.field.most / DEGREE);
    field.valueAsNumber = setting.field / DEGREE;
    return new Panel(element, store);
  }

  async asked(message: string): Promise<void> {
    const { form, distance, resolution, field } = this.element;
    const submitted = Promise.withResolvers<undefined>();
    this.element.message.value = message;
    form.hidden = false;
    form.addEventListener(
      "submit",
      (event) => {
        event.preventDefault();
        submitted.resolve(undefined);
      },
      { once: true },
    );
    await submitted.promise;
    form.hidden = true;
    this.store.set({
      distance: distance.valueAsNumber,
      resolution: resolution.valueAsNumber,
      field: Math.round(field.valueAsNumber * DEGREE),
    });
  }
}
