import type { Key } from "./wire";

export interface InputEvent {
  time: number;
  x: number;
  y: number;
  key: Key;
}

export const IDLE: Key = {
  forward: false,
  back: false,
  left: false,
  right: false,
  trigger: false,
};
