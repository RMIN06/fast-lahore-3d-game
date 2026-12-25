import { describe, expect, it } from 'vitest';
import { BITE, COUGHS, Honour, Lap, PushStart } from './ride';
import type { Pose2 } from './ride';

const probe: Pose2 = { x: 0, z: 0, a: 0, bend: 0 };
const laps = [
  new Lap([7, -1.2], -1, 2.4, [-8, 8]),
  new Lap([7, -1.2], 1, 2.4, [-8, 8]),
  new Lap([-3, 2], 1, -2.4, [-8, 8]),
];

describe('the lap', () => {
  it('begins where the bike stands and closes without a jump', () => {
    for (const lap of laps) {
      const a = { ...lap.at(0, probe) },
        b = { ...lap.at(lap.length, probe) };
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(1e-6);
      let old = a;
      for (let s = 0.05; s < lap.length; s += 0.05) {
        const p = { ...lap.at(s, probe) };
        const way = Math.hypot(p.x - old.x, p.z - old.z);
        expect(way).toBeGreaterThan(0.045);
        expect(way).toBeLessThan(0.0505);
        // It looks where it goes.
        const dir = Math.atan2(p.z - old.z, p.x - old.x);
        expect(Math.cos(dir - p.a)).toBeGreaterThan(0.99);
        old = p;
      }
    }
    expect(laps[0]!.at(0, probe)).toMatchObject({ x: 7, z: -1.2 });
    expect(Math.cos(laps[0]!.at(0, probe).a)).toBeCloseTo(-1);
  });
});

describe('the push start', () => {
  it('coughs, coughs, starts, whenever one waits for the green', () => {
    const p = new PushStart();
    const heard: string[] = [];
    let t = 0;
    while (!p.started && t < 60) {
      p.update(0.05);
      t += 0.05;
      if (p.ready && p.since > 0.6) heard.push(p.bite());
    }
    expect(heard).toEqual([...Array(COUGHS).fill('cough'), 'start']);
    expect(t).toBeLessThan(12);
  });
  it('too early and too late cost time, never the game', () => {
    const p = new PushStart();
    for (let i = 0; i < 12; i += 1) p.update(0.05);
    expect(p.bite()).toBe('slow');
    for (let i = 0; i < 400; i += 1) {
      p.update(0.05);
      if (p.v > BITE[1]) break;
    }
    expect(p.bite()).toBe('fast');
    let t = 0;
    while (!p.started && (t += 0.05) < 60) {
      p.update(0.05);
      if (p.ready && p.since > 0.6) p.bite();
    }
    expect(p.started).toBe(true);
  });
  it('somebody who never presses gets the green again and again', () => {
    const p = new PushStart();
    let greens = 0,
      was = false;
    for (let t = 0; t < 60; t += 0.05) {
      p.update(0.05);
      if (p.ready && !was) greens += 1;
      was = p.ready;
    }
    expect(greens).toBeGreaterThan(3);
  });
});

describe('the lap of honour', () => {
  it('comes home and stands where it began, slow in the bends', () => {
    for (const lap of laps)
      for (const gas of [true, false]) {
        const h = new Honour(lap);
        h.v = 2.5;
        let s = 10,
          t = 0;
        while (s < lap.length - 0.12 && t < 60) {
          h.update(0.033, s, gas, probe, lap.length);
          s += h.v * 0.033;
          t += 0.033;
          expect(Math.abs(h.lean)).toBeLessThan(0.75);
        }
        expect(t).toBeLessThan(25);
        expect(h.v).toBeLessThan(1);
      }
  });
});
