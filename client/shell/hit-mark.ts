import type { Frame, HitMark, ShotNews } from "../interface/frame";

const SHOWN = 500_000;

export class HitMarker {
  private seen = 0;
  private told: { news: ShotNews; since: number } | null = null;

  mark({ guess, verdict }: Frame["news"], time: number): HitMark | null {
    let seen = this.seen;
    for (const news of [guess, verdict]) {
      if (news !== null && news.sequence > this.seen) {
        this.told = { news, since: time };
        seen = Math.max(seen, news.sequence);
      }
    }
    this.seen = seen;
    if (this.told === null) {
      return null;
    }
    const { news, since } = this.told;
    const shown =
      news.mark.kind === "guess"
        ? guess?.sequence === news.sequence
        : time - since < SHOWN;
    return shown ? news.mark : null;
  }
}
