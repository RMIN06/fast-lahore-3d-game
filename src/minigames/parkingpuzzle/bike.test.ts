import { describe, expect, it } from 'vitest';
import { InstancedMesh, Matrix4 } from 'three';
import { BARS, FIXED, FRONT, partOf, REAR, STAND } from './bike';
import { Ground } from './ground';

describe('parts of the motorbike', () => {
  it('knows wheels, bars and stand by their place', () => {
    expect(partOf(-0.6, 0, 0)).toBe(REAR);
    expect(partOf(0.6, 0.57, 0.01)).toBe(FRONT);
    // Front guard, lamp, grips, mirror.
    for (const [x, y, z] of [
      [0.6, 0.605, 0.05],
      [0.5, 0.87, 0],
      [0.19, 0.995, -0.37],
      [0.285, 1.19, 0.31],
    ] as const)
      expect(partOf(x, y, z)).toBe(BARS);
    expect(partOf(-0.02, 0.025, -0.2)).toBe(STAND);
    // Tank, seat, engine, back guard, exhaust, pegs.
    for (const [x, y, z] of [
      [0.28, 0.875, 0],
      [-0.3, 0.83, 0],
      [0, 0.33, 0.1],
      [-0.6, 0.61, 0],
      [-0.86, 0.33, 0.14],
      [-0.02, 0.24, -0.2],
    ] as const)
      expect(partOf(x, y, z)).toBe(FIXED);
  });
});

describe('marks on the ground', () => {
  const at = (g: Ground, i: number) => {
    const m = new Matrix4();
    (g.root.children[0] as InstancedMesh).getMatrixAt(i, m);
    return m.elements;
  };
  it('reach from the beginning to the end of a ride', () => {
    const g = new Ground(12);
    g.clear([]);
    const i = g.begin();
    g.drag(i, 0, 1, 3, 1);
    const e = at(g, i);
    expect(e[12]).toBeCloseTo(1.5);
    expect(e[14]).toBeCloseTo(1);
    expect(Math.hypot(e[0]!, e[2]!)).toBeGreaterThan(3);
    g.dispose();
  });
  it('the old stains stay, new marks take turns', () => {
    const g = new Ground(10);
    g.clear([[1, 2, 1, 1, 0]]);
    for (let n = 0; n < 40; n += 1) {
      const i = g.begin(2);
      expect(i).toBeGreaterThan(0);
      expect(i + 1).toBeLessThan(10);
    }
    expect(at(g, 0)[12]).toBeCloseTo(1);
    g.dispose();
  });
});
