import type {
  HitMark,
  NetcodeFigure,
  Rewind,
  ShotMark,
  ShotNews,
} from "../interface/frame";
import type { CommonPartialModule } from "../interface/module";
import type { Decision, Pair, Part, Shot } from "../interface/wire";

function hit(part: Part): part is "body" | "head" {
  return part === "body" || part === "head";
}

export class ShotLog {
  private mark: ShotMark[] = [];
  private readonly decided = { body: 0, head: 0, refused: 0 };
  private sequence = 0;
  private open: { id: number; news: ShotNews } | null = null;
  private verdict: ShotNews | null = null;
  private judged = 0;
  private newest = 0;
  private rewound: Rewind | null = null;

  constructor(private readonly partial: CommonPartialModule) {}

  fire({ id, quantum, ray }: Shot, target: Pair): void {
    const guess = this.partial.evaluate(ray, target).part;
    this.mark.push({
      id,
      quantum,
      guess,
      decision: null,
      asked: null,
      granted: null,
    });
    if (hit(guess)) {
      this.open = { id, news: this.tell({ kind: "guess", part: guess }) };
    }
  }

  withdraw(newest: number): void {
    this.mark = this.mark.filter(
      ({ id, decision }) => id <= newest || decision !== null,
    );
    if (this.open !== null && this.open.id > newest) {
      this.open = null;
    }
  }

  decide({ shot, quantum, hit: { part }, asked, granted }: Decision): void {
    const index = this.mark.findLastIndex(({ id }) => id === shot);
    const guess = this.mark[index]?.guess ?? "none";
    const mark = {
      id: shot,
      quantum,
      guess,
      decision: part,
      asked,
      granted,
    };
    if (index === -1) {
      this.mark.push(mark);
    } else {
      this.mark[index] = mark;
    }
    if (hit(part)) {
      this.decided[part] += 1;
    }
    if (part !== guess) {
      this.decided.refused += 1;
    }
    if (this.open?.id === shot) {
      this.open = null;
    }
    if (shot > this.newest) {
      this.newest = shot;
      this.rewound = { asked, granted };
    }
    if (shot > this.judged && (part !== guess || hit(part))) {
      this.judged = shot;
      this.verdict = this.tell({
        kind: part === guess ? "confirmed" : "refused",
        part,
      });
    }
  }

  all(): readonly ShotMark[] {
    return this.mark;
  }

  news(): { guess: ShotNews | null; verdict: ShotNews | null } {
    return { guess: this.open?.news ?? null, verdict: this.verdict };
  }

  rewind(): Rewind | null {
    return this.rewound;
  }

  figure(): Pick<NetcodeFigure, "shot" | "body" | "head" | "refused"> {
    return { shot: this.mark.length, ...this.decided };
  }

  private tell(mark: HitMark): ShotNews {
    this.sequence += 1;
    return { sequence: this.sequence, mark };
  }
}
