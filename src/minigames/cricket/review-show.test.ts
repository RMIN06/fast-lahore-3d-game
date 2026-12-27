import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { CRICKET, cricketCourt } from '../sports/courts';
import type { Venue } from '../venue';
import { placeField } from './ai';
import type { Spot } from './ai';
import { batPlane, delivery } from './bowling';
import { groundOf } from './ground';
import { FIELDING, Play } from './play';
import { judge, traceOf } from './review';
import type { Appeal } from './review';
import {
  ReviewAsk,
  ReviewShow,
  sound,
  verdictOf,
  wordsOf,
} from './review-show';
import type { Part } from './review-show';

const ground = groundOf(cricketCourt({ y: 0 } as Venue));
const field = placeField(
  ground,
  CRICKET.fields.normal as unknown as readonly Spot[],
);
/** One ball to its end, and the appeal it brings. */
function ball(back: number, z: number, late?: number) {
  const p = new Play({
    ground,
    field,
    legs: [6.4, 6.4],
    skill: FIELDING.normal,
    delivery: delivery(ground, 'fast', batPlane(ground) - back, z),
  });
  if (late !== undefined) p.swing(p.moment + late, 0.7, 'ground');
  while (p.phase !== 'dead' && p.t < 25) p.step();
  const touch = (what: string) =>
    traceOf(p).contacts.find((c) => c.what === what);
  const pad = touch('pad'),
    bat = touch('bat');
  const a: Appeal = { kind: pad ? 'lbw' : 'behind', touched: !!bat, pad, bat };
  return { p, a };
}
const leg = () => ball(2.5, 0.02);
/** The latest click that still touches the ball. */
const thin = () => {
  for (let late = 0.17; late > 0.05; late -= 0.004) {
    const b = ball(4, -0.3, late);
    if (b.a.touched) return b;
  }
  throw new Error('no edge');
};

/** Runs it like a game does, and notes what came when. */
function run(show: ReviewShow, dt = 1 / 60) {
  const parts: Part[] = [],
    times: number[] = [];
  let seconds = 0;
  do {
    if (parts[parts.length - 1] !== show.part) parts.push(show.part);
    times.push(show.time);
    seconds += dt;
  } while (show.update(dt) && seconds < 60);
  return { parts, times, seconds };
}

describe('the sound line', () => {
  test('has its spike where bat and ball met, and is flat elsewhere', () => {
    const { p } = thin();
    let hit: number | undefined;
    const again = new Play(p.setup);
    again.on = (e) => {
      if (e.type === 'hit') hit = again.t;
    };
    for (const i of p.inputs)
      if (i.do === 'swing') again.swing(i.at, i.aim, i.how);
    while (again.phase === 'flight') again.step();
    const { contacts } = traceOf(p);
    expect(hit).toBeDefined();
    let best = 0,
      when = 0;
    for (let t = p.plan.bat - 0.05; t < p.plan.bat + 0.15; t += 0.0005) {
      const y = sound(contacts, t);
      if (y > best) [best, when] = [y, t];
      if (contacts.every((c) => Math.abs(c.t - t) > 0.06)) expect(y).toBe(0);
    }
    expect(Math.abs(when - hit!)).toBeLessThan(0.0006);
    expect(best).toBeCloseTo(1, 1);
  });
  test('stays flat at the bat when nothing was touched', () => {
    const { p, a } = ball(4, -0.3);
    expect(a.touched).toBe(false);
    const { contacts } = traceOf(p);
    for (let t = p.plan.bat - 0.03; t < p.plan.bat + 0.03; t += 0.001)
      expect(sound(contacts, t)).toBe(0);
  });
});

describe('the show', () => {
  test('leg before: sound, way of the ball, last word, in 7 to 10 seconds', () => {
    const { p, a } = leg();
    expect(a.kind).toBe('lbw');
    const show = new ReviewShow();
    show.start(p, judge(a, p.plan, false), 1);
    const { parts, times, seconds } = run(show);
    expect(parts).toEqual(['edge', 'path', 'verdict']);
    expect(seconds).toBeGreaterThan(7);
    expect(seconds).toBeLessThan(10);
    // The ball never runs backwards, and the pad is in the picture.
    for (let i = 1; i < times.length; i += 1)
      expect(times[i]!).toBeGreaterThanOrEqual(times[i - 1]!);
    expect(times[0]!).toBeLessThan(a.pad!.t);
    expect(times[times.length - 1]!).toBeGreaterThan(a.pad!.t);
    expect(show.open).toBe(false);
  });
  test('a catch behind needs no way of the ball', () => {
    const { p, a } = thin();
    expect(a).toMatchObject({ kind: 'behind', touched: true });
    const show = new ReviewShow();
    show.start(p, judge(a, p.plan, false));
    const { parts, seconds } = run(show);
    expect(parts).toEqual(['edge', 'verdict']);
    expect(seconds).toBeGreaterThan(5);
    expect(seconds).toBeLessThan(9);
  });
  test('takes as long at 20 pictures a second as at 144', () => {
    const { p, a } = leg();
    const long = (dt: number) => {
      const show = new ReviewShow();
      show.start(p, judge(a, p.plan, true));
      return run(show, dt).seconds;
    };
    expect(Math.abs(long(1 / 20) - long(1 / 144))).toBeLessThan(0.12);
  });
  test('a click goes to the last word, the next one to the end', () => {
    const { p, a } = leg();
    const show = new ReviewShow();
    show.start(p, judge(a, p.plan, true));
    show.update(0.1);
    show.skip();
    expect(show.part).toBe('verdict');
    expect(show.update(0.1)).toBe(true);
    show.skip();
    expect(show.update(0.01)).toBe(false);
    expect(show.update(0.01)).toBe(false);
    show.skip();
    show.dispose();
  });
  test('can be used for the next ball again', () => {
    const show = new ReviewShow();
    for (const { p, a } of [leg(), thin()]) {
      show.start(p, judge(a, p.plan, true));
      expect(show.part).toBe('edge');
      run(show);
    }
  });
  test('the question is open for five seconds', () => {
    const ask = new ReviewAsk();
    ask.open(true, 1);
    let s = 0;
    while (ask.update(1 / 60)) s += 1 / 60;
    expect(s).toBeCloseTo(5, 1);
    ask.dispose();
  });
});

describe('the words', () => {
  test('say what was judged', () => {
    const { p, a } = leg();
    const r = judge(a, p.plan, false);
    expect(wordsOf(r, p).map((w) => w[0])).toEqual([
      'Pitching',
      'Impact',
      'Wickets',
    ]);
    expect(
      verdictOf(
        { ...r, out: true, changed: true, kept: true, reason: 'hitting' },
        1,
      ),
    ).toEqual({
      word: 'OUT',
      look: 'is-out',
      sub: 'Hitting the wickets',
      review: 'Review kept, 1 left',
    });
    expect(
      verdictOf({
        ...r,
        onField: true,
        out: true,
        changed: false,
        kept: true,
        reason: "umpire's call",
      }),
    ).toMatchObject({
      word: "UMPIRE'S CALL",
      sub: 'OUT stays',
      review: 'Review kept',
    });
    expect(
      verdictOf(
        { ...r, out: false, changed: false, kept: false, reason: 'no edge' },
        0,
      ),
    ).toMatchObject({ word: 'NOT OUT', review: 'Review lost, 0 left' });
  });
});

test('honest: no luck and no corrected place in what is shown', () => {
  for (const file of ['review.ts', 'review-show.ts']) {
    const code = readFileSync(new URL(file, import.meta.url), 'utf8');
    expect(code).not.toMatch(/random|Date\.|performance\.|luck\b.*=|rng\(/);
  }
});
