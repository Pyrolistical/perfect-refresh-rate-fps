export interface Arrival {
  time: number;
  bytes: Uint8Array;
}

export type Command =
  | { kind: "live" }
  | { kind: "replay"; offset: number }
  | { kind: "step"; time: number };

export interface Stepped {
  quantum: number;
  hash: string;
}

export type Reply =
  | { kind: "ready" }
  | ({ kind: "stepped" } & Stepped)
  | { kind: "failed"; message: string };
