import { describe, expect, test } from 'vitest';
import { rng } from '../../systems/npc';
import { BodyTrack, Clock } from './basketball-line';
import type { Shown, Stand } from './basketball-line';

const FRAME = 1 / 60;
const stand = (at: Stand['at'], more: Partial<Stand> = {}): Stand => ({
  at,
  pose: 'free',
  side: 1,
  ...more,
});

describe('the clock of a friend', () => {
  test('waits as long as the slowest word needs, and runs evenly', () => {
    const luck = rng(3);
    const clock = new Clock(0.1);
    const post: { at: number; s: number }[] = [];
    let last = 0,
      slowest = 0,
      fastest = 0,
      late = 0;
    for (let i = 0; i < 60 * 20; i += 1) {
      const now = i * FRAME;
      if (i % 4 === 0) {
        last = Math.max(last, now + 0.08 + 0.07 * luck());
        post.push({ at: last, s: now });
      }
      while (post.length && post[0]!.at <= now) {
        const { s } = post.shift()!;
        // A word that comes after its time.
        if (now > 3 && s < clock.shown) late += 1;
        clock.hear(now, s);
      }
      const was = clock.shown;
      clock.tick(FRAME, now);
      if (now < 1) continue;
      const rate = (clock.shown - was) / FRAME;
      slowest = Math.max(slowest, 1 - rate);
      fastest = Math.max(fastest, rate - 1);
      expect(now - clock.shown).toBeLessThan(0.2);
    }
    expect(late).toBe(0);
    expect(slowest).toBeLessThan(0.151);
    expect(fastest).toBeLessThan(0.151);
  });

  test('is set anew after a long silence', () => {
    const clock = new Clock(0.1);
    clock.hear(1, 0.9);
    clock.tick(FRAME, 1);
    // His page slept: his clock is ten seconds behind now.
    for (let t = 1; t < 14; t += FRAME) {
      clock.hear(t, t - 10);
      clock.tick(FRAME, t);
    }
    expect(clock.shown).toBeCloseTo(14 - 10, 0);
  });
});

describe('the way of a body', () => {
  const out = {} as Shown;
  test('is a smooth curve through every place he was at', () => {
    const track = new BodyTrack();
    const x = (s: number) => Math.sin(s * 2) * 3,
      vx = (s: number) => Math.cos(s * 2) * 6;
    for (let s = 0; s < 3; s += 0.07)
      track.push(s, 4, stand([x(s), s, 0, vx(s), 1]));
    for (let s = 0; s < 2.8; s += FRAME) {
      expect(track.at(s, 4, out)).toBe(true);
      expect(out.x).toBeCloseTo(x(s), 2);
      expect(out.z).toBeCloseTo(s, 5);
      expect(Math.abs(out.vx - vx(s))).toBeLessThan(0.1);
    }
  });
  test('goes on for a moment without news and then stands', () => {
    const track = new BodyTrack();
    track.push(0, 1, stand([0, 0, 0, 4, 0]));
    track.at(0.1, 1, out);
    expect(out.x).toBeGreaterThan(0.25);
    track.at(5, 1, out);
    expect(out.x).toBeCloseTo(0.5);
    expect(out.vx).toBe(0);
  });
  test('turns the short way round', () => {
    const track = new BodyTrack();
    track.push(0, 1, stand([0, 0, 3.1, 0, 0]));
    track.push(0.1, 1, stand([0, 0, -3.1, 0, 0]));
    track.at(0.05, 1, out);
    expect(Math.abs(out.yaw)).toBeGreaterThan(3.1);
  });
  test('knows nothing of a ball before it, and forgets the one that is over', () => {
    const track = new BodyTrack();
    track.push(0, 1, stand([0, 0, 0, 0, 0]));
    expect(track.push(0.07, 1, stand([1, 0, 0, 0, 0]))).toBe(0);
    expect(track.push(0.14, 2, stand([9, 0, 0, 0, 0]))).toBeUndefined();
    expect(track.at(0.1, 1, out)).toBe(true);
    expect(out.x).toBeCloseTo(1);
    expect(track.at(0.2, 2, out)).toBe(true);
    expect(out.x).toBe(9);
    expect(track.at(0.2, 1, out)).toBe(false);
  });
  test('whoever runs against a wall does not swing', () => {
    const track = new BodyTrack();
    track.push(0, 1, stand([2, 0, 0, 6, 0]));
    track.push(0.1, 1, stand([2, 0, 0, 6, 0]));
    for (let s = 0; s < 0.1; s += 0.01) {
      track.at(s, 1, out);
      expect(out.x).toBeCloseTo(2, 5);
    }
  });
});
