import {
  Aim,
  type Codec,
  decode,
  Hit,
  Input,
  Pair,
  Pose,
  type Ray,
  Shot,
  Span,
  State,
} from "./wire";

const DEADLINE = 30_000;

type Result<T> = (value: unknown, name: string) => T;
type Shape = Record<string, Result<unknown>>;
type Bound<S extends Shape> = {
  [K in keyof S]: (...input: (number | bigint)[]) => ReturnType<S[K]>;
};

const nothing: Result<void> = () => undefined;

const count: Result<number> = (value, name) => {
  if (typeof value !== "number") {
    throw new Error(`${name} answered no number`);
  }
  return value >>> 0;
};

const hexadecimal: Result<string> = (value, name) => {
  if (typeof value !== "bigint") {
    throw new Error(`${name} answered no 64-bit integer`);
  }
  return BigInt.asUintN(64, value).toString(16).padStart(16, "0");
};

function bind<S extends Shape>(
  exports: WebAssembly.Exports,
  shape: S,
): Bound<S> {
  return Object.fromEntries(
    Object.entries(shape).map(([name, result]) => {
      const call = exports[name];
      if (typeof call !== "function") {
        throw new Error(`the module exports no ${name}`);
      }
      return [
        name,
        (...input: (number | bigint)[]) => result(call(...input), name),
      ];
    }),
  ) as Bound<S>;
}

class Exchange {
  constructor(
    private readonly memory: WebAssembly.Memory,
    private readonly address: number,
  ) {}

  write<T>(codec: Codec<T>, value: T): void {
    codec.write(new DataView(this.memory.buffer, this.address), 0, value);
  }

  read<T>(codec: Codec<T>, length: number): T {
    return decode(codec, this.bytes(length));
  }

  set(bytes: Uint8Array): void {
    new Uint8Array(this.memory.buffer, this.address).set(bytes);
  }

  bytes(length: number): Uint8Array<ArrayBuffer> {
    return new Uint8Array(this.memory.buffer, this.address, length);
  }
}

async function instantiate<S extends Shape>(
  name: string,
  shape: S,
): Promise<{ exchange: Exchange; call: Bound<S> }> {
  const { instance } = await WebAssembly.instantiateStreaming(
    fetch(new URL(`${name}.wasm`, location.href), {
      signal: AbortSignal.timeout(DEADLINE),
    }),
  );
  const { memory } = instance.exports;
  if (!(memory instanceof WebAssembly.Memory)) {
    throw new Error("the module exports no memory");
  }
  const { exchange } = bind(instance.exports, { exchange: count });
  return {
    exchange: new Exchange(memory, exchange()),
    call: bind(instance.exports, shape),
  };
}

const COMMON_PARTIAL = {
  apply: nothing,
  advance: nothing,
  pose: count,
  fired: count,
  evaluate: count,
  interpolate: count,
  serialize: count,
  restore: nothing,
  hash: hexadecimal,
};

const MATCH_HOST = {
  start: nothing,
  limit: count,
  receive: count,
  advance: nothing,
  take: count,
  quantum: count,
  hash: hexadecimal,
};

export class CommonPartialModule {
  private constructor(
    private readonly exchange: Exchange,
    private readonly call: Bound<typeof COMMON_PARTIAL>,
  ) {}

  static async load(): Promise<CommonPartialModule> {
    const { exchange, call } = await instantiate(
      "common-partial",
      COMMON_PARTIAL,
    );
    return new CommonPartialModule(exchange, call);
  }

  apply(input: Input): void {
    this.exchange.write(Input, input);
    this.call.apply();
  }

  advance(quantum: number): void {
    this.call.advance(quantum);
  }

  pose(): Pose {
    return this.exchange.read(Pose, this.call.pose());
  }

  fired(): Shot | null {
    const length = this.call.fired();
    return length === 0 ? null : this.exchange.read(Shot, length);
  }

  evaluate(ray: Ray, target: Pair): Hit {
    this.exchange.write(Aim, { ray, target });
    return this.exchange.read(Hit, this.call.evaluate());
  }

  interpolate(from: Pair, to: Pair, elapsed: number, span: number): Pair {
    this.exchange.write(Span, [from, to]);
    return this.exchange.read(Pair, this.call.interpolate(elapsed, span));
  }

  serialize(): State {
    return this.exchange.read(State, this.call.serialize());
  }

  restore(state: State): void {
    this.exchange.write(State, state);
    this.call.restore();
  }

  hash(state: State): string {
    this.exchange.write(State, state);
    return this.call.hash();
  }
}

export class MatchHostModule {
  private constructor(
    private readonly exchange: Exchange,
    private readonly call: Bound<typeof MATCH_HOST>,
    private readonly limit: number,
  ) {}

  static async load(tick: number): Promise<MatchHostModule> {
    const { exchange, call } = await instantiate("match-host", MATCH_HOST);
    call.start(tick);
    return new MatchHostModule(exchange, call, call.limit());
  }

  receive(time: number, bytes: Uint8Array): boolean {
    if (bytes.length > this.limit) {
      return false;
    }
    this.exchange.set(bytes);
    return this.call.receive(BigInt(time), bytes.length) === 1;
  }

  advance(time: number): void {
    this.call.advance(BigInt(time));
  }

  take(): Uint8Array<ArrayBuffer> | null {
    const length = this.call.take();
    return length === 0 ? null : this.exchange.bytes(length).slice();
  }

  quantum(): number {
    return this.call.quantum();
  }

  hash(): string {
    return this.call.hash();
  }
}
