import type { Snapshot } from "../interface/wire";
import { Recent } from "./recent";

const ROUND_WINDOW = 1_000_000;
const DOWN_WINDOW = 250_000;

interface Round {
  up: number;
  down: number;
}

export class HostClock {
  private readonly round = new Recent<Round>(ROUND_WINDOW);
  private readonly down = new Recent<number>(DOWN_WINDOW);
  private echoed = -1;

  observe({ sent, received, time }: Snapshot["echo"], arrived: number): void {
    const down = arrived - time;
    this.down.add(arrived, down);
    if (received === 0 || sent <= this.echoed) {
      return;
    }
    this.echoed = sent;
    this.round.add(sent, { up: received - sent, down });
  }

  offset(): number | null {
    const round = this.round.least(({ up, down }) => up + down);
    return round === null ? null : Math.round((round.up - round.down) / 2);
  }

  arrival(now: number): number | null {
    const round = this.round.least(({ up }) => -up);
    return round === null ? null : now + round.up;
  }

  received(now: number): number | null {
    const down = this.down.least((value) => value);
    return down === null ? null : now - down;
  }
}
