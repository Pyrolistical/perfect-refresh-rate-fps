interface Entry<T> {
  time: number;
  value: T;
}

export class Recent<T> {
  private entry: Entry<T>[] = [];
  private newest = -Infinity;

  constructor(private readonly span: number) {}

  add(time: number, value: T): void {
    this.newest = Math.max(this.newest, time);
    const cutoff = this.newest - this.span;
    this.entry.push({ time, value });
    this.entry = this.entry.filter((item) => item.time >= cutoff);
  }

  least(rank: (value: T) => number): T | null {
    let best: T | null = null;
    for (const { value } of this.entry) {
      if (best === null || rank(value) < rank(best)) {
        best = value;
      }
    }
    return best;
  }
}
