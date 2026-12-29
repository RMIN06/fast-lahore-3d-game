import { expect, test } from 'vitest';
import { momentOf, Moments } from './moments';
import type { Play } from './play';

const CREASE = 8.84;
const play = (more: Partial<Record<keyof Play, unknown>>) =>
  ({
    phase: 'live',
    t: 3,
    due: 3.2,
    hitAt: 0.7,
    holder: -1,
    catching: false,
    diving: false,
    flying: 0,
    runners: [],
    ...more,
  }) as unknown as Play;

test('what is worth it', () => {
  expect(momentOf(play({}), CREASE)).toBeUndefined();
  expect(momentOf(play({ t: 0.71, stroke: { sure: 6 } }), CREASE)).toBe('six');
  expect(momentOf(play({ stroke: { sure: 6 } }), CREASE)).toBeUndefined();
  expect(momentOf(play({ catching: true, diving: true }), CREASE)).toBe(
    'catch',
  );
  expect(momentOf(play({ catching: true }), CREASE)).toBeUndefined();
  const run = (x: number) =>
    momentOf(play({ flying: 1, runners: [{ x, v: 5, end: 1 }] }), CREASE);
  expect(run(7.5)).toBe('runout');
  expect(run(1)).toBeUndefined();
});

test('time slows down once for a ball and comes back', () => {
  const m = new Moments();
  const p = play({ catching: true, diving: true });
  const at = p as unknown as { t: number; phase: string; holder: number };
  let slowest = 1,
    real = 0;
  while (real < 6) {
    const d = m.step(1 / 60, p, CREASE);
    slowest = Math.min(slowest, d * 60);
    real += 1 / 60;
    at.t += d;
    if (at.t > 3.2) {
      at.phase = 'dead';
      at.holder = 2;
    }
  }
  expect(slowest).toBeLessThan(0.4);
  expect(m.now).toBeUndefined();
  expect(m.step(1 / 60, p, CREASE)).toBeCloseTo(1 / 60, 9);
  // Whatever hangs: it never lasts long.
  const hangs = new Moments();
  const still = play({ catching: true, diving: true });
  for (let i = 0; i < 60 * 4; i += 1) hangs.step(1 / 60, still, CREASE);
  expect(hangs.now).toBeUndefined();
});
