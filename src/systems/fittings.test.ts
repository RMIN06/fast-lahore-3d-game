import { expect, it } from 'vitest';
import blocks from '../../data/details/blocks.json';
import campus from '../../data/campus.json';

type Point = number[];
interface Fitting {
  kind: string;
  edge: Point[];
  at: number;
  z: number[];
  span?: number;
}

const gap = (a: Point, b: Point) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);

it('hangs every pipe, cable, box and lamp on a real wall of its block', () => {
  let seen = 0;
  for (const [id, block] of Object.entries(blocks.blocks)) {
    const list = (block as { fittings?: Fitting[] }).fittings ?? [];
    const corners = campus.buildings.find((b) => b.id === id)!
      .footprint as Point[];
    for (const f of list) {
      const [p, q] = f.edge as [Point, Point];
      const onWall = corners.some((c, i) => {
        const d = corners[(i + 1) % corners.length]!;
        return (
          (gap(c, p) < 0.5 && gap(d, q) < 0.5) ||
          (gap(c, q) < 0.5 && gap(d, p) < 0.5)
        );
      });
      expect(onWall, `${id} ${f.kind} ${f.at}`).toBe(true);
      expect(f.at).toBeGreaterThan(0);
      expect(f.at + (f.span ?? 0)).toBeLessThan(gap(p, q));
      expect(f.z[1]! >= f.z[0]! || f.kind === 'sag').toBe(true);
      seen++;
    }
  }
  expect(seen).toBeGreaterThan(20);
});
