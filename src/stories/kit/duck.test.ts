import { describe, expect, test } from 'vitest';
import { sample } from '../../minigames/sports/athlete';
import { Ducking, duckUnder } from './duck';

const DT = 1 / 60;

describe('ducking', () => {
  test('goes down quickly and comes up slowly', () => {
    const d = new Ducking();
    const until = (down: boolean, done: () => boolean) => {
      let t = 0;
      while (!done() && t < 3) {
        d.update(DT, down, true);
        t += DT;
      }
      return t;
    };
    const down = until(true, () => d.depth === 1);
    const up = until(false, () => d.depth === 0);
    expect(down).toBeLessThan(0.2);
    expect(up).toBeGreaterThan(down * 2);
    expect(up).toBeLessThan(0.6);
  });

  test('bends the knees and leans forward; the arm goes up only when something comes', () => {
    const d = new Ducking();
    const { tracks } = d.stance;
    for (let i = 0; i < 60; i += 1) d.update(DT, true, false);
    expect(sample(tracks.hip!, 0, 2)).toBeLessThan(-0.3);
    expect(sample(tracks.spine!, 0, 1)).toBeGreaterThan(0.4);
    expect(sample(tracks.handL!, 0, 2)).toBeLessThan(0.7);
    for (let i = 0; i < 60; i += 1) d.update(DT, true, true);
    expect(sample(tracks.handL!, 0, 2)).toBeGreaterThan(1.1);
    // No foot is told to move.
    expect(tracks.footL ?? tracks.step).toBeUndefined();
  });

  test('covers the head with the arm one asks for', () => {
    for (const arm of [0, 1] as const) {
      const { tracks, contact } = duckUnder(arm);
      const [up, low] = arm
        ? [tracks.handR!, tracks.handL!]
        : [tracks.handL!, tracks.handR!];
      expect(sample(up, contact, 2)).toBeGreaterThan(sample(low, contact, 2));
      expect(sample(tracks.hip!, contact, 2)).toBeLessThan(-0.3);
    }
  });
});
