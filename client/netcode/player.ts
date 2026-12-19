import { IDLE } from "../interface/input";
import type { CommonPartialModule } from "../interface/module";
import type { Input, Pair, Snapshot, State } from "../interface/wire";
import type { ShotLog } from "./shot-log";

const RING = 4096;

interface Step {
  input: Input;
  target: Pair;
  ahead: number | null;
}

interface Predicted extends Step {
  state: State;
}

const REST: Input = {
  before: [0, 0],
  after: [0, 0],
  scale: 0,
  key: IDLE,
  view: { snapshot: 0, elapsed: 0 },
};

function equal(a: State, b: State): boolean {
  return (
    a.quantum === b.quantum &&
    a.position[0] === b.position[0] &&
    a.position[1] === b.position[1] &&
    a.velocity[0] === b.velocity[0] &&
    a.velocity[1] === b.velocity[1] &&
    a.yaw === b.yaw &&
    a.pitch === b.pitch &&
    a.cooldown === b.cooldown &&
    a.shot === b.shot
  );
}

function distance(a: Pair, b: Pair): number {
  return Math.hypot(Number(a[0] - b[0]), Number(a[1] - b[1]));
}

export class Player {
  private readonly ring: Predicted[] = [];

  private constructor(
    private readonly partial: CommonPartialModule,
    private readonly shot: ShotLog,
    private newest: Predicted,
  ) {}

  static start(
    partial: CommonPartialModule,
    shot: ShotLog,
    { state, target }: Pick<Snapshot, "state" | "target">,
  ): Player {
    const newest = { input: REST, target, ahead: null, state };
    const player = new Player(partial, shot, newest);
    player.resume(newest);
    return player;
  }

  quantum(): number {
    return this.newest.state.quantum;
  }

  ahead(quantum: number): number | null {
    return this.at(quantum)?.ahead ?? null;
  }

  advance({ input, target, ahead }: Step): void {
    const { partial, shot } = this;
    partial.apply(input);
    partial.advance(this.quantum() + 1);
    const fired = partial.fired();
    if (fired !== null) {
      shot.fire(fired, target);
    }
    this.keep({ input, target, ahead, state: partial.serialize() });
  }

  hold(): void {
    const { input, target } = this.newest;
    this.advance({
      input: { ...input, before: [0, 0], after: [0, 0] },
      target,
      ahead: null,
    });
  }

  reconcile(state: State): { predicted: State; correction: number } {
    while (this.quantum() < state.quantum) {
      this.hold();
    }
    const step = this.at(state.quantum);
    if (step === undefined) {
      throw new Error(`no prediction is held for quantum ${state.quantum}`);
    }
    const predicted = step.state;
    if (!equal(predicted, state)) {
      this.replay({ ...step, state });
    }
    return {
      predicted,
      correction: distance(predicted.position, state.position),
    };
  }

  private replay(from: Predicted): void {
    const last = this.quantum();
    this.shot.withdraw(from.state.shot);
    this.resume(from);
    while (this.quantum() < last) {
      const step = this.at(this.quantum() + 1);
      if (step === undefined) {
        throw new Error(`no input is held after quantum ${this.quantum()}`);
      }
      this.advance(step);
    }
  }

  private resume(from: Predicted): void {
    this.partial.restore(from.state);
    this.keep(from);
  }

  private keep(step: Predicted): void {
    this.newest = step;
    this.ring[step.state.quantum % RING] = step;
  }

  private at(quantum: number): Predicted | undefined {
    const step = this.ring[quantum % RING];
    return step?.state.quantum === quantum ? step : undefined;
  }
}
