import { describe, expect, test } from 'vitest';
import { rng } from '../../systems/npc';
import { OPPONENTS, Round } from './rules';
import { keyOf, needle, read } from './sign';
import {
  after,
  bounce,
  Effort,
  END,
  falling,
  GLANCE,
  glances,
  MOST,
  pace,
} from './strain';
import type { Situation } from './strain';

const quiet: Situation = {
  act: 'grip',
  lean: 0,
  push: 0,
  guard: 0,
  tired: 0,
  close: true,
};
const settle = (s: Partial<Situation>) => {
  const e = new Effort();
  for (let i = 0; i < 240; i += 1) e.step(1 / 60, { ...quiet, ...s });
  return e.out;
};

describe('how bodies strain', () => {
  test('push: shoulder forward, back turned, hips up; never more than a body can', () => {
    const idle = settle({}).spine[1],
      push = settle({ push: 1 });
    expect(push.spine[1]).toBeGreaterThan(idle + 0.12);
    expect(push.spine[1]).toBeLessThan(MOST.turn + 0.001);
    expect(push.hip[1]).toBeGreaterThan(0.02);
    expect(push.squint).toBeGreaterThan(0.7);
    expect(push.edge).toBeGreaterThan(0.9);
  });

  test('behind: the body leans to the losing side, at most 18 degrees', () => {
    const lost = settle({ lean: -1 });
    expect(lost.spine[2]).toBeLessThan(-0.25);
    expect(lost.spine[2]).toBeGreaterThan(-MOST.over - 0.02);
    expect(settle({ lean: 1 }).spine[2]).toBeGreaterThan(0.05);
  });

  test('tired: the breath gets deeper', () => {
    const deep = (tired: number) => {
      const e = new Effort();
      let most = 0;
      for (let i = 0; i < 600; i += 1)
        most = Math.max(
          most,
          Math.abs(e.step(1 / 60, { ...quiet, tired }).breath),
        );
      return most;
    };
    expect(deep(1)).toBeGreaterThan(deep(0) * 2.5);
  });

  test('fingers close one after the other and are locked before the round begins', () => {
    const e = new Effort();
    const shut = [0, 0, 0, 0, 0];
    for (let i = 1; i <= 66; i += 1) {
      const { fingers } = e.step(1 / 60, quiet);
      fingers.forEach((f, k) => {
        if (f > 0.99 && !shut[k]) shut[k] = i;
      });
    }
    expect(shut.every((v, i) => v > 0 && (i === 0 || v > shut[i - 1]!))).toBe(
      true,
    );
  });

  test('the parts of the body together are always one body', () => {
    const e = new Effort();
    for (const act of ['rest', 'grip', 'cheer', 'shake', 'rub'] as const)
      for (let i = 0; i < 20; i += 1) {
        const { part } = e.step(1 / 60, { ...quiet, act });
        const all = Object.values(part).reduce((a, b) => a + b, 0);
        expect(all).toBeCloseTo(1, 5);
      }
  });

  test('the glance comes with the ring, never before it', () => {
    expect(glances('rest', 0)).toBe(false);
    expect(glances('rest', 0.7)).toBe(false);
    expect(glances('hold', 0)).toBe(true);
    // It is over before the shortest warning is.
    for (const o of Object.values(OPPONENTS))
      expect(GLANCE).toBeLessThan(o.warning);
  });

  test('the end: down, slam, slowly, arms up, hands shaken', () => {
    expect(falling(0)).toBe(0);
    expect(falling(END.slam)).toBe(1);
    expect(pace(0.1)).toBe(1);
    expect(pace(END.slam + 0.1)).toBeLessThan(0.5);
    expect(pace(END.slow)).toBe(1);
    expect(bounce(END.slam - 0.01)).toBe(0);
    expect(bounce(END.slam + 0.13)).toBeCloseTo(1);
    expect(bounce(END.slam + 1)).toBe(0);
    expect([0.2, 1.5, 3].map((t) => after(t, true, true))).toEqual([
      'grip',
      'cheer',
      'shake',
    ]);
    expect([0.2, 1.5, 3].map((t) => after(t, false, false))).toEqual([
      'grip',
      'rub',
      'rest',
    ]);
  });
});

describe('the sign over the hands', () => {
  test('shows the numbers of the round, at every moment of it', () => {
    const random = rng(7);
    for (const o of Object.values(OPPONENTS)) {
      const round = new Round(o, random);
      const words = new Set<string>();
      for (let i = 0; i < 60 * 60 && !round.winner; i += 1) {
        const holding = round.beat.kind === 'hold';
        const { beat } = round;
        if (beat.kind === 'push' && beat.t >= beat.at) round.push();
        round.update(1 / 60, holding);
        const r = read(round, true, holding);
        words.add(r.word);
        expect(r.lean).toBe(round.lean);
        expect(r.mine).toBe(round.strength);
        expect(r.word === 'HOLD').toBe(round.beat.kind === 'hold');
        expect(r.word === 'PUSH').toBe(round.beat.kind === 'push');
        expect(r.theirs).toBeGreaterThanOrEqual(0);
        expect(r.theirs).toBeLessThanOrEqual(1);
        // PUSH is bright exactly while a click counts as good.
        if (r.word === 'PUSH' && r.lit)
          expect(Math.abs(round.beat.t - round.beat.at)).toBeLessThanOrEqual(
            o.good,
          );
      }
      expect(words.size).toBe(3);
    }
  });

  test('your side is on the left, and only news is drawn again', () => {
    expect(Math.cos(needle(1))).toBeLessThan(Math.cos(needle(0)));
    expect(Math.cos(needle(-1))).toBeGreaterThan(Math.cos(needle(0)));
    const round = new Round(OPPONENTS.easy, rng(1));
    const a = keyOf(read(round, true, false), '', 'Zain');
    round.lean += 0.001;
    expect(keyOf(read(round, true, false), '', 'Zain')).toBe(a);
    round.lean = 0.3;
    expect(keyOf(read(round, true, false), '', 'Zain')).not.toBe(a);
  });
});
