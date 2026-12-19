import { constant } from "../interface/constant";
import type { DrawnTarget } from "../interface/frame";
import type { CommonPartialModule } from "../interface/module";
import type { Pair, Snapshot, View } from "../interface/wire";

export interface Drawn {
  view: View;
  position: Pair;
  time: number;
  span: DrawnTarget["span"];
  state: DrawnTarget["state"];
}

function start({ state }: Snapshot): number {
  return state.quantum * constant.quantum;
}

function pastState(
  past: number,
  interval: number,
  limit: number,
): DrawnTarget["state"] {
  if (past <= interval) {
    return "interpolated";
  }
  return past <= limit ? "extrapolated" : "held";
}

export class TargetTrack {
  private readonly snapshot: Snapshot[] = [];
  private shown = -Infinity;

  constructor(private readonly partial: CommonPartialModule) {}

  add(snapshot: Snapshot): void {
    const after = this.snapshot.findLastIndex(({ id }) => id <= snapshot.id);
    this.snapshot.splice(after + 1, 0, snapshot);
  }

  draw(time: number): Drawn | null {
    this.shown = Math.max(this.shown, time);
    const index = this.snapshot.findLastIndex(
      (from, at) =>
        start(from) <= this.shown && this.snapshot[at + 1]?.id === from.id + 1,
    );
    if (index > 0) {
      this.snapshot.splice(0, index);
    }
    const [from, to] = this.snapshot;
    if (from === undefined) {
      return null;
    }
    return this.between(from, to?.id === from.id + 1 ? to : null);
  }

  private between(from: Snapshot, to: Snapshot | null): Drawn {
    const past = this.shown - start(from);
    if (to === null || past < 0) {
      return {
        view: { snapshot: from.id, elapsed: 0 },
        position: from.target,
        time: start(from),
        span: [from.state.quantum, from.state.quantum],
        state: "held",
      };
    }
    const interval = from.interval * constant.quantum;
    const limit =
      interval +
      to.interval * constant.interpolation.extrapolation * constant.quantum;
    const elapsed = Math.min(past, limit);
    return {
      view: { snapshot: from.id, elapsed },
      position: this.partial.interpolate(
        from.target,
        to.target,
        elapsed,
        interval,
      ),
      time: start(from) + elapsed,
      span: [from.state.quantum, to.state.quantum],
      state: pastState(past, interval, limit),
    };
  }
}
