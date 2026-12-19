const SECOND = 1_000_000;
const EARLY = 1000;

export class Cadence {
  private cap: number | undefined;
  private next = 0;

  due(time: number, cap: number): boolean {
    const period = SECOND / cap;
    if (cap !== this.cap) {
      this.cap = cap;
      this.next = time;
    }
    if (time < this.next - EARLY) {
      return false;
    }
    this.next = (time - this.next > period ? time : this.next) + period;
    return true;
  }

  stop(): void {
    this.cap = undefined;
  }
}
