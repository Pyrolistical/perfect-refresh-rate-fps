import { constant, TURN, UNIT } from "../interface/constant";
import { IDLE, type InputEvent } from "../interface/input";
import type { Input } from "../interface/wire";

export class EventInput {
  private key = IDLE;

  constructor(
    private readonly event: InputEvent[],
    private readonly sensitivity: () => number,
  ) {}

  push(event: InputEvent): void {
    this.event.push(event);
  }

  take(until: number): Omit<Input, "view"> {
    const ready = this.event.findIndex(({ time }) => time >= until);
    const taken = this.event.splice(
      0,
      ready === -1 ? this.event.length : ready,
    );
    const before: [number, number] = [0, 0];
    const after: [number, number] = [0, 0];
    let pressed = false;
    for (const { x, y, key } of taken) {
      const count = pressed ? after : before;
      count[0] += x;
      count[1] += y;
      pressed ||= key.trigger && !this.key.trigger;
      this.key = key;
    }
    return {
      before,
      after,
      scale: Math.round(
        ((constant.view.count * this.sensitivity()) / TURN) * UNIT.turn,
      ),
      key: { ...this.key, trigger: this.key.trigger || pressed },
    };
  }
}
