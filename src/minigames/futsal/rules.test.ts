import { describe, expect, test } from 'vitest';
import { rng } from '../../systems/npc';
import { crossed, ruling } from './lines';
import type { Lines, Out } from './lines';
import {
  attacks,
  clockText,
  goal,
  late,
  newMatch,
  resume,
  stop,
  tick,
} from './rules';

const L: Lines = { end: 15.9, side: 8.1, r: 0.101, post: 1.5, bar: 2.05 };
const out: Out = { over: 'side', s: 1, a: 0, b: 0, h: 0 };

describe('time', () => {
  test('two halves with a change of ends', () => {
    const m = newMatch(120);
    expect(attacks(m, 0)).toBe(1);
    expect(tick(m, 119)).toBeUndefined();
    expect(tick(m, 1)).toBe('halftime');
    expect([attacks(m, 0), attacks(m, 1)]).toEqual([-1, 1]);
    expect(tick(m, 3.1)).toBe('kickoff');
    expect(m.kickoff).toBe(1);
    expect(m.clock).toBe(120);
    goal(m, 1);
    expect(tick(m, 2.1)).toBe('kickoff');
    expect(tick(m, 121)).toBe('over');
    expect(tick(m, 1)).toBeUndefined();
  });
  test('a shot on its way at the end still counts', () => {
    const m = newMatch(10);
    expect(tick(m, 10, true)).toBeUndefined();
    expect(goal(m, 0)).toBe(true);
    // After the cheers the half is over, there is no kick-off.
    expect(tick(m, 2.1)).toBe('halftime');
    tick(m, 3.1);
    expect(tick(m, 10, true)).toBeUndefined();
    expect(tick(m, 0.1, false)).toBe('over');
    expect(m.score).toEqual([1, 0]);
  });
  test('level: golden goal, and the first goal ends it', () => {
    const m = newMatch(10, 120);
    tick(m, 10);
    tick(m, 3.1);
    expect(tick(m, 10)).toBe('extra');
    expect(m).toMatchObject({ half: 3, clock: 120 });
    tick(m, 3.1);
    goal(m, 1);
    expect(tick(m, 2.1)).toBe('over');
    expect(m.score).toEqual([0, 1]);
  });
  test('no goal in the golden goal: over and level', () => {
    const m = newMatch(10, 60);
    tick(m, 10);
    tick(m, 3.1);
    tick(m, 10);
    tick(m, 3.1);
    expect(tick(m, 60)).toBe('over');
  });
  test('the clock is shown as people read it', () => {
    expect([
      clockText(120),
      clockText(59.2),
      clockText(0.4),
      clockText(0),
    ]).toEqual(['2:00', '1:00', '0:01', '0:00']);
  });
});

describe('four seconds', () => {
  test('they start when the ball lies ready', () => {
    const m = newMatch(120);
    const r = stop(m, 'kickin', 0, 3, 8.1);
    expect(tick(m, 9)).toBeUndefined();
    r.ready = true;
    expect(tick(m, 3.9)).toBeUndefined();
    expect(tick(m, 0.2)).toBe('late');
    expect(late(r, 15.9)).toEqual({ kind: 'kickin', team: 1, a: 3, b: 8.1 });
    resume(m);
    expect(m.phase).toBe('play');
  });
  test('a late corner is a clearance, a late clearance a free kick', () => {
    const m = newMatch(120);
    expect(late(stop(m, 'corner', 0, 15.9, 8.1), 15.9)).toMatchObject({
      kind: 'clearance',
      team: 1,
      a: 15.9,
    });
    expect(late(stop(m, 'clearance', 1, -15.9, 0), 15.9)).toMatchObject({
      kind: 'free',
      team: 0,
      a: -9.4,
    });
  });
});

describe('lines', () => {
  test('the whole ball has to be over', () => {
    expect(crossed(L, 0, 8, 0.1, 0, 8.2, 0.1, out)).toBeUndefined();
    expect(crossed(L, 0, 8, 0.1, 0, 8.21, 0.1, out)?.over).toBe('side');
    expect(crossed(L, 15.9, 0, 0.1, 16, 0, 0.1, out)).toBeUndefined();
    expect(crossed(L, 15.9, 0, 0.1, 16.02, 0, 0.1, out)?.over).toBe('goal');
  });

  // Every line at many places, slow and fast, low and high, in small steps
  // and at 20 pictures per second.
  const random = rng(5);
  for (const [name, dt] of [
    ['steps of the ball', 1 / 240],
    ['20 pictures per second', 1 / 20],
  ] as const)
    test(`right decision at 40 places and more: ${name}`, () => {
      let tried = 0;
      for (let i = 0; i < 48; i += 1)
        for (const speed of [1.5, 6, 17])
          for (const h of [0.1, 1.2, 3]) {
            const last = (i % 2) as 0 | 1;
            const ends = i % 3 ? 1 : -1;
            // Where it goes over, and from which direction.
            const kind = (['side', 'end', 'goal'] as const)[i % 3]!;
            const s = i % 4 < 2 ? 1 : -1;
            const drift = (random() - 0.5) * 1.2;
            let a: number, b: number, va: number, vb: number;
            if (kind === 'side') {
              a = (random() * 2 - 1) * 14;
              b = s * (L.side + L.r);
              va = drift;
              vb = s;
            } else {
              a = s * (L.end + L.r);
              b =
                kind === 'goal'
                  ? (random() * 2 - 1) * 1.45
                  : (random() < 0.5 ? -1 : 1) * (1.6 + random() * 6);
              va = s;
              vb = drift;
            }
            const l = Math.hypot(va, vb);
            va *= speed / l;
            vb *= speed / l;
            // It starts one metre before the line.
            const T = 1 / speed;
            let x = a - va * T,
              y = b - vb * T,
              found: Out | undefined;
            for (let n = 0; n < 2000 && !found; n += 1) {
              found = crossed(L, x, y, h, x + va * dt, y + vb * dt, h, out);
              x += va * dt;
              y += vb * dt;
            }
            const want = kind === 'goal' && h > L.bar ? 'end' : kind;
            expect(found?.over).toBe(want);
            expect(found!.a).toBeCloseTo(a, 5);
            expect(found!.b).toBeCloseTo(b, 5);
            const said = ruling(L, found!, last, ends);
            const defends = s === ends ? 1 : 0;
            if (want === 'side')
              expect(said).toMatchObject({ kind: 'kickin', team: 1 - last });
            else if (want === 'goal') expect(said.goal).toBe(1 - defends);
            else
              expect(said).toMatchObject({
                kind: last === defends ? 'corner' : 'clearance',
                team: last === defends ? 1 - defends : defends,
              });
            tried += 1;
          }
      expect(tried).toBeGreaterThan(400);
    });

  test('a corner is taken on the side where the ball went out', () => {
    const o: Out = { over: 'end', s: -1, a: -16, b: 4, h: 0.1 };
    expect(ruling(L, o, 0, 1)).toEqual({
      kind: 'corner',
      team: 1,
      a: -15.9,
      b: 8.1,
    });
  });
  test('over both lines in one step: the first one counts', () => {
    expect(crossed(L, 15.5, 7, 0.1, 17.5, 8.3, 0.1, out)?.over).toBe('end');
    expect(crossed(L, 15, 8.1, 0.1, 16.1, 9.1, 0.1, out)?.over).toBe('side');
  });
  test('no goal straight from a kick-in', () => {
    const o: Out = { over: 'goal', s: 1, a: 16, b: 0, h: 0.1 };
    expect(ruling(L, o, 0, 1, 'kickin')).toMatchObject({
      kind: 'clearance',
      team: 1,
    });
    expect(ruling(L, o, 1, 1, 'kickin')).toMatchObject({
      kind: 'corner',
      team: 0,
    });
    expect(ruling(L, o, 0, 1, 'corner').goal).toBe(0);
  });
});
