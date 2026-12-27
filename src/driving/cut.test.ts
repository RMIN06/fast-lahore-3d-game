import { BufferAttribute, BufferGeometry } from 'three';
import { expect, test } from 'vitest';
import { finer } from './cut';

// The skin of a car gets more corners, so that a dent has something to push in.

/** A bent sheet of two halves that share an edge but not its corners. */
function sheet() {
  const g = new BufferGeometry();
  const p = [
    [0, 0, 0],
    [2, 0, 0],
    [0, 1, 0],
    [2, 0, 0],
    [2, 1, 0.4],
    [0, 1, 0],
  ];
  g.setAttribute(
    'position',
    new BufferAttribute(new Float32Array(p.flat()), 3),
  );
  g.setAttribute(
    'color',
    new BufferAttribute(new Float32Array(p.flatMap(([x]) => [x!, 0, 0, 1])), 4),
  );
  g.setIndex([0, 1, 2, 3, 4, 5]);
  return g;
}
type P = [number, number, number];
const corner = (g: BufferGeometry, i: number): P => {
  const p = g.getAttribute('position');
  return [p.getX(i), p.getY(i), p.getZ(i)];
};
function area(g: BufferGeometry): number {
  const index = g.index!.array;
  let sum = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => corner(g, index[i + k]!)) as [
      P,
      P,
      P,
    ];
    const u = b.map((v, k) => v - a[k]!) as P,
      w = c.map((v, k) => v - a[k]!) as P;
    sum +=
      Math.hypot(
        u[1] * w[2] - u[2] * w[1],
        u[2] * w[0] - u[0] * w[2],
        u[0] * w[1] - u[1] * w[0],
      ) / 2;
  }
  return sum;
}

test('no long edge is left, the sheet stays the same and has no gap', () => {
  const g = sheet(),
    before = area(g);
  finer(g, 0.3);
  const index = g.index!.array;
  const key = (i: number) =>
    corner(g, i)
      .map((v) => v.toFixed(4))
      .join();
  const edges = new Map<string, number>();
  for (let i = 0; i < index.length; i += 3)
    for (let k = 0; k < 3; k += 1) {
      const a = index[i + k]!,
        b = index[i + ((k + 1) % 3)]!;
      const [p, q] = [corner(g, a), corner(g, b)];
      expect(Math.hypot(...p.map((v, n) => v - q[n]!))).toBeLessThanOrEqual(
        0.3001,
      );
      const e = [key(a), key(b)].sort().join('|');
      edges.set(e, (edges.get(e) ?? 0) + 1);
    }
  expect(area(g)).toBeCloseTo(before, 4);
  // An edge that only one triangle has lies on the rim, not in the middle.
  const inside = [...edges].filter(([e, n]) => {
    if (n > 1) return false;
    const [a, b] = e.split('|').map((v) => v.split(',').map(Number));
    return (
      ![0, 2].some((x) => a![0] === x && b![0] === x) &&
      ![0, 1].some((y) => a![1] === y && b![1] === y)
    );
  });
  expect(inside).toEqual([]);
  // The colour goes on evenly.
  const c = g.getAttribute('color'),
    p = g.getAttribute('position');
  for (let i = 0; i < p.count; i += 1) expect(c.getX(i)).toBeCloseTo(p.getX(i));
});
