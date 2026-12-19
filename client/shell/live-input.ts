import { IDLE } from "../interface/input";
import type { Key } from "../interface/wire";
import type { EventInput } from "./event-input";

export class LiveInput {
  private key = IDLE;
  private newest = 0;
  private rest: readonly [number, number] = [0, 0];

  constructor(private readonly input: EventInput) {}

  move(event: PointerEvent): void {
    for (const part of event.getCoalescedEvents()) {
      const [x, y] = [
        this.rest[0] + part.movementX,
        this.rest[1] + part.movementY,
      ];
      const [across, along] = [Math.trunc(x), Math.trunc(y)];
      this.rest = [x - across, y - along];
      if (across !== 0 || along !== 0) {
        this.push(part.timeStamp, across, along);
      }
    }
  }

  hold(key: keyof Key, held: boolean, timeStamp: number): void {
    this.key = { ...this.key, [key]: held };
    this.push(timeStamp, 0, 0);
  }

  release(timeStamp: number): void {
    this.key = IDLE;
    this.push(timeStamp, 0, 0);
  }

  private push(timeStamp: number, x: number, y: number): void {
    this.newest = Math.max(this.newest, Math.round(timeStamp * 1000));
    this.input.push({ time: this.newest, x, y, key: this.key });
  }
}
