import * as json from "../../library/json";
import { constant, DEGREE, TURN } from "../interface/constant";
import type { Knob, Preference } from "../interface/knob";

const NAME = "perfect-refresh-rate-fps";
const INCH = 2.54;

const VALUE: { [K in keyof Knob]: readonly Knob[K][] } = {
  cap: [...constant.knob.cap, null],
  tick: constant.knob.tick.value,
  latency: Array.from(
    { length: constant.knob.latency.most / constant.knob.latency.step + 1 },
    (_, index) => index * constant.knob.latency.step,
  ),
};

export const LIMIT = {
  distance: { least: 1, most: 200 },
  resolution: { least: 100, most: 50_000 },
  field: { least: 60 * DEGREE, most: 140 * DEGREE },
};

export const START: Knob = {
  cap: null,
  tick: constant.knob.tick.start,
  latency: constant.knob.latency.start,
};

function among<T>(values: readonly T[]): (value: T, path: string) => void {
  return (value, path) => {
    if (!values.includes(value)) {
      throw new Error(`${path}: expected one of ${values.join(", ")}`);
    }
  };
}

function within({
  least,
  most,
}: {
  least: number;
  most: number;
}): (value: number, path: string) => void {
  return (value, path) => {
    if (value < least || value > most) {
      throw new Error(`${path}: expected ${least} to ${most}`);
    }
  };
}

const Setting = json.exactObject({
  distance: json.refine(json.number, within(LIMIT.distance)),
  resolution: json.refine(json.integer(1), within(LIMIT.resolution)),
  field: json.refine(json.integer(0), within(LIMIT.field)),
});
export type Setting = ReturnType<typeof Setting>;

const Stored = json.exactObject({
  knob: json.exactObject({
    cap: json.refine(json.nullable(json.integer(1)), among(VALUE.cap)),
    tick: json.refine(json.integer(1), among(VALUE.tick)),
    latency: json.refine(json.integer(0), among(VALUE.latency)),
  }),
  setting: Setting,
});
type Stored = ReturnType<typeof Stored>;

function preferenceOf({ distance, resolution, field }: Setting): Preference {
  return {
    sensitivity: (TURN * INCH) / (constant.view.count * resolution * distance),
    field,
  };
}

function next<T>(values: readonly T[], value: T, by: 1 | -1): T {
  const reached = values[values.indexOf(value) + by];
  return reached === undefined ? value : reached;
}

export class KnobStore {
  private preferred: Preference;
  private tinted = false;

  private constructor(private stored: Stored) {
    this.preferred = preferenceOf(stored.setting);
  }

  static load(): KnobStore {
    const text = localStorage.getItem(NAME);
    return new KnobStore(
      text === null
        ? {
            knob: START,
            setting: {
              distance: 52,
              resolution: 800,
              field: constant.view.field,
            },
          }
        : json.text(Stored, text, `localStorage ${NAME}`),
    );
  }

  knob(): Knob {
    return this.stored.knob;
  }

  preference(): Preference {
    return this.preferred;
  }

  setting(): Setting {
    return this.stored.setting;
  }

  tint(): boolean {
    return this.tinted;
  }

  toggleTint(): void {
    this.tinted = !this.tinted;
  }

  step<K extends keyof Knob>(name: K, by: 1 | -1): void {
    const { knob } = this.stored;
    this.save({
      ...this.stored,
      knob: { ...knob, [name]: next(VALUE[name], knob[name], by) },
    });
  }

  set(setting: Setting): void {
    this.save({ ...this.stored, setting: Setting(setting, "settings") });
  }

  private save(stored: Stored): void {
    this.stored = stored;
    this.preferred = preferenceOf(stored.setting);
    localStorage.setItem(NAME, JSON.stringify(this.stored));
  }
}
