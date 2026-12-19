import type { Knob } from "../interface/knob";
import type { Key } from "../interface/wire";

type Action =
  | { kind: "hold"; key: keyof Key }
  | { kind: "step"; knob: keyof Knob; by: 1 | -1 }
  | { kind: "toggle"; view: "overlay" | "tint" }
  | { kind: "pause" };

interface Binding {
  code: string;
  cap: string;
  action: Action;
}

interface Group {
  does: string;
  binding: readonly Binding[];
}

export interface Legend {
  does: string;
  cap: string;
}

function move(cap: string, key: keyof Key): Binding {
  return { code: `Key${cap}`, cap, action: { kind: "hold", key } };
}

function steps(knob: keyof Knob, down: number, up: number): Binding[] {
  return [
    {
      code: `Digit${down}`,
      cap: `${down} −`,
      action: { kind: "step", knob, by: -1 },
    },
    {
      code: `Digit${up}`,
      cap: `${up} +`,
      action: { kind: "step", knob, by: 1 },
    },
  ];
}

const KNOB: Record<keyof Knob, Group> = {
  cap: { does: "Frame rate cap", binding: steps("cap", 1, 2) },
  tick: { does: "Server tick", binding: steps("tick", 3, 4) },
  latency: { does: "Fake latency", binding: steps("latency", 5, 6) },
};

const OTHER: readonly Group[] = [
  {
    does: "Move",
    binding: [
      move("W", "forward"),
      move("A", "left"),
      move("S", "back"),
      move("D", "right"),
    ],
  },
  {
    does: "Fire",
    binding: [
      {
        code: "Mouse0",
        cap: "Left button",
        action: { kind: "hold", key: "trigger" },
      },
    ],
  },
  {
    does: "Show or hide this",
    binding: [
      { code: "Tab", cap: "Tab", action: { kind: "toggle", view: "overlay" } },
    ],
  },
  {
    does: "Tint invented pixels",
    binding: [
      { code: "KeyT", cap: "T", action: { kind: "toggle", view: "tint" } },
    ],
  },
  {
    does: "Pause, settings",
    binding: [{ code: "Escape", cap: "Esc", action: { kind: "pause" } }],
  },
];

const ACTION = new Map(
  [...Object.values(KNOB), ...OTHER].flatMap(({ binding }) =>
    binding.map(({ code, action }) => [code, action] as const),
  ),
);

function legend({ does, binding }: Group): Legend {
  return { does, cap: binding.map(({ cap }) => cap).join("  ") };
}

export const LEGEND = {
  knob: {
    cap: legend(KNOB.cap),
    tick: legend(KNOB.tick),
    latency: legend(KNOB.latency),
  },
  other: OTHER.map(legend),
};

export function actionOf(code: string): Action | null {
  return ACTION.get(code) ?? null;
}
