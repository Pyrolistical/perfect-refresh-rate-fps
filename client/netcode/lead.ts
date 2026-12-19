import { constant } from "../interface/constant";
import { Recent } from "./recent";

const WINDOW = 1_000_000;
const GAP_LIMIT = 50_000;
const MARGIN = 2 * constant.quantum;

export class Lead {
  private readonly gap = new Recent<number>(WINDOW);
  private readonly need = new Recent<number>(WINDOW);
  private presented: number | undefined;

  present(now: number): void {
    if (this.presented !== undefined) {
      this.gap.add(now, Math.min(now - this.presented, GAP_LIMIT));
    }
    this.presented = now;
  }

  report(arrived: number, ahead: number, slack: number): void {
    this.need.add(arrived, ahead - slack);
  }

  ahead(up: number): number {
    const gap = this.gap.least((value) => -value) ?? GAP_LIMIT;
    const need = this.need.least((value) => -value) ?? -Infinity;
    return Math.max(up + gap, need) + MARGIN;
  }
}
