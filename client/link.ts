import type { Clock } from "./interface/clock";
import type { Arrival, Command, Reply, Stepped } from "./interface/link";

export class WorkerLink {
  private arrival: Arrival[] = [];
  private waiting: PromiseWithResolvers<Stepped> | undefined;
  private failure: Error | undefined;

  private constructor(private readonly worker: Worker) {}

  static async open(
    clock: Clock,
    command: Extract<Command, { kind: "live" | "replay" }>,
    signal: AbortSignal,
  ): Promise<WorkerLink> {
    const worker = new Worker(new URL("match-host-worker.js", location.href), {
      type: "module",
    });
    const link = new WorkerLink(worker);
    const ready = Promise.withResolvers<undefined>();
    const fail = (message: string) => {
      const error = new Error(`match host: ${message}`);
      link.failure = error;
      ready.reject(error);
      link.waiting?.reject(error);
    };
    worker.addEventListener(
      "message",
      ({ data }: MessageEvent<ArrayBuffer | Reply>) => {
        if (data instanceof ArrayBuffer) {
          link.arrival.push({ time: clock(), bytes: new Uint8Array(data) });
          return;
        }
        switch (data.kind) {
          case "ready":
            ready.resolve(undefined);
            return;
          case "stepped":
            link.waiting?.resolve({ quantum: data.quantum, hash: data.hash });
            return;
          case "failed":
            fail(data.message);
        }
      },
    );
    worker.addEventListener("error", (event) => {
      fail(event.message);
    });
    signal.addEventListener("abort", () => {
      worker.terminate();
    });
    worker.postMessage(command);
    await ready.promise;
    return link;
  }

  send(bytes: Uint8Array<ArrayBuffer>): void {
    this.worker.postMessage(bytes.buffer, [bytes.buffer]);
  }

  receive(): readonly Arrival[] {
    if (this.failure !== undefined) {
      throw this.failure;
    }
    const arrival = this.arrival;
    this.arrival = [];
    return arrival;
  }

  async step(time: number): Promise<Stepped> {
    if (this.failure !== undefined) {
      throw this.failure;
    }
    this.waiting = Promise.withResolvers<Stepped>();
    const command: Command = { kind: "step", time };
    this.worker.postMessage(command);
    return await this.waiting.promise;
  }
}
