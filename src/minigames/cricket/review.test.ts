import { describe, expect, test } from 'vitest';
import { rng } from '../../systems/npc';
import { STEP } from '../sports/flight';
import { CRICKET, cricketCourt } from '../sports/courts';
import type { Venue } from '../venue';
import { chooseBall, placeField } from './ai';
import type { Spot } from './ai';
import { delivery, forecast } from './bowling';
import type { Forecast } from './bowling';
import { groundOf } from './ground';
import { BOWLERS } from './people';
import { FIELDING, Play } from './play';
import type { Setup } from './play';
import {
  asks,
  decide,
  judge,
  linesOf,
  look,
  lose,
  placeAt,
  reviewable,
  reviews,
  settled,
  traceOf,
  umpire,
  wants,
  ZONE,
} from './review';
import type { Appeal, Check, ReviewReason } from './review';

const ground = groundOf(cricketCourt({ y: 0 } as Venue));
const base: Omit<Setup, 'delivery'> = {
  ground,
  field: placeField(
    ground,
    CRICKET.fields.normal as unknown as readonly Spot[],
  ),
  legs: [6.4, 6.4],
  skill: FIELDING.normal,
};
const FREE = { needed: undefined, balls: 30, wicketsLeft: 5 };

/** A forecast with only what the review looks at. */
const plan = (
  line: number,
  { height = 0.4, pitch = 0, full = false } = {},
): Forecast => ({
  ...forecast(ground, delivery(ground, 'fast', 4, 0)),
  land: full ? undefined : { x: 4, z: pitch, t: 0.45 },
  atStumps: { line, height },
});
const lbw = (z = 0.05, more: Partial<Appeal> = {}): Appeal => ({
  kind: 'lbw',
  touched: false,
  pad: { at: [8, 0.4, z], t: 0.7 },
  ...more,
});
const bat = (t: number) => ({
  at: [7.6, 0.5, 0.05] as [number, number, number],
  t,
});
const behind = (touched: boolean, more: Partial<Appeal> = {}): Appeal => ({
  kind: 'behind',
  touched,
  ...(touched && { bat: bat(0.7) }),
  ...more,
});

describe('the truth', () => {
  type Row = [
    name: string,
    a: Appeal,
    plan: Forecast,
    onField: boolean,
    out: boolean,
    reason: ReviewReason,
    kept: boolean,
  ];
  const call = "umpire's call";
  const rows: Row[] = [
    ['middle stump, given', lbw(), plan(0), true, true, 'hitting', false],
    ['middle stump, not given', lbw(), plan(0), false, true, 'hitting', true],
    ['centre 0.118: hitting', lbw(), plan(0.118), false, true, 'hitting', true],
    ['centre 0.120, given', lbw(), plan(0.12), true, true, call, true],
    ['centre 0.120, not given', lbw(), plan(0.12), false, false, call, true],
    ['centre 0.154, given', lbw(), plan(-0.154), true, true, call, true],
    ['centre 0.156: missing', lbw(), plan(0.156), true, false, 'missing', true],
    ['off stump missed', lbw(), plan(-0.2), false, false, 'missing', false],
    [
      'over the top',
      lbw(),
      plan(0, { height: 0.8 }),
      true,
      false,
      'missing',
      true,
    ],
    [
      'clips the bails',
      lbw(),
      plan(0, { height: 0.74 }),
      true,
      true,
      call,
      true,
    ],
    [
      'clips the bails, not given',
      lbw(),
      plan(0, { height: 0.74 }),
      false,
      false,
      call,
      true,
    ],
    [
      'pitched outside leg',
      lbw(),
      plan(0, { pitch: 0.13 }),
      true,
      false,
      'pitched outside leg',
      true,
    ],
    [
      'pitched on leg stump',
      lbw(),
      plan(0, { pitch: 0.118 }),
      true,
      true,
      'hitting',
      false,
    ],
    [
      'pitched outside off',
      lbw(),
      plan(0, { pitch: -0.4 }),
      true,
      true,
      'hitting',
      false,
    ],
    ['full toss', lbw(), plan(0, { full: true }), true, true, 'hitting', false],
    [
      'impact outside',
      lbw(0.2),
      plan(0.1),
      true,
      false,
      'impact outside',
      true,
    ],
    ['impact on the edge, given', lbw(0.13), plan(0), true, true, call, true],
    [
      'impact on the edge, not given',
      lbw(0.13),
      plan(0),
      false,
      false,
      call,
      true,
    ],
    [
      'impact on the edge but missing',
      lbw(0.13),
      plan(0.3),
      true,
      false,
      'missing',
      true,
    ],
    [
      'bat, then pad',
      lbw(0.05, { touched: true, bat: bat(0.69) }),
      plan(0),
      true,
      false,
      'bat first',
      true,
    ],
    [
      'pad, then bat',
      lbw(0.05, { touched: true, bat: bat(0.71) }),
      plan(0),
      true,
      true,
      'hitting',
      false,
    ],
    [
      'thin edge, not given',
      behind(true),
      plan(-0.3),
      false,
      true,
      'edge',
      true,
    ],
    ['thin edge, given', behind(true), plan(-0.3), true, true, 'edge', false],
    [
      'near miss, given',
      behind(false),
      plan(-0.2),
      true,
      false,
      'no edge',
      true,
    ],
    [
      'near miss, not given',
      behind(false),
      plan(-0.2),
      false,
      false,
      'no edge',
      false,
    ],
    [
      'no edge, but leg before',
      behind(false, { pad: lbw().pad }),
      plan(0),
      false,
      true,
      'hitting',
      true,
    ],
    [
      'no edge, only touching the wicket',
      behind(false, { pad: lbw().pad }),
      plan(0.13),
      true,
      false,
      call,
      true,
    ],
    [
      'no edge, off the pad, missing',
      behind(false, { pad: lbw().pad }),
      plan(0.4),
      true,
      false,
      'no edge',
      true,
    ],
  ];
  test.each(rows)('%s', (_, a, p, onField, out, reason, kept) => {
    const r = judge(a, p, onField);
    expect(r).toMatchObject({ onField, out, reason, kept });
    expect(r.changed).toBe(out !== onField);
    expect(r.by === undefined).toBe(!out);
    expect(lose(1, r)).toBe(kept ? 1 : 0);
    expect(lose(2, r)).toBe(kept ? 2 : 1);
  });
  test('nobody has less than no review', () => {
    expect(lose(0, judge(lbw(), plan(0), true))).toBe(0);
    expect([2, 5, 10].map(reviews)).toEqual([1, 1, 2]);
  });
  test('the zone is the outer stump and the size of the ball', () => {
    expect(ZONE.half).toBeCloseTo(0.119, 2);
    expect(ZONE.touch).toBeCloseTo(0.155, 3);
  });
  test('a ball that hits him before it lands has not pitched', () => {
    const early: Appeal = lbw(0.05, { pad: { ...lbw().pad!, t: 0.4 } });
    const p = plan(0, { pitch: 0.3 });
    expect(linesOf(early, p).pitching).toBe('none' satisfies Check);
    expect(judge(early, p, true).out).toBe(true);
  });
  test('no review on a free hit or a no-ball', () => {
    expect(reviewable(lbw())).toBe(true);
    expect(reviewable(lbw(), { freeHit: true })).toBe(false);
    expect(reviewable(lbw(), { noball: true })).toBe(false);
    expect(reviewable(undefined)).toBe(false);
  });
});

describe('the umpire', () => {
  test('is always right when it is clear, and sometimes wrong when it is close', () => {
    const r = rng(5);
    let close = 0,
      wrong = 0;
    for (let i = 0; i < 2000; i += 1) {
      const a = lbw(r() * 0.4);
      const p = plan((r() - 0.5) * 0.7, {
        height: 0.2 + r() * 0.7,
        pitch: (r() - 0.6) * 0.8,
      });
      const truth = judge(a, p, false);
      if (truth.reason === "umpire's call") continue;
      // How far the nearest line is that would change the answer.
      const gap = Math.max(
        p.land!.z - ZONE.half,
        Math.abs(a.pad!.at[2]) - ZONE.half,
        Math.abs(p.atStumps.line) - ZONE.half,
        p.atStumps.height - ZONE.high,
      );
      // A click taken for the bat has nothing to do with the lines.
      const eye = -0.92 + r() * 1.92;
      const bad = umpire(a, p, eye) !== truth.out;
      if (Math.abs(gap) > 0.11) expect(bad).toBe(false);
      // Close: less than two balls.
      else if (Math.abs(gap) < 0.07) {
        close += 1;
        wrong += Number(bad);
      }
    }
    expect(close).toBeGreaterThan(200);
    expect(wrong / close).toBeGreaterThan(0.05);
    expect(wrong / close).toBeLessThan(0.16);
  });
  test('hears every clear edge, and misses one soft one in five', () => {
    const r = rng(8);
    let deaf = 0,
      ghosts = 0;
    for (let i = 0; i < 2000; i += 1) {
      const eye = r() * 2 - 1;
      expect(umpire(behind(true, { loud: 0.5 }), plan(-0.3), eye)).toBe(true);
      deaf += Number(!umpire(behind(true, { loud: 0 }), plan(-0.3), eye));
      ghosts += Number(umpire(behind(false), plan(-0.3), eye));
    }
    expect(deaf / 2000).toBeGreaterThan(0.12);
    expect(deaf / 2000).toBeLessThan(0.25);
    expect(ghosts / 2000).toBeGreaterThan(0.02);
    expect(ghosts / 2000).toBeLessThan(0.07);
  });
});

describe('the computer asks', () => {
  test('from what it saw, never from the truth', () => {
    // Two different balls that look the same to two different eyes.
    const eye = 0.9;
    const off = eye ** 3 * 0.12;
    const p1 = plan(0.18, { pitch: 0.02, height: 0.4 });
    const p2 = plan(0.18 + off, { pitch: 0.02 + off, height: 0.4 + off * 0.6 });
    const a1 = lbw(0.05),
      a2 = lbw(0.05 + off);
    const v1 = look(a1, p1, eye, 0.12),
      v2 = look(a2, p2, 0, 0.12);
    for (const k of ['pitched', 'impact', 'line', 'height'] as const)
      expect(v1[k]).toBeCloseTo(v2[k]!, 9);
    for (const out of [true, false])
      for (const nerve of [0, 0.5, 1]) {
        const one = asks(a1, p1, out, 1, nerve, eye);
        expect(one).toBe(asks(a2, p2, out, 1, nerve, 0));
        expect(one).toBe(wants(v1, 'lbw', true, out, 1, nerve));
      }
    // An edge nobody heard and no edge at all: the same answer.
    for (const out of [true, false])
      expect(asks(behind(true), plan(-0.3), out, 1, 1, 0.99)).toBe(
        asks(behind(false), plan(-0.3), out, 1, 1, 0.99),
      );
  });
  test('only with a review left, and only when it thinks he was wrong', () => {
    expect(asks(lbw(), plan(0.4), true, 0, 1, 0)).toBe(false);
    expect(asks(lbw(), plan(0.4), true, 1, 0, 0)).toBe(true);
    expect(asks(lbw(), plan(0), true, 1, 1, 0)).toBe(false);
    expect(asks(lbw(), plan(0), false, 1, 0, 0)).toBe(true);
    expect(asks(behind(true), plan(-0.3), false, 1, 0, 0)).toBe(true);
    expect(asks(behind(false), plan(-0.3), true, 1, 0, 0)).toBe(true);
  });
  test('is wrong now and then, too', () => {
    const r = rng(2);
    let lost = 0,
      won = 0;
    for (let i = 0; i < 3000; i += 1) {
      const a = lbw(r() * 0.3),
        p = plan((r() - 0.5) * 0.6);
      const out = umpire(a, p, r() * 2 - 1);
      if (!asks(a, p, out, 2, 0.6, r() * 2 - 1)) continue;
      if (judge(a, p, out).changed) won += 1;
      else lost += 1;
    }
    expect(lost).toBeGreaterThan(20);
    expect(won).toBeGreaterThan(20);
  });
});

describe('the last word', () => {
  const lost = { runs: 0, out: 'lbw' as const, word: 'LBW!' };
  test('changes what is counted, once and for all', () => {
    const a = lbw(),
      p = plan(0.4);
    const saved = settled(lost, decide(a, true, judge(a, p, true)));
    expect(saved).toEqual({ runs: 0, out: undefined, word: 'NOT OUT' });
    const gone = settled(
      { runs: 0, word: 'Off the pads' },
      decide(a, false, judge(a, plan(0), false)),
    );
    expect(gone).toMatchObject({ out: 'lbw', runs: 0 });
  });
  test('without a review the umpire counts, right or wrong', () => {
    expect(settled(lost, decide(lbw(), false)).out).toBeUndefined();
    const miss = { runs: 0, word: 'Swing and a miss' };
    expect(settled(miss, decide(behind(false), false))).toBe(miss);
    expect(
      settled({ ...miss, extra: 'wide' as const }, decide(behind(false), true)),
    ).toMatchObject({ out: 'caught', extra: undefined });
  });
});

describe('the way the ball went', () => {
  const balls = () => {
    const r = rng(21);
    return Array.from({ length: 200 }, (_, i) => {
      const d = chooseBall(ground, BOWLERS[i % 4]!, 'normal', FREE, [], r);
      const p = new Play({ ...base, delivery: { ...d, noball: false } });
      if (i % 3) p.swing(p.plan.bat + r() * 0.16, r() - 0.5, 'ground');
      const heard: [string, number][] = [];
      p.on = (e) => heard.push([e.type, p.t]);
      while (p.phase !== 'dead' && p.t < 25) p.step();
      return { p, heard };
    });
  };
  test('is the real one: every contact at the moment it happened', () => {
    let bats = 0,
      pads = 0;
    for (const { p, heard } of balls()) {
      const t = traceOf(p);
      const when = (type: string) => heard.find((h) => h[0] === type)?.[1];
      const spike = (what: string) =>
        t.contacts.find((c) => c.what === what)?.t;
      expect(spike('bat')).toBe(when('hit'));
      expect(spike('pad')).toBe(when('pads'));
      bats += Number(spike('bat') !== undefined);
      pads += Number(spike('pad') !== undefined);
      const first = Math.min(spike('bat') ?? 9, spike('pad') ?? 9);
      // Up to there the ball flies as forecast, and the dashes go to the stumps.
      const n = Math.min(t.ahead.length, Math.round(first / STEP) - 1);
      for (let i = 0; i < n; i += 9) expect(t.real[i]).toEqual(t.ahead[i]);
      const end = placeAt(t.ahead, p.plan.stumps, [0, 0, 0]);
      expect(end[0]).toBeCloseTo(ground.half, 3);
      expect(end[1]).toBeCloseTo(p.plan.atStumps.height, 3);
      expect(end[2]).toBeCloseTo(p.plan.atStumps.line, 3);
    }
    expect(bats).toBeGreaterThan(40);
    expect(pads).toBeGreaterThan(3);
  });
  test('leaves the old ball alone', () => {
    const { p } = balls()[1]!;
    const before = JSON.stringify([p.t, p.inputs, p.done]);
    traceOf(p);
    expect(JSON.stringify([p.t, p.inputs, p.done])).toBe(before);
  });
});
