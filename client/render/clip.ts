import type { Triangle, Vertex } from "./mesh";

export type Plane = (x: number, y: number, z: number) => number;

function between(from: Vertex, to: Vertex, share: number): Vertex {
  const mix = (index: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7) =>
    from[index] + (to[index] - from[index]) * share;
  return [mix(0), mix(1), mix(2), mix(3), mix(4), mix(5), mix(6), mix(7)];
}

function cut(polygon: readonly Vertex[], plane: Plane): Vertex[] {
  const corner = polygon.map((vertex) => ({
    vertex,
    inside: plane(vertex[0], vertex[1], vertex[2]),
  }));
  const [first] = corner;
  if (first === undefined) {
    return [];
  }
  return corner.flatMap((from, index) => {
    const to = corner[index + 1] ?? first;
    const kept = from.inside >= 0 ? [from.vertex] : [];
    if (from.inside >= 0 === to.inside >= 0) {
      return kept;
    }
    const share = from.inside / (from.inside - to.inside);
    return [...kept, between(from.vertex, to.vertex, share)];
  });
}

export function clipped(
  triangle: readonly Triangle[],
  plane: readonly Plane[],
): Float32Array<ArrayBuffer> {
  const fan: number[] = [];
  for (const corner of triangle) {
    const [first, second, ...rest] = plane.reduce<readonly Vertex[]>(
      cut,
      corner,
    );
    if (first === undefined || second === undefined) {
      continue;
    }
    let previous = second;
    for (const vertex of rest) {
      fan.push(...first, ...previous, ...vertex);
      previous = vertex;
    }
  }
  return new Float32Array(fan);
}
