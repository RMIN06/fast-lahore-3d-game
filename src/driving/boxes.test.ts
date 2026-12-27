import { describe, expect, test } from 'vitest';
import { boxOf, boxOnBox } from './boxes';
import { Motion } from './motion';
import type { Contact } from './motion';
import { SPECS } from './specs';
import type { Box2 } from './walls';

const k = (): Contact => ({ nx: 0, nz: 0, depth: 0, px: 0, pz: 0, what: '' });
const box = (x: number, z: number, yaw = 0, hx = 2, hz = 1): Box2 => ({
  x,
  z,
  yaw,
  hx,
  hz,
});

describe('box against box', () => {
  test('nose to tail: straight back, in the middle', () => {
    const out = k();
    expect(boxOnBox(box(0, 0), box(3.9, 0), out)).toBe(true);
    expect(out.nx).toBeCloseTo(-1);
    expect(out.nz).toBeCloseTo(0);
    expect(out.depth).toBeCloseTo(0.1);
    expect(out.px).toBeCloseTo(1.95);
    expect(out.pz).toBeCloseTo(0);
  });

  test('only the overlap counts for the point', () => {
    const out = k();
    expect(boxOnBox(box(0, 0), box(3.9, 1), out)).toBe(true);
    expect(out.nx).toBeCloseTo(-1);
    expect(out.pz).toBeCloseTo(0.5);
  });

  test('apart, also when only a slanted axis shows it', () => {
    expect(boxOnBox(box(0, 0), box(4.1, 0), k())).toBe(false);
    expect(boxOnBox(box(0, 0), box(3.3, 2.3, Math.PI / 4), k())).toBe(false);
  });

  test('the way out frees it, whatever the turn', () => {
    let seed = 5;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let met = 0;
    for (let i = 0; i < 4000; i += 1) {
      const a = box(random() * 4 - 2, random() * 4 - 2, random() * 7),
        b = box(random() * 4 - 2, random() * 4 - 2, random() * 7, 0.9, 0.3);
      const out = k(),
        back = k();
      if (!boxOnBox(a, b, out)) {
        expect(boxOnBox(b, a, back)).toBe(false);
        continue;
      }
      met += 1;
      // The same from the other side.
      expect(boxOnBox(b, a, back)).toBe(true);
      expect(back.depth).toBeCloseTo(out.depth, 3);
      expect(back.px).toBeCloseTo(out.px, 6);
      expect(back.pz).toBeCloseTo(out.pz, 6);
      expect(Math.hypot(out.nx, out.nz)).toBeCloseTo(1);
      a.x += out.nx * (out.depth + 2e-4);
      a.z += out.nz * (out.depth + 2e-4);
      expect(boxOnBox(a, b, k())).toBe(false);
    }
    expect(met).toBeGreaterThan(1000);
  });

  test('the box of a vehicle lies where it stands', () => {
    const m = new Motion(SPECS.suv);
    m.put({ x: 3, y: 0, z: -2, yaw: 1 });
    const out = box(0, 0);
    boxOf(m, out);
    expect(out).toEqual({ x: 3, z: -2, yaw: 1, hx: 2.19, hz: 0.94 });
  });
});
