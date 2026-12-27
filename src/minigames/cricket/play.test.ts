import { describe, expect, test } from 'vitest';
import { rng } from '../../systems/npc';
import { CRICKET, cricketCourt } from '../sports/courts';
import type { Venue } from '../venue';
import {
  bell,
  callFor,
  chooseBall,
  chooseShot,
  markFor,
  nerveOf,
  placeField,
  wantsRun,
} from './ai';
import type { Spot } from './ai';
import { DEG, SIDES, sideFit, stroke, wayFor, wrap } from './batting';
import { HUGE, JUST } from './commentary';
import { batPlane, delivery, forecast, KINDS, letGo, release } from './bowling';
import { groundOf } from './ground';
import { BOWLERS, THEM } from './people';
import { FIELDING, Play } from './play';
import type { Setup } from './play';

const ground = groundOf(cricketCourt({ y: 0 } as Venue));
const spots = CRICKET.fields.normal as unknown as readonly Spot[];
const field = placeField(ground, spots);
const base: Omit<Setup, 'delivery'> = {
  ground,
  field,
  legs: [6.4, 6.4],
  skill: FIELDING.normal,
};
const FREE = { needed: undefined, balls: 30, wicketsLeft: 5 };
/** Way of the ball a moment after the bat, seen by the batter (rad). */
const wayOf = (p: Play) => Math.atan2(-p.ball.vz, -p.ball.vx);

describe('bowling', () => {
  test('a ball let go in the green lands on its mark', () => {
    const r = rng(3);
    for (let i = 0; i < 1000; i += 1) {
      const way = batPlane(ground) - release(ground)[0];
      const x = batPlane(ground) - way * (0.05 + 0.45 * r());
      const z = r() * 0.8 - 0.5;
      const l = letGo((r() - 0.5) * 0.1);
      expect(['perfect', 'good']).toContain(l.grade);
      const f = forecast(
        ground,
        delivery(
          ground,
          KINDS[i % KINDS.length]!.id,
          x + l.fuller,
          z + l.wide,
          l,
        ),
      );
      expect(Math.hypot(f.land!.x - x, f.land!.z - z)).toBeLessThan(0.25);
    }
  });
  test('early is full, late is short, much too late is a no-ball', () => {
    expect(letGo(-0.12).fuller).toBeGreaterThan(0.5);
    expect(letGo(0.1).fuller).toBeLessThan(-0.5);
    expect(letGo(0.2).noball).toBe(true);
    expect(letGo(0).grade).toBe('perfect');
  });
  test('the mark for the stumps hits the stumps', () => {
    for (const { id } of KINDS)
      for (const back of [2, 5, 7]) {
        const x = batPlane(ground) - back;
        const f = forecast(
          ground,
          delivery(ground, id, x, markFor(ground, id, x, 0)),
        );
        expect(Math.abs(f.atStumps.line)).toBeLessThan(0.05);
      }
  });
});

describe('batting', () => {
  test('a perfect click sends the ball where it was aimed, on every side', () => {
    const r = rng(7);
    const sectors = new Set<number>();
    for (let i = 0; i < 1000; i += 1) {
      const d = chooseBall(ground, BOWLERS[i % 4]!, 'normal', FREE, [], r);
      const p = new Play({ ...base, delivery: d });
      const aim = (r() * 2 - 1) * Math.PI;
      p.swing(p.plan.bat + (r() - 0.5) * 0.06, aim, 'ground');
      let way: number | undefined;
      p.on = (e) => {
        if (e.type === 'hit') way = wayOf(p);
      };
      p.until(p.plan.bat + 0.1);
      expect(p.stroke!.grade).toBe('perfect');
      expect(Math.abs(wrap(way! - aim))).toBeLessThan(8 * DEG);
      sectors.add(Math.floor(((wrap(way!) + Math.PI) / (2 * Math.PI)) * 8) % 8);
    }
    expect(sectors.size).toBe(8);
  });
  test('the right moment is when the ball is at the bat', () => {
    for (const { id } of KINDS) {
      const d = delivery(ground, id, 4, -0.1);
      const p = new Play({ ...base, delivery: d });
      p.until(p.plan.bat);
      expect(Math.abs(p.ball.x - batPlane(ground))).toBeLessThan(0.2);
    }
  });
  test('early goes to leg, late to the off side, far off misses', () => {
    const ball = { length: 'full', line: 0 } as const;
    expect(stroke(-0.08, 0, 'ground', ball).angle).toBeLessThan(-0.05);
    expect(stroke(0.08, 0, 'ground', ball).angle).toBeGreaterThan(0.05);
    expect(stroke(0.3, 0, 'ground', ball).grade).toBe('miss');
  });
  test('the same clicks give the same ball, however it is stepped', () => {
    const one = (dt: number) => {
      const p = new Play({ ...base, delivery: delivery(ground, 'fast', 5, 0) });
      const at = p.plan.bat + 0.02;
      let sent = false;
      for (let t = 0; p.phase !== 'dead' && t < 20; t += dt) {
        if (!sent && t + dt >= at) {
          sent = true;
          p.swing(at, 0.5, 'ground');
          p.call(at + 0.3, 'run');
        }
        p.until(t + dt);
      }
      return [p.done!.runs, p.done!.out, p.stroke!.angle, p.legs];
    };
    expect(one(1 / 20)).toEqual(one(1 / 60));
    expect(one(1 / 30)).toEqual(one(1 / 144));
  });
});

describe('your own shots', () => {
  /** One ball from a bowler to you, clicked `late` seconds after the green. */
  const yours = (
    r: () => number,
    i: number,
    how: 'ground' | 'loft',
    aimOf: (from: number, to: number) => number,
    late = 0,
  ) => {
    const names = ['attack', 'normal', 'defend'] as const;
    const d = chooseBall(ground, BOWLERS[i % 4]!, 'normal', FREE, [], r);
    const p = new Play({
      ...base,
      field: placeField(
        ground,
        CRICKET.fields[names[i % 3]!] as unknown as readonly Spot[],
      ),
      delivery: { ...d, noball: false },
      aid: { window: 1.5, luck: r() },
      skill: FIELDING.hard,
    });
    const [from, to] = SIDES[wayFor(p.plan)];
    p.swing(p.moment + late, aimOf(from, to) * DEG, how);
    let asked = -1;
    while (p.phase !== 'dead' && p.t < 25) {
      p.step();
      if (p.steps % 24 || asked === p.legs || p.running) continue;
      if (callFor(p.spare()) !== 'YES') continue;
      asked = p.legs;
      p.call(p.t + 0.25, 'run');
    }
    expect(p.phase).toBe('dead');
    return p;
  };
  test('the right side and the green: always a six, or a four along the ground', () => {
    for (const [how, runs] of [
      ['loft', 6],
      ['ground', 4],
    ] as const) {
      const r = rng(17);
      for (let i = 0; i < 400; i += 1) {
        const late = (r() - 0.5) * 0.1;
        const p = yours(r, i, how, (a, b) => a + (b - a) * r(), late);
        expect(p.done, `${how} ${i} ${p.stroke?.angle}`).toMatchObject({
          runs,
          boundary: runs,
        });
      }
    }
  });
  test('the nearer the middle of the green, the further over the rope', () => {
    const over = (late: number) => {
      const p = yours(rng(5), 1, 'loft', (a, b) => (a + b) / 2, late);
      return p.done!.over!;
    };
    expect(over(0)).toBeGreaterThan(HUGE);
    expect(over(0.035)).toBeLessThan(HUGE);
    expect(over(0.035)).toBeGreaterThan(JUST);
    expect(over(0.062)).toBeLessThan(JUST);
  });
  test('the wrong side leaves it to luck: out, one, a miss, sometimes four', () => {
    const r = rng(23);
    const seen: Record<string, number> = {};
    for (let i = 0; i < 300; i += 1) {
      const p = yours(r, i, i % 2 ? 'loft' : 'ground', (a, b) =>
        (a + b) / 2 > 0 ? -60 : 75,
      );
      expect(sideFit((p.inputs[0] as { aim: number }).aim, p.plan)).toBe(
        'wrong',
      );
      const { word } = p.done!;
      seen[word] = (seen[word] ?? 0) + 1;
    }
    expect(seen['One run'], JSON.stringify(seen)).toBeGreaterThan(20);
    expect(seen['CAUGHT!']).toBeGreaterThan(20);
    expect(seen['LUCKY FOUR!']).toBeGreaterThan(20);
    expect(seen['SIX!']).toBeUndefined();
  });
});

describe('what a perfect shot along the ground is worth', () => {
  /** Runs and boundaries of 40 balls towards one direction, run as called. */
  const worth = (deg: number) => {
    const r = rng(5);
    let runs = 0,
      fours = 0,
      none = 0;
    for (let i = 0; i < 40; i += 1) {
      const d = chooseBall(ground, BOWLERS[i % 4]!, 'normal', FREE, [], r);
      const p = new Play({ ...base, delivery: { ...d, noball: false } });
      p.swing(p.plan.bat, (deg + (r() - 0.5) * 4) * DEG, 'ground');
      let asked = -1;
      while (p.phase !== 'dead') {
        p.step();
        if (p.steps % 24 || asked === p.legs || p.running) continue;
        if (callFor(p.spare()) !== 'YES') continue;
        asked = p.legs;
        // A person needs a moment to answer the call.
        p.call(p.t + 0.25, 'run');
      }
      runs += p.done!.runs;
      fours += Number(p.done!.boundary === 4);
      none += Number(!p.done!.runs);
    }
    return { runs: runs / 40, fours, none };
  };
  test('straight gives a run, a gap twos and fours, a fielder nothing', () => {
    const straight = worth(0);
    expect(straight.runs).toBeGreaterThan(0.8);
    expect(straight.none).toBeLessThan(10);
    for (const gap of [-38, -10, 36]) {
      const w = worth(gap);
      expect(w.runs).toBeGreaterThan(1.7);
      expect(w.fours).toBeGreaterThan(6);
    }
    for (const [deg, far] of spots)
      if (far > 20 && far < 30) expect(worth(deg).runs).toBeLessThan(0.3);
  });
});

test('a thousand balls bowled at the computer: runs, and every way to get out', () => {
  const r = rng(11);
  const seen: Record<string, number> = {};
  let runs = 0,
    balls = 0;
  for (let i = 0; i < 1000; i += 1) {
    const who = THEM[i % 5]!;
    const way = batPlane(ground) - release(ground)[0];
    const x = batPlane(ground) - way * (0.03 + 0.45 * r());
    const kind = KINDS[Math.floor(r() * KINDS.length)]!.id;
    const l = letGo(bell(r, 0.045));
    const z = markFor(ground, kind, x, -0.05) + l.wide;
    const d = delivery(ground, kind, x + l.fuller, z, l);
    const p = new Play({ ...base, delivery: d, legs: [who.legs, 6.2] });
    const s = chooseShot(
      who,
      'normal',
      ground,
      p.plan,
      d,
      p.men,
      { needed: 30, balls: 24, wicketsLeft: 4 },
      [],
      r,
    );
    if (s) p.swing(s.at, s.aim, s.how);
    const nerve = nerveOf(who.risk, r);
    while (p.phase !== 'dead' && p.t < 25) {
      if (p.steps % 24 === 0 && wantsRun(p, nerve)) p.call(p.t, 'run');
      p.step();
    }
    expect(p.phase).toBe('dead');
    runs += p.done!.runs;
    balls += 1;
    if (p.done!.out) seen[p.done!.out] = (seen[p.done!.out] ?? 0) + 1;
  }
  expect(Object.keys(seen).sort()).toEqual([
    'bowled',
    'caught',
    'lbw',
    'runout',
  ]);
  const over = (runs / balls) * 6;
  expect(over).toBeGreaterThan(5);
  expect(over).toBeLessThan(12);
});

test('who runs on YES is not told to go back; who runs on NO is', () => {
  const r = rng(11);
  const told = (call: 'YES' | 'NO') => {
    let ran = 0,
      back = 0;
    for (let i = 0; i < 80; i += 1) {
      const d = chooseBall(ground, BOWLERS[i % 4]!, 'normal', FREE, [], r);
      const p = new Play({ ...base, delivery: { ...d, noball: false } });
      p.swing(p.plan.bat, (r() - 0.5) * 2, 'ground');
      let late = false;
      while (p.phase !== 'dead' && !p.legs) {
        p.step();
        late ||= p.late;
        if (p.phase !== 'live' || p.running || p.steps % 24) continue;
        if (callFor(p.spare()) === call) p.call(p.t, 'run');
      }
      if (!p.inputs.some((x) => x.do === 'run')) continue;
      ran += 1;
      back += Number(late);
    }
    return { ran, share: back / ran };
  };
  const yes = told('YES'),
    no = told('NO');
  expect(yes.ran).toBeGreaterThan(20);
  expect(yes.share).toBeLessThan(0.05);
  expect(no.ran).toBeGreaterThan(10);
  expect(no.share).toBeGreaterThan(0.5);
});
