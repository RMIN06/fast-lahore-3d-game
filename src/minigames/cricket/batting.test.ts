import { describe, expect, test } from 'vitest';
import { rng } from '../../systems/npc';
import { CRICKET, cricketCourt } from '../sports/courts';
import { STEP_OUT_AHEAD } from '../sports/motion-cricket-more';
import type { Venue } from '../venue';
import { chooseBall, markFor, placeField } from './ai';
import type { Spot } from './ai';
import {
  adviceFor,
  DEG,
  EDGE,
  GOOD,
  LEAD,
  PERFECT,
  planFor,
  SIDES,
  wayFor,
  windows,
  yourStroke,
} from './batting';
import type { How, Manner, ShotName } from './batting';
import {
  batPlane,
  delivery,
  forecast,
  isWide,
  KINDS,
  letGo,
  release,
} from './bowling';
import type { Delivery } from './bowling';
import { shotSlot } from './commentary';
import { groundOf } from './ground';
import { BOWLERS } from './people';
import type { BallKind } from './people';
import { FIELDING, Play, STEPS_OUT } from './play';
import { again } from './review';

const ground = groundOf(cricketCourt({ y: 0 } as Venue));
const field = placeField(
  ground,
  CRICKET.fields.normal as unknown as readonly Spot[],
);
const FREE = { needed: undefined, balls: 30, wicketsLeft: 5 };
const aid = { window: 1.5, luck: 0.5 };
const bat = batPlane(ground),
  way = bat - release(ground)[0];
/** A ball landing `before` (share of the way) in front of the bat, at `line` there. */
const ball = (kind: BallKind, before: number, line: number) => {
  const x = bat - before * way;
  return delivery(ground, kind, x, markFor(ground, kind, x, line));
};
const play = (d: Delivery) =>
  new Play({
    ground,
    field,
    legs: [6.4, 6.4],
    skill: FIELDING.normal,
    delivery: d,
    aid,
  });
const finish = (p: Play) => {
  while (p.phase !== 'dead' && p.t < 25) p.step();
  return p;
};

describe('the kinds of balls', () => {
  const flight = (kind: BallKind) => {
    const f = forecast(ground, delivery(ground, kind, 4.2, -0.1));
    const d = delivery(ground, kind, 4.2, -0.1);
    const bare = forecast(ground, { ...d, swing: 0, turn: 0 });
    return { ...f, bends: f.atStumps.line - bare.atStumps.line };
  };
  test('are clearly different: pace, height, and the way they bend', () => {
    const f = Object.fromEntries(
      KINDS.map((k) => [k.id, flight(k.id)]),
    ) as Record<BallKind, ReturnType<typeof flight>>;
    // Spin takes at least half as long again as pace, a slower ball too.
    for (const id of ['offspin', 'legspin', 'googly', 'slower'] as const)
      expect(f[id].bat / f.fast.bat, id).toBeGreaterThan(1.45);
    expect(f.swing.bat / f.fast.bat).toBeGreaterThan(1.12);
    // At least a hand's breadth to one side, each to its own.
    expect(f.swing.bends).toBeLessThan(-0.2);
    expect(f.legspin.bends).toBeLessThan(-0.35);
    expect(f.offspin.bends).toBeGreaterThan(0.3);
    expect(f.googly.bends).toBeGreaterThan(0.3);
    expect(Math.abs(f.fast.bends)).toBeLessThan(0.02);
    // The same mark: a bouncer far above a fast one, that above a slower one.
    expect(f.bouncer.height).toBeGreaterThan(f.fast.height + 0.15);
    const up = (id: BallKind) => f[id].atStumps.height;
    expect(up('bouncer')).toBeGreaterThan(up('fast') + 0.25);
    expect(up('fast')).toBeGreaterThan(up('offspin') + 0.1);
    expect(up('fast')).toBeGreaterThan(up('slower') + 0.12);
    // Both look like something else until they land.
    expect(f.googly.bat).toBeCloseTo(f.legspin.bat, 1);
  });
  test('the length decides the height at the stumps: full low, good at the top, short over', () => {
    const up = (id: BallKind, back: number) =>
      forecast(ground, delivery(ground, id, bat - back, 0)).atStumps.height;
    for (const back of [1, 1.5, 2, 2.5]) {
      expect(up('fast', back), `${back}`).toBeGreaterThan(0.29);
      expect(up('fast', back), `${back}`).toBeLessThan(0.51);
    }
    for (const back of [4, 5, 6, 6.8]) {
      expect(up('fast', back), `${back}`).toBeGreaterThan(0.6);
      expect(up('fast', back), `${back}`).toBeLessThan(0.76);
    }
    expect(up('fast', 8)).toBeGreaterThan(0.85);
    for (const { id } of KINDS)
      // The shorter, the higher.
      for (let back = 0.5; back < 8.5; back += 0.5)
        expect(up(id, back + 0.5), `${id} ${back}`).toBeGreaterThan(
          up(id, back) - 0.01,
        );
  });
  test('let go in the green on any mark: never a wide, and still on the mark', () => {
    const r = rng(6);
    let kept = 0;
    for (let i = 0; i < 1500; i += 1) {
      const { id } = KINDS[i % KINDS.length]!;
      const x = bat - way * (-0.01 + 0.57 * r());
      const z = -1.05 + 1.85 * r();
      const l = letGo((r() * 2 - 1) * 0.0549);
      const d = delivery(ground, id, x + l.fuller, z + l.wide, l);
      const f = forecast(ground, d);
      expect(isWide(f), `${id} ${x} ${z} ${f.line}`).toBe(false);
      const plain = delivery(ground, id, x + l.fuller, z + l.wide);
      if (isWide(forecast(ground, plain))) kept += 1;
      else expect(d).toEqual(plain);
      if (f.land && x < bat - 0.4 && z > -0.6 && z < 0.45)
        expect(Math.hypot(f.land.x - x, f.land.z - z)).toBeLessThan(0.25);
      const p = play(d);
      expect(finish(p).done!.extra).toBeUndefined();
    }
    expect(kept).toBeGreaterThan(20);
  });
  test('let go at the wrong moment it can still be wide', () => {
    let wide = 0;
    for (let z = -1; z < 0.8; z += 0.1) {
      const l = letGo(-0.25);
      const d = delivery(ground, 'swing', 3 + l.fuller, z + l.wide, l);
      wide += Number(isWide(forecast(ground, d)));
    }
    expect(wide).toBeGreaterThan(0);
  });
});

describe('words, stroke and call', () => {
  const VERB: Partial<Record<ShotName, string>> = {
    'straight drive': 'drive',
    'cover drive': 'drive',
    'back-foot punch': 'punch',
    cut: 'cut',
    pull: 'pull',
    hook: 'hook',
    flick: 'flick',
  };
  test('what the words advise is what the bat plays and the call names', () => {
    const r = rng(12);
    const seen = new Set<ShotName>();
    for (let i = 0; i < 2000; i += 1) {
      const { plan } = play(
        chooseBall(ground, BOWLERS[i % 4]!, 'normal', FREE, [], r),
      );
      const [from, to] = SIDES[wayFor(plan)];
      const aim = (from + (to - from) * r()) * DEG;
      const s = yourStroke((r() - 0.5) * 0.2, aim, 'ground', plan, aid);
      expect(s.fit).toBe('right');
      expect(s.shot).toBe(planFor(plan).shot);
      const words = adviceFor(plan);
      expect(words).toContain(`: ${VERB[s.shot]} it `);
      expect(words).toMatch(
        { off: /right$/, straight: /straight$/, leg: /left$/ }[wayFor(plan)],
      );
      const call = shotSlot(s.shot, 0);
      expect(call).toBe(
        { cut: 'cut', pull: 'pull', hook: 'pull', flick: 'glance' }[
          s.shot as string
        ] ?? 'drive',
      );
      seen.add(s.shot);
    }
    expect([...seen].sort()).toEqual(Object.keys(VERB).sort());
  });
});

describe('the new strokes', () => {
  type Row = [
    shot: ShotName,
    d: Delivery,
    aim: number,
    how: How,
    manner: Manner,
    foot: 'front' | 'back',
    side: (deg: number) => boolean,
  ];
  const leg = (deg: number) => deg < -8 && deg > -80;
  const straight = (deg: number) => Math.abs(deg) < 22;
  const rows: Row[] = [
    [
      'back-foot punch',
      ball('fast', 0.36, 0),
      0,
      'ground',
      {},
      'back',
      straight,
    ],
    ['flick', ball('fast', 0.12, 0.25), -30, 'ground', {}, 'front', leg],
    ['hook', ball('bouncer', 0.5, 0), -35, 'ground', {}, 'back', leg],
    [
      'slog sweep',
      ball('offspin', 0.12, 0.45),
      -35,
      'ground',
      { special: true },
      'front',
      leg,
    ],
    [
      'upper cut',
      ball('fast', 0.46, -0.45),
      25,
      'ground',
      { special: true },
      'back',
      (deg) => deg > 90 && deg < 130,
    ],
    [
      'lofted drive',
      ball('legspin', 0.28, 0),
      0,
      'ground',
      { special: true },
      'front',
      straight,
    ],
  ];
  test('each one comes for its ball, goes to its side, and is a promise when perfect', () => {
    for (const [shot, d, aim, how, manner, foot, side] of rows)
      for (const late of [0, 0.09]) {
        const p = play(d);
        p.swing(p.moment + late, aim * DEG, how, manner);
        finish(p);
        const s = p.stroke!;
        expect(s, shot).toMatchObject({ shot, foot, fit: 'right' });
        expect(side(s.angle / DEG), `${shot} ${s.angle / DEG}`).toBe(true);
        if (late) expect(s.grade).toBe('good');
        else
          expect(p.done!.runs, shot).toBe(
            manner.special || how === 'loft' ? 6 : 4,
          );
        // The replay shows the same one.
        const copy = finish(again(p));
        expect(copy.stroke).toEqual(s);
        expect(copy.done).toEqual(p.done);
      }
  });
  test('an upper cut that is not clean meets the near wall: one run or out', () => {
    const [, d, aim, how, manner] = rows[4]!;
    for (const late of [-0.12, -0.09, 0.09, 0.12]) {
      const p = play(d);
      p.swing(p.moment + late, aim * DEG, how, manner);
      finish(p);
      expect(p.done!.runs, `${late}`).toBeLessThan(2);
    }
  });
  test('without a special ball the special click is an ordinary one', () => {
    const p = play(ball('fast', 0.12, 0));
    p.swing(p.moment, 0, 'ground', { special: true });
    expect(finish(p).stroke!.shot).toBe('straight drive');
    expect(p.done!.runs).toBe(4);
  });
  test('down the pitch the ball is met where the body meets it', () => {
    expect(STEPS_OUT).toBe(STEP_OUT_AHEAD);
    const d = ball('legspin', 0.28, 0);
    const met = [true, false].map((special) => {
      const p = play(d);
      let x = 0,
        said = 0;
      p.on = (e) => {
        if (e.type === 'swing') said = e.x;
        if (e.type === 'hit') x = p.ball.x;
      };
      p.swing(p.moment, 0, 'loft', { special });
      finish(p);
      expect(Math.abs(x - said)).toBeLessThan(0.1);
      return x;
    });
    expect(met[1]! - met[0]!).toBeGreaterThan(STEPS_OUT - 0.1);
    expect(met[1]! - met[0]!).toBeLessThan(STEPS_OUT + 0.1);
  });
  test('the wrong foot leaves the green as it is and takes from the good part', () => {
    const full = play(ball('fast', 0.12, 0)).plan;
    const w = windows(aid);
    const grade = (error: number, foot?: 'front' | 'back') =>
      yourStroke(error, 0, 'ground', full, aid, { foot }).grade;
    for (const sign of [-1, 1]) {
      const at = (e: number) => sign * e;
      expect(grade(at(w.perfect - 0.001), 'back')).toBe('perfect');
      expect(grade(at(w.good - 0.001), 'front')).toBe('good');
      expect(grade(at(w.good - 0.001))).toBe('good');
      expect(grade(at(w.good - 0.001), 'back')).toBe('edge');
      expect(grade(at(w.edge + 0.001), 'front')).toBe('miss');
    }
  });
  test('the windows of the click are what they were', () => {
    expect([PERFECT, GOOD, EDGE, LEAD]).toEqual([0.045, 0.09, 0.145, 0.13]);
  });
});
