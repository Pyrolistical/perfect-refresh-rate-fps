import type { Picture } from "../interface/renderer";
import type { Matrix } from "./view";

const TILE = 16;
const SURFACE = 1;

export function largestDifference(
  generated: Picture,
  full: Picture,
  kind: Uint8Array,
  unseen: Uint8Array,
): number {
  const { width, height } = generated;
  const across = Math.ceil(width / TILE);
  const total = new Float64Array(across * Math.ceil(height / TILE));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixel = y * width + x;
      if (kind[pixel] !== SURFACE || unseen[pixel] === 1) {
        continue;
      }
      let most = 0;
      for (let channel = pixel * 4; channel < pixel * 4 + 3; channel += 1) {
        most = Math.max(
          most,
          Math.abs((generated.rgba[channel] ?? 0) - (full.rgba[channel] ?? 0)),
        );
      }
      const tile = Math.floor(y / TILE) * across + Math.floor(x / TILE);
      total[tile] = (total[tile] ?? 0) + most;
    }
  }
  return total.reduce((most, sum) => Math.max(most, sum), 0) / TILE ** 2;
}

export function outside(
  [[ax, ay, , aw], [bx, by, , bw], [cx, cy, , cw], [dx, dy, , dw]]: Matrix,
  depth: Float32Array,
  width: number,
): Uint8Array {
  const height = depth.length / width;
  return Uint8Array.from(depth, (value, index) => {
    const across = (((index % width) + 0.5) * 2) / width - 1;
    const along = 1 - ((Math.floor(index / width) + 0.5) * 2) / height;
    const x = ax * across + bx * along + cx * value + dx;
    const y = ay * across + by * along + cy * value + dy;
    const w = aw * across + bw * along + cw * value + dw;
    return Math.max(Math.abs(x), Math.abs(y)) > w ? 1 : 0;
  });
}
