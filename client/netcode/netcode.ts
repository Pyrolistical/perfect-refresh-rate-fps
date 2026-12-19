import type { Clock } from "../interface/clock";
import { constant, UNIT } from "../interface/constant";
import type {
  DrawnTarget,
  Frame,
  NetcodeFigure,
  ShotMark,
} from "../interface/frame";
import type { Stepped } from "../interface/link";
import type { CommonPartialModule } from "../interface/module";
import {
  decodeSnapshot,
  encodeBatch,
  type Input,
  type Snapshot,
  type State,
} from "../interface/wire";
import type { WorkerLink } from "../link";
import type { EventInput } from "../shell/event-input";
import { HostClock } from "./host-clock";
import { Lead } from "./lead";
import { Player } from "./player";
import { ShotLog } from "./shot-log";
import { type Drawn, TargetTrack } from "./target-track";

const NO_INPUT = 2 ** 31 - 1;
const REACH = 1000;
const SLOWEST = 7 / 8;

export interface NetcodeDependency {
  clock: Clock;
  link: Pick<WorkerLink, "send" | "receive">;
  input: Pick<EventInput, "take">;
  partial: CommonPartialModule;
}

export interface NetcodeSummary {
  predicted: Stepped;
  shot: readonly ShotMark[];
}

interface Moment {
  client: number;
  player: number;
}

function metre(value: bigint): number {
  return Number(value) / UNIT.metre;
}

function radian(value: number): number {
  return (value / UNIT.turn) * 2 * Math.PI;
}

function drawnTarget({ time, span, position, state }: Drawn): DrawnTarget {
  return {
    time,
    span,
    position: [metre(position[0]), metre(position[1])],
    state,
  };
}

export class ClientNetcode {
  private readonly clock = new HostClock();
  private readonly lead = new Lead();
  private readonly shot: ShotLog;
  private readonly track: TargetTrack;
  private player: Player | undefined;
  private snapshot: Snapshot | undefined;
  private drawn: Drawn | null = null;
  private moment: Moment | undefined;
  private predicted: State | undefined;
  private predictionError = 0;

  constructor(private readonly dependency: NetcodeDependency) {
    this.shot = new ShotLog(dependency.partial);
    this.track = new TargetTrack(dependency.partial);
  }

  receive(): void {
    for (const { time, bytes } of this.dependency.link.receive()) {
      const snapshot = decodeSnapshot(bytes);
      this.clock.observe(snapshot.echo, time);
      this.track.add(snapshot);
      if (this.snapshot === undefined || snapshot.id > this.snapshot.id) {
        this.follow(snapshot, time);
      }
      for (const decision of snapshot.decision) {
        this.shot.decide(decision);
      }
    }
  }

  frame(): Frame {
    const { clock, partial } = this.dependency;
    const now = clock();
    this.lead.present(now);
    this.send(now);
    const { eye, yaw, pitch } = partial.pose();
    const [x, y, z] = eye;
    this.drawn = this.target(now);
    return {
      camera: {
        position: [metre(x), metre(y), metre(z)],
        yaw: radian(yaw),
        pitch: radian(pitch),
      },
      target: this.drawn === null ? null : drawnTarget(this.drawn),
      news: this.shot.news(),
      rewind: this.shot.rewind(),
      figure: this.figure(),
    };
  }

  summary(): NetcodeSummary {
    const { predicted } = this;
    if (predicted === undefined) {
      throw new Error("no snapshot has arrived");
    }
    return {
      predicted: {
        quantum: predicted.quantum,
        hash: this.dependency.partial.hash(predicted),
      },
      shot: this.shot.all(),
    };
  }

  private follow(snapshot: Snapshot, time: number): void {
    const { state, slack } = snapshot;
    this.player ??= Player.start(this.dependency.partial, this.shot, snapshot);
    const ahead = this.player.ahead((this.snapshot?.held ?? 0) + 1);
    if (ahead !== null && slack !== NO_INPUT) {
      this.lead.report(time, ahead, slack);
    }
    const { predicted, correction } = this.player.reconcile(state);
    this.predicted = predicted;
    this.predictionError = Math.max(this.predictionError, correction);
    this.snapshot = snapshot;
  }

  private send(now: number): void {
    const { player, snapshot, drawn } = this;
    const arrival = this.clock.arrival(now);
    const acknowledged = snapshot?.id ?? 0;
    const input: Input[] = [];
    let first = 0;
    if (
      player !== undefined &&
      snapshot !== undefined &&
      drawn !== null &&
      arrival !== null
    ) {
      const from = this.moment ?? { client: now, player: 0 };
      const to = this.reach(now, arrival, from, snapshot, player);
      first = Math.max(
        player.quantum() + 1,
        Math.ceil(Math.min(arrival, to + 1) / constant.quantum),
      );
      while (player.quantum() + 1 < first) {
        player.hold();
      }
      for (
        let end = first * constant.quantum;
        end <= to;
        end += constant.quantum
      ) {
        const until =
          from.client +
          Math.ceil(
            ((end - from.player) * (now - from.client)) / (to - from.player),
          );
        const item = { ...this.dependency.input.take(until), view: drawn.view };
        input.push(item);
        player.advance({
          input: item,
          target: drawn.position,
          ahead: to - now,
        });
      }
      this.moment = { client: now, player: to };
    }
    this.dependency.link.send(
      encodeBatch({ sent: now, acknowledged, first, input }),
    );
  }

  private reach(
    now: number,
    arrival: number,
    from: Moment,
    snapshot: Snapshot,
    player: Player,
  ): number {
    const least = Math.max(from.player, player.quantum() * constant.quantum);
    const most = (snapshot.state.quantum + REACH) * constant.quantum;
    const wanted = Math.max(
      now + this.lead.ahead(arrival - now),
      from.player + Math.ceil((now - from.client) * SLOWEST),
    );
    return Math.max(Math.min(wanted, most), least);
  }

  private target(now: number): Drawn | null {
    const received = this.clock.received(now);
    return received === null ? null : this.track.draw(received - this.delay());
  }

  private delay(): number {
    return (
      (this.snapshot?.interval ?? 0) *
      constant.interpolation.delay *
      constant.quantum
    );
  }

  private figure(): NetcodeFigure {
    const { snapshot, moment } = this;
    const offset = this.clock.offset() ?? 0;
    const { duplicate, late, refused } = snapshot?.dropped ?? {
      duplicate: 0,
      late: 0,
      refused: 0,
    };
    return {
      offset,
      lead: moment === undefined ? 0 : moment.player - moment.client - offset,
      delay: this.delay(),
      predictionError: this.predictionError,
      ...this.shot.figure(),
      dropped: duplicate + late + refused,
    };
  }
}
