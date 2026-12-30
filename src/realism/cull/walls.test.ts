import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import { wallsOf } from './walls';

const outline = [
  [0, 0],
  [30, 0],
  [30, 20],
  [0, 20],
] as const;
/** A house 6 m high with a hole in the long wall at z = 0 from x = 12 to 16. */
function house(): THREE.Group {
  const g = new THREE.Group(),
    add = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
    ) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d));
      m.position.set(x, y, z);
      g.add(m);
    };
  add(12, 6, 0.3, 6, 3, 0);
  add(14, 6, 0.3, 23, 3, 0);
  add(4, 2, 0.3, 14, 5, 0);
  add(30, 6, 0.3, 15, 3, 20);
  add(0.3, 6, 20, 0, 3, 10);
  add(0.3, 6, 20, 30, 3, 10);
  add(30, 0.2, 20, 15, 6.1, 10);
  return g;
}

describe('walls that hide', () => {
  const walls = wallsOf('A', outline, [[25, 0]], house());
  const front = walls.filter((w) => w.az < 2 && w.bz < 2 && w.az === w.bz);
  test('along all four sides, a little inside of them, as high as the roof', () => {
    expect(walls.length).toBeGreaterThanOrEqual(5);
    for (const w of walls) {
      expect(w.top).toBeCloseTo(6.2, 1);
      for (const [x, z] of [
        [w.ax, w.az],
        [w.bx, w.bz],
      ] as const) {
        expect(x).toBeGreaterThan(0.4);
        expect(x).toBeLessThan(29.6);
        expect(z).toBeGreaterThan(0.4);
        expect(z).toBeLessThan(19.6);
      }
    }
  });
  test('not where the wall is open and not at a door', () => {
    expect(front.length).toBeGreaterThan(0);
    for (const w of front)
      for (const x of [12.5, 14, 15.5, 25])
        expect(Math.min(w.ax, w.bx) < x && x < Math.max(w.ax, w.bx)).toBe(
          false,
        );
  });
  test('a plan without a house hides nothing', () => {
    expect(wallsOf('A', outline, [], new THREE.Group())).toEqual([]);
  });
});
