import { background } from "../../library/error";
import { constant } from "../../client/interface/constant";
import { liveClock } from "../../client/interface/clock";
import type { Command, Reply } from "../../client/interface/link";
import { MatchHostModule } from "../../client/interface/module";
import { decodeSetting } from "../../client/interface/wire";

interface Delayed {
  due: number;
  bytes: Uint8Array<ArrayBuffer>;
}

const POLL = 1;
const ONE_WAY_US_PER_MS = 500;

class Line {
  private readonly message: Delayed[] = [];

  push(message: Delayed): void {
    const after = this.message.findLastIndex(({ due }) => due <= message.due);
    this.message.splice(after + 1, 0, message);
  }

  take(time: number): readonly Delayed[] {
    const waiting = this.message.findIndex(({ due }) => due > time);
    return this.message.splice(0, waiting < 0 ? this.message.length : waiting);
  }
}

class Host {
  private delay = constant.knob.latency.start * ONE_WAY_US_PER_MS;
  private readonly incoming = new Line();
  private readonly outgoing = new Line();

  private constructor(private readonly core: MatchHostModule) {}

  static async join(time: number): Promise<Host> {
    const core = await MatchHostModule.load(constant.knob.tick.start);
    const host = new Host(core);
    core.advance(time);
    let newest;
    for (const bytes of host.issued()) {
      newest = bytes;
    }
    if (newest !== undefined) {
      host.outgoing.push({ due: time, bytes: newest });
    }
    return host;
  }

  receive(time: number, bytes: Uint8Array<ArrayBuffer>): void {
    const setting = decodeSetting(bytes);
    if (setting !== null) {
      this.delay = setting.latency * ONE_WAY_US_PER_MS;
    }
    this.incoming.push({ due: time + this.delay, bytes });
  }

  run(time: number): void {
    for (const { due, bytes } of this.incoming.take(time)) {
      if (!this.core.receive(due, bytes)) {
        throw new Error("the core refused a message as malformed");
      }
      this.send(due);
    }
    this.core.advance(time);
    this.send(time);
    for (const { bytes } of this.outgoing.take(time)) {
      self.postMessage(bytes.buffer, [bytes.buffer]);
    }
  }

  stepped(): Reply {
    return {
      kind: "stepped",
      quantum: this.core.quantum(),
      hash: this.core.hash(),
    };
  }

  private send(time: number): void {
    for (const bytes of this.issued()) {
      this.outgoing.push({ due: time + this.delay, bytes });
    }
  }

  private *issued(): Generator<Uint8Array<ArrayBuffer>> {
    let bytes = this.core.take();
    while (bytes !== null) {
      yield bytes;
      bytes = this.core.take();
    }
  }
}

function reply(message: Reply): void {
  self.postMessage(message);
}

let virtual = 0;
let host: Host | undefined;
let now: () => number;

async function handle(data: ArrayBuffer | Command): Promise<void> {
  if (data instanceof ArrayBuffer) {
    if (host === undefined) {
      throw new Error("sent bytes before it was ready");
    }
    host.receive(now(), new Uint8Array(data));
    return;
  }
  if (data.kind === "step") {
    if (host === undefined) {
      throw new Error("stepped before it was ready");
    }
    virtual = data.time;
    host.run(now());
    reply(host.stepped());
    return;
  }
  if (data.kind === "replay") {
    now = () => virtual + data.offset;
  } else {
    const hidden = Math.floor(Math.random() * 1_000_000) - liveClock();
    now = () => liveClock() + hidden;
  }
  const started = await Host.join(now());
  host = started;
  if (data.kind === "live") {
    setInterval(() => {
      started.run(now());
    }, POLL);
  }
  reply({ kind: "ready" });
}

self.addEventListener(
  "message",
  ({ data }: MessageEvent<ArrayBuffer | Command>) => {
    void background(handle(data), (message) => {
      reply({ kind: "failed", message });
    });
  },
);
