import { describe, expect, test } from 'vitest';
import {
  ballAt,
  bowl,
  count,
  newMatch,
  nextOver,
  onStumps,
  resolve,
  ruleText,
  suits,
  timing,
  verdict,
} from './rules';
import type { Delivery, Outcome, Rule, Shot } from './rules';
import { rng } from '../../../../systems/npc';

const TRY: Rule = { id: 'try' };
const TIP: Rule = { id: 'tip' };
const half = () => 0.5;
const ball = (o: Partial<Delivery> = {}): Delivery => ({
  length: 'good',
  x: 0,
  swing: 0,
  time: 1.2,
  slower: false,
  ...o,
});

test('the ball leaves the hand, bounces, and arrives where it was aimed', () => {
  for (let i = 0; i < 40; i += 1) {
    const d = bowl(i % 7);
    expect(ballAt(d, 0)[1]).toBeCloseTo(2.05);
    expect(ballAt(d, 1)[0]).toBeCloseTo(d.x);
    expect(ballAt(d, 1)[2]).toBeCloseTo(0);
    const heights = Array.from({ length: 50 }, (_, k) => ballAt(d, k / 50)[1]);
    expect(Math.min(...heights)).toBeLessThan(0.25);
  }
});

describe('a ball', () => {
  test('the right shot at the right time clears the wall', () => {
    const full = ball({ length: 'full' });
    expect(resolve(full, 'loft-straight', 0, TIP, 1, half)).toMatchObject({
      runs: 6,
      out: false,
      note: 'Perfect timing',
    });
    expect(suits('loft-straight', ball({ length: 'yorker' }))).toBeLessThan(
      0.2,
    );
  });
  test('missing a straight one is bowled, a wide is a run', () => {
    expect(onStumps(ball({ length: 'full' }))).toBe(true);
    expect(onStumps(ball({ length: 'short' }))).toBe(false);
    const full = ball({ length: 'full' });
    expect(resolve(full, undefined, undefined, TIP, 0).out).toBe(true);
    expect(resolve(full, 'ground-left', 0.4, TIP, 0).out).toBe(true);
    const wide = resolve(ball({ x: 0.9 }), undefined, undefined, TIP, 0);
    expect(wide).toMatchObject({ runs: 1, wide: true, out: false });
  });
  test('early and late are told apart', () => {
    expect(resolve(ball(), 'block', -0.1, TIP, 1, half).note).toBe('Early');
    expect(resolve(ball(), 'block', 0.1, TIP, 1, half).note).toBe('Late');
    expect(timing(0.02, 'ground-left')).toBe(1);
    expect(timing(0.2, 'ground-left')).toBe(0);
    expect(timing(0.2, 'block')).toBeGreaterThan(0);
  });
});

describe('house rules', () => {
  test('over Aunty’s wall is out, along the ground is not', () => {
    const rule: Rule = { id: 'aunty', side: 'left' };
    const d = ball({ length: 'short', x: -0.3 });
    expect(resolve(d, 'loft-left', 0, rule, 1, half).out).toBe(true);
    expect(resolve(d, 'ground-left', 0, rule, 1, half).runs).toBe(4);
  });
  test('the long side counts double', () => {
    const rule: Rule = { id: 'double', side: 'right' };
    const d = ball({ length: 'full', x: 0.3 });
    expect(resolve(d, 'ground-right', 0, rule, 1, half).runs).toBe(8);
  });
  test('nobody is out on the try ball', () => {
    const d = ball({ length: 'full' });
    expect(resolve(d, undefined, undefined, TRY, 0).out).toBe(false);
    expect(resolve(d, undefined, undefined, TRY, 1).out).toBe(true);
  });
  test('every rule can be said', () => {
    for (const m of [newMatch(), newMatch(3)]) {
      expect(new Set(m.rules.map((r) => r.id)).size).toBe(3);
      for (const r of m.rules) expect(ruleText(r).length).toBeGreaterThan(20);
    }
  });
});

test('the book: overs, wides, winning and losing', () => {
  const run = (runs: number, more: Partial<Outcome> = {}): Outcome => ({
    runs,
    out: false,
    text: '',
    ...more,
  });
  const m = newMatch(0, 10, () => 0);
  expect(m.target).toBe(20);
  for (let i = 0; i < 5; i += 1) expect(count(m, run(1))).toBe(false);
  expect(count(m, run(1, { wide: true }))).toBe(false);
  expect(m.balls).toBe(5);
  expect(count(m, run(4))).toBe(true);
  nextOver(m);
  expect(m.overs).toEqual([10]);
  expect(m.total).toBe(20);
  for (let i = 0; i < 2; i += 1) count(m, run(6));
  expect(m.state).toBe('won');
  expect(verdict(m)).toBe('Won with 10 balls left');
  const lost = newMatch(0, 0, () => 0);
  for (let i = 0; i < 3; i += 1) count(lost, run(0, { out: true }));
  expect(lost.state).toBe('lost');
  expect(verdict(lost)).toBe('Lost by 19 runs');
});

test('a fair fight: good batting usually wins, poor batting does not', () => {
  const random = rng(7);
  const play = (error: number, wise: boolean) => {
    let wins = 0;
    for (let g = 0; g < 200; g += 1) {
      const m = newMatch(1, 0, random);
      while (m.state === 'on') {
        const d = bowl(1, random);
        const rule = m.rules[Math.min(2, m.overs.length)]!;
        const shots: Shot[] = [
          'ground-left',
          'ground-right',
          'loft-straight',
          'loft-left',
          'loft-right',
          'block',
        ];
        const good = shots
          .filter((s) => !(rule.id === 'aunty' && s === `loft-${rule.side}`))
          .sort((a, b) => suits(b, d) - suits(a, d));
        const shot =
          Math.abs(d.x) > 0.72
            ? undefined
            : wise
              ? good[0] === 'block' && d.length !== 'yorker'
                ? good[1]
                : good[0]
              : shots[Math.floor(random() * 6)];
        const e = (random() * 2 - 1) * error;
        if (count(m, resolve(d, shot, shot && e, rule, m.balls % 6, random)))
          nextOver(m);
      }
      if (m.state === 'won') wins += 1;
    }
    return wins / 200;
  };
  expect(play(0.07, true)).toBeGreaterThan(0.6);
  expect(play(0.16, false)).toBeLessThan(0.3);
});
