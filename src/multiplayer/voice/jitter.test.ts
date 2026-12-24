import { describe, expect, test } from 'vitest';
import { FRAME, Jitter, MAX_WAIT, MIN_WAIT } from './jitter';

/** Bundles of three pieces; `late(n)` is how much later than usual one comes (s). */
function talk(
  jitter: Jitter,
  bundles: number,
  late: (n: number) => number = () => 0,
  from = { seq: 0, at: 10 },
) {
  const played: { seq: number; at: number; wait: number }[] = [];
  let arrives = 0;
  for (let n = 0; n < bundles; n += 1) {
    // One line: nothing overtakes.
    arrives = Math.max(arrives, from.at + n * 3 * FRAME + late(n));
    for (let i = 0; i < 3; i += 1) {
      const seq = (from.seq + n * 3 + i) & 0xffff;
      const at = jitter.place(seq, arrives);
      if (at !== undefined) played.push({ seq, at, wait: at - arrives });
    }
  }
  return played;
}
const gaps = (played: { at: number }[]) =>
  played.slice(1).map((p, i) => p.at - played[i]!.at);

describe('waiting buffer of a voice', () => {
  test('an even line plays without a seam, after the shortest wait', () => {
    const played = talk(new Jitter(), 50);
    expect(played).toHaveLength(150);
    expect(played[0]!.wait).toBeCloseTo(MIN_WAIT);
    for (const gap of gaps(played)) expect(gap).toBeCloseTo(FRAME, 9);
  });

  test('small unevenness is not heard', () => {
    const played = talk(new Jitter(), 50, (n) => (n % 3) * 0.03);
    for (const gap of gaps(played)) expect(gap).toBeCloseTo(FRAME, 9);
  });

  test('nothing overlaps and nothing is played in the past', () => {
    const played = talk(new Jitter(), 200, (n) => ((n * 7919) % 10) * 0.04);
    for (const gap of gaps(played)) expect(gap).toBeGreaterThan(FRAME - 1e-9);
    for (const p of played) expect(p.wait).toBeGreaterThanOrEqual(0);
  });

  test('an uneven line makes it wait longer, a good one shorter again', () => {
    const jitter = new Jitter();
    talk(jitter, 60, (n) => (n % 10 === 9 ? 0.2 : 0));
    expect(jitter.wait).toBeGreaterThan(MIN_WAIT);
    expect(jitter.wait).toBeLessThanOrEqual(MAX_WAIT);
    for (let i = 1; i < 20; i += 1)
      talk(jitter, 10, undefined, { seq: 1000 * i, at: 100 * i });
    expect(jitter.wait).toBeCloseTo(MIN_WAIT);
  });

  test('after a jam it drops until the delay is short again', () => {
    const played = talk(new Jitter(), 100, (n) =>
      n >= 20 && n < 40 ? (40 - n) * 3 * FRAME : 0,
    );
    expect(played.length).toBeLessThan(300);
    for (const p of played.slice(-60))
      expect(p.wait).toBeLessThan(MAX_WAIT + 3 * FRAME);
  });

  test('a lost packet leaves its gap', () => {
    const jitter = new Jitter();
    const first = jitter.place(1, 5)!;
    expect(jitter.place(4, 5.06)).toBeCloseTo(first + 3 * FRAME);
  });

  test('old and doubled pieces are dropped, the count may turn over', () => {
    const jitter = new Jitter();
    const first = jitter.place(65_535, 5)!;
    expect(jitter.place(65_535, 5)).toBeUndefined();
    expect(jitter.place(65_530, 5)).toBeUndefined();
    expect(jitter.place(0, 5)).toBeCloseTo(first + FRAME);
  });

  test('a speaker who begins to count again is heard', () => {
    const jitter = new Jitter();
    jitter.place(900, 5);
    expect(jitter.place(0, 8)).toBeCloseTo(8 + MIN_WAIT);
  });
});
