import { describe, expect, it } from 'vitest';
import { noteSchema } from '../net/notes';
import { Flight } from './toss';

const knock = { vx: 3, vz: 1, seed: 0.4 };
const dt = 1 / 60;

describe('a friend who is thrown up', () => {
  it('flies from where he was hit and is back at his own place afterwards', () => {
    const f = new Flight(knock, 10, 20);
    const { plan } = f;
    // His own news says the same, more than half a second later.
    const news = (t: number) => {
      const own = new Flight(knock, 10, 20);
      const p = { x: 10, z: 20 };
      const base = { x: 10, z: 20 };
      if (t > 0) own.step(t, p);
      return t > 0 ? p : base;
    };
    let last = { x: 10, z: 20 };
    let t = 0,
      going = true;
    while (going && t < 8) {
      t += dt;
      const p = { ...news(t - 0.7) };
      going = f.step(dt, p);
      // No jump on the way: not when he is hit, nor when his own place counts again.
      expect(Math.hypot(p.x - last.x, p.z - last.z)).toBeLessThan(0.15);
      last = p;
    }
    expect(going).toBe(false);
    expect(t).toBeLessThan(plan.seconds + 3);
    expect(last.x).toBeCloseTo(10 + plan.x, 1);
    expect(last.z).toBeCloseTo(20 + plan.z, 1);
  });
  it('is over at once when somebody puts him far away', () => {
    const f = new Flight(knock, 0, 0);
    expect(f.step(dt, { x: 60, z: 0 })).toBe(false);
  });
  it('comes back softly also when his page did not play it', () => {
    const f = new Flight(knock, 0, 0);
    let p = { x: 0, z: 0 },
      n = 0;
    while (n < 600 && f.step(dt, (p = { x: 0, z: 0 }))) n += 1;
    expect(n).toBeLessThan(600);
    expect(Math.hypot(p.x, p.z)).toBeLessThan(0.05);
  });
  it('the word for it is small and is checked', () => {
    const note = { k: 'toss', to: 'p2', x: 1, z: 2, vx: 3, vz: 0, seed: 0.5 };
    expect(noteSchema.safeParse(note).success).toBe(true);
    expect(noteSchema.safeParse({ ...note, vx: 90 }).success).toBe(false);
    expect(JSON.stringify(note).length).toBeLessThan(120);
  });
});
