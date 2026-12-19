export interface Codec<T> {
  readonly size: number;
  read(view: DataView, offset: number): T;
  write(view: DataView, offset: number, value: T): void;
}

type Value<C> = C extends Codec<infer T> ? T : never;

const u32: Codec<number> = {
  size: 4,
  read: (view, offset) => view.getUint32(offset, true),
  write: (view, offset, value) => {
    view.setUint32(offset, value, true);
  },
};

const i32: Codec<number> = {
  size: 4,
  read: (view, offset) => view.getInt32(offset, true),
  write: (view, offset, value) => {
    view.setInt32(offset, value, true);
  },
};

const i64: Codec<bigint> = {
  size: 8,
  read: (view, offset) => view.getBigInt64(offset, true),
  write: (view, offset, value) => {
    view.setBigInt64(offset, value, true);
  },
};

const time: Codec<number> = {
  size: 8,
  read: (view, offset) => Number(view.getBigUint64(offset, true)),
  write: (view, offset, value) => {
    view.setBigUint64(offset, BigInt(value), true);
  },
};

function pair<T>(item: Codec<T>): Codec<readonly [T, T]> {
  return {
    size: 2 * item.size,
    read: (view, offset) => [
      item.read(view, offset),
      item.read(view, offset + item.size),
    ],
    write: (view, offset, [first, second]) => {
      item.write(view, offset, first);
      item.write(view, offset + item.size, second);
    },
  };
}

function triple<T>(item: Codec<T>): Codec<readonly [T, T, T]> {
  return {
    size: 3 * item.size,
    read: (view, offset) => [
      item.read(view, offset),
      item.read(view, offset + item.size),
      item.read(view, offset + 2 * item.size),
    ],
    write: (view, offset, [first, second, third]) => {
      item.write(view, offset, first);
      item.write(view, offset + item.size, second);
      item.write(view, offset + 2 * item.size, third);
    },
  };
}

function bits<const N extends string>(
  name: readonly N[],
): Codec<Record<N, boolean>> {
  return {
    size: 1,
    read: (view, offset) => {
      const byte = view.getUint8(offset);
      return Object.fromEntries(
        name.map((item, bit) => [item, ((byte >> bit) & 1) === 1]),
      ) as Record<N, boolean>;
    },
    write: (view, offset, value) => {
      view.setUint8(
        offset,
        name.reduce(
          (byte, item, bit) => byte | (value[item] ? 1 << bit : 0),
          0,
        ),
      );
    },
  };
}

function enumeration<const N extends string>(
  kind: string,
  name: readonly N[],
): Codec<N> {
  return {
    size: 1,
    read: (view, offset) => {
      const code = view.getUint8(offset);
      const item = name[code];
      if (item === undefined) {
        throw new Error(`no ${kind} ${code}`);
      }
      return item;
    },
    write: (view, offset, value) => {
      view.setUint8(offset, name.indexOf(value));
    },
  };
}

function struct<T extends Record<string, unknown>>(field: {
  [K in keyof T]: Codec<T[K]>;
}): Codec<T> {
  let size = 0;
  const part = Object.entries<Codec<unknown>>(field).map(([name, codec]) => {
    const at = size;
    size += codec.size;
    return { name, codec, at };
  });
  return {
    size,
    read: (view, offset) =>
      Object.fromEntries(
        part.map(({ name, codec, at }) => [
          name,
          codec.read(view, offset + at),
        ]),
      ) as T,
    write: (view, offset, value) => {
      for (const { name, codec, at } of part) {
        codec.write(view, offset + at, value[name]);
      }
    },
  };
}

const KIND = { batch: 1, setting: 2, snapshot: 3 } as const;

export const Part = enumeration("part", ["none", "body", "head", "arena"]);
export type Part = Value<typeof Part>;

export const Pair = pair(i64);
export type Pair = Value<typeof Pair>;

export const Span = pair(Pair);

export const Key = bits(["forward", "back", "left", "right", "trigger"]);
export type Key = Value<typeof Key>;

export const View = struct({ snapshot: u32, elapsed: u32 });
export type View = Value<typeof View>;

export const Input = struct({
  before: pair(i32),
  after: pair(i32),
  scale: u32,
  key: Key,
  view: View,
});
export type Input = Value<typeof Input>;

export const State = struct({
  quantum: u32,
  position: Pair,
  velocity: Pair,
  yaw: u32,
  pitch: i32,
  cooldown: u32,
  shot: u32,
});
export type State = Value<typeof State>;

export const Ray = struct({ origin: triple(i32), direction: triple(i32) });
export type Ray = Value<typeof Ray>;

export const Aim = struct({ ray: Ray, target: Pair });

export const Shot = struct({ id: u32, quantum: u32, ray: Ray, view: View });
export type Shot = Value<typeof Shot>;

export const Hit = struct({ part: Part, distance: u32 });
export type Hit = Value<typeof Hit>;

export const Pose = struct({ eye: triple(i64), yaw: u32, pitch: i32 });
export type Pose = Value<typeof Pose>;

const Setting = struct({ tick: u32, latency: u32 });
export type Setting = Value<typeof Setting>;

const Decision = struct({
  shot: u32,
  quantum: u32,
  hit: Hit,
  asked: u32,
  granted: u32,
  target: Pair,
});
export type Decision = Value<typeof Decision>;

const BatchHead = struct({
  sent: time,
  acknowledged: u32,
  first: u32,
  count: u32,
});
export interface Batch extends Omit<Value<typeof BatchHead>, "count"> {
  input: readonly Input[];
}

const SnapshotHead = struct({
  id: u32,
  interval: u32,
  state: State,
  target: Pair,
  held: u32,
  slack: i32,
  echo: struct({ sent: time, received: time, time }),
  dropped: struct({ duplicate: u32, late: u32, refused: u32 }),
  count: u32,
});
export interface Snapshot extends Omit<Value<typeof SnapshotHead>, "count"> {
  decision: readonly Decision[];
}

function sized(view: DataView, size: number): void {
  if (view.byteLength !== size) {
    throw new Error(`${view.byteLength} bytes hold a message of ${size}`);
  }
}

function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function message(kind: number, size: number): DataView<ArrayBuffer> {
  const view = new DataView(new ArrayBuffer(1 + size));
  view.setUint8(0, kind);
  return view;
}

export function decode<T>(codec: Codec<T>, bytes: Uint8Array): T {
  const view = viewOf(bytes);
  sized(view, codec.size);
  return codec.read(view, 0);
}

export function encodeBatch({
  input,
  ...head
}: Batch): Uint8Array<ArrayBuffer> {
  const view = message(KIND.batch, BatchHead.size + input.length * Input.size);
  BatchHead.write(view, 1, { ...head, count: input.length });
  input.forEach((item, index) => {
    Input.write(view, 1 + BatchHead.size + index * Input.size, item);
  });
  return new Uint8Array(view.buffer);
}

export function encodeSetting(setting: Setting): Uint8Array<ArrayBuffer> {
  const view = message(KIND.setting, Setting.size);
  Setting.write(view, 1, setting);
  return new Uint8Array(view.buffer);
}

export function decodeSetting(bytes: Uint8Array): Setting | null {
  return bytes[0] === KIND.setting ? decode(Setting, bytes.subarray(1)) : null;
}

export function decodeSnapshot(bytes: Uint8Array): Snapshot {
  const view = viewOf(bytes);
  const kind = view.getUint8(0);
  if (kind !== KIND.snapshot) {
    throw new Error(`message of kind ${kind} is not a snapshot`);
  }
  const { count, ...head } = SnapshotHead.read(view, 1);
  const start = 1 + SnapshotHead.size;
  sized(view, start + count * Decision.size);
  return {
    ...head,
    decision: Array.from({ length: count }, (_, index) =>
      Decision.read(view, start + index * Decision.size),
    ),
  };
}
