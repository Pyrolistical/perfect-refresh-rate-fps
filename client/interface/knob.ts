import type { Setting } from "./wire";

export interface Knob extends Setting {
  cap: number | null;
}

export interface Preference {
  sensitivity: number;
  field: number;
}
