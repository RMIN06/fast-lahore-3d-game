import { describe, expect, test } from 'vitest';
import { FRAME, Jitter, MAX_WAIT, MIN_WAIT, MOST } from './jitter';

/**
 * Bundles of three pieces; `late(n)` is how much later than usual one is ready
 * (s), and every tenth piece is silence between two words.
 */
function talk(
  jitter: Jitter,
  bundles: number,
  late: (n: number) => number = () => 0,
  from = 10,
) {
  const played: { at: number; wait: number }[] = [];
  const left = { words: 0, silence: 0 };
  let ready = 0;
  for (let n = 0; n < bundles; n += 1) {
    // One line: nothing overtakes.
    ready = Math.max(ready, from + n * 3 * FRAME + late(n));
    for (let i = 0; i < 3; i += 1) {
      const quiet = (n * 3 + i) % 10 === 9;
      const at = jitter.place(ready, quiet);
      if (at !== undefined) played.push({ at, wait: at - ready });
      else left[quiet ? 'silence' : 'words'] += 1;
    }
  }
  const gaps = played.slice(1).map((p, i) => p.at - played[i]!.at);
  return { played, left, gaps, holes: gaps.filter((g) => g > FRAME + 1e-6) };
}

describe('waiting buffer of a voice', () => {
  test('an even line plays without a seam, after a short wait', () => {
    const { played, gaps } = talk(new Jitter(), 50);
    expect(played).toHaveLength(150);
    expect(played[0]!.wait).toBeCloseTo(MIN_WAIT);
    for (const gap of gaps) expect(gap).toBeCloseTo(FRAME, 9);
  });

  test('a laptop that is busy for 0.15 s now and then is not heard', () => {
    const { left, holes } = talk(new Jitter(), 200, (n) =>
      n % 8 === 7 ? 0.15 : 0,
    );
    expect(holes).toHaveLength(0);
    expect(left.words).toBe(0);
  });

  test('pieces never lie on each other and are never played in the past', () => {
    const { played, gaps } = talk(
      new Jitter(),
      400,
      (n) => ((n * 7919) % 10) * 0.08,
    );
    for (const gap of gaps) expect(gap).toBeGreaterThan(FRAME - 1e-9);
    for (const p of played) expect(p.wait).toBeGreaterThanOrEqual(0);
  });

  test('jams of half a second: a few holes, then it waits long enough, and no word is cut', () => {
    const { left, holes } = talk(new Jitter(), 600, (n) =>
      n % 40 > 32 ? (41 - (n % 40)) * 3 * FRAME : 0,
    );
    expect(left.words).toBe(0);
    expect(holes.length).toBeLessThan(8);
  });

  test('the delay goes back in the silence between words', () => {
    const jitter = new Jitter();
    const { played, left } = talk(jitter, 300, (n) => (n === 20 ? 1 : 0));
    expect(left.words).toBe(0);
    expect(left.silence).toBeGreaterThan(5);
    expect(played.at(-1)!.wait).toBeLessThan(MAX_WAIT);
  });

  test('after a very long jam one part is left out, once', () => {
    const { played, holes } = talk(new Jitter(), 300, (n) =>
      n >= 20 && n < 90 ? (90 - n) * 3 * FRAME : 0,
    );
    expect(holes.length).toBeLessThan(3);
    for (const p of played) expect(p.wait).toBeLessThan(MOST + 2 * FRAME);
  });

  test('a good line makes the wait short again', () => {
    const jitter = new Jitter();
    talk(jitter, 60, (n) => (n % 10 === 9 ? 0.5 : 0));
    expect(jitter.wait).toBeGreaterThan(MIN_WAIT);
    expect(jitter.wait).toBeLessThanOrEqual(MAX_WAIT);
    for (let i = 1; i < 40; i += 1) talk(jitter, 10, undefined, 100 * i);
    expect(jitter.wait).toBeCloseTo(MIN_WAIT);
  });
});
