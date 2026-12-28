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
import {
  DEG,
  EDGE,
  GOOD,
  SIDES,
  sideFit,
  stroke,
  wayFor,
  windows,
  wrap,
} from './batting';
import { HUGE, JUST } from './commentary';
import { batPlane, delivery, forecast, KINDS, letGo, release } from './bowling';
import { groundOf } from './ground';
import { BOWLERS, THEM } from './people';
import { FIELDING, Play } from './play';
import type { Input, Setup } from './play';
import { again, judge } from './review';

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

describe('the keeper', () => {
  /** A ball to the computer's batter, hit `late` seconds after his moment. */
  const edged = (r: () => number, i: number, skill: Setup['skill']) => {
    const d = chooseBall(ground, BOWLERS[i % 4]!, 'normal', FREE, [], r);
    const aid = { window: 1, luck: r() };
    const p = new Play({
      ...base,
      skill,
      aid,
      delivery: { ...d, noball: false },
    });
    // As people miss: just too late more often than far too late.
    let late = 0;
    while (late < GOOD + 0.001 || late > EDGE - 0.001) late = bell(r, 0.07);
    p.swing(p.moment + late, 0, 'ground');
    return p;
  };
  const out = (p: Play) => {
    while (p.phase !== 'dead' && p.t < 25) p.step();
    return p.done!;
  };
  test('holds more than half of the thin edges, more on a harder level', () => {
    const held = (['easy', 'normal', 'hard'] as const).map((level) => {
      const r = rng(31);
      let n = 0;
      for (let i = 0; i < 500; i += 1) {
        const p = edged(r, i, FIELDING[level]);
        const d = out(p);
        expect(p.stroke).toMatchObject({ grade: 'edge', thin: true });
        if (d.by !== 'keeper') continue;
        n += 1;
        expect(d.out).toBe('caught');
        expect(p.holder).toBe(p.keeper);
      }
      return n / 500;
    });
    const [easy, normal, hard] = held as [number, number, number];
    expect(normal, held.join(' ')).toBeGreaterThan(0.55);
    expect(normal, held.join(' ')).toBeLessThan(0.7);
    expect(easy).toBeLessThan(normal - 0.05);
    expect(hard).toBeGreaterThan(normal + 0.05);
  });
  test('a lucky four gets past him, always', () => {
    const r = rng(8);
    for (let i = 0; i < 100; i += 1) {
      const d = chooseBall(ground, BOWLERS[i % 4]!, 'normal', FREE, [], r);
      const p = new Play({
        ...base,
        skill: FIELDING.hard,
        delivery: { ...d, noball: false },
        aid: { window: 1.5, luck: 0.95 },
      });
      const [from, to] = SIDES[wayFor(p.plan)];
      p.swing(p.moment, (from + to > 0 ? -70 : 75) * DEG, 'ground');
      expect(out(p)).toMatchObject({ runs: 4, boundary: 4 });
    }
  });
  test('a late edge finds the keeper on every level', () => {
    const x = batPlane(ground) - 4.5;
    for (const window of [2, 1.5, 0.9]) {
      const p = new Play({
        ...base,
        delivery: delivery(ground, 'fast', x, markFor(ground, 'fast', x, 0)),
        aid: { window, luck: 0.5 },
      });
      const { good, edge } = windows(p.setup.aid!);
      const last = Math.min(edge, p.plan.stumps - p.moment);
      p.swing(p.moment + good + (last - good) * 0.8, 0, 'ground');
      while (p.phase !== 'dead') p.step();
      expect(p.done, `window ${window}`).toMatchObject({
        out: 'caught',
        by: 'keeper',
      });
    }
  });
  test('a swing behind the ball is called too late, no swing is left alone', () => {
    const x = batPlane(ground) - 4.5;
    const word = (swing: boolean) => {
      const p = new Play({
        ...base,
        delivery: delivery(ground, 'fast', x, markFor(ground, 'fast', x, -0.3)),
        aid: { window: 2, luck: 0.5 },
      });
      if (swing) p.swing(p.plan.stumps + 0.03, 0, 'ground');
      while (p.phase !== 'dead') p.step();
      return p.done!.word;
    };
    expect(word(true)).toBe('Too late!');
    expect(word(false)).toBe('Left alone');
  });
  test('stands back for pace, up for spin, and is behind the ball in time', () => {
    const r = rng(9);
    for (let i = 0; i < 160; i += 1) {
      const { id, turn } = KINDS[i % KINDS.length]!;
      const x = batPlane(ground) - 1 - 7 * r();
      const z = markFor(ground, id, x, r() * 1.4 - 0.8);
      const p = new Play({ ...base, delivery: delivery(ground, id, x, z) });
      const k = p.men[p.keeper]!;
      const back = k.x - ground.half;
      if (id === 'offspin' || id === 'legspin' || id === 'googly')
        expect(back).toBeLessThan(2);
      else expect(back, `${id} ${turn}`).toBeGreaterThan(4);
      const others = p.men.filter((m) => m !== k).map((m) => [m.x, m.z]);
      p.until(p.plan.stumps);
      if (p.phase === 'dead') continue;
      const { line } = p.plan.atStumps;
      const there =
        line + ((line - p.plan.line) * back) / (ground.half - batPlane(ground));
      expect(Math.abs(k.z - there), `${id} ${line}`).toBeLessThan(0.3);
      expect(p.men.filter((m) => m !== k).map((m) => [m.x, m.z])).toEqual(
        others,
      );
    }
  });
  test('an appeal tells what the ball did, for every ball', () => {
    const r = rng(41);
    const seen = { lbw: 0, given: 0, edge: 0, near: 0 };
    for (let i = 0; i < 1500; i += 1) {
      const d = chooseBall(ground, BOWLERS[i % 4]!, 'normal', FREE, [], r);
      const p = new Play({
        ...base,
        delivery: { ...d, noball: false },
        aid: { window: 1, luck: r() },
      });
      if (r() < 0.8) p.swing(p.moment + bell(r, 0.12), 0, 'ground');
      const heard: string[] = [];
      let pad: unknown, bat: unknown;
      p.on = (e) => {
        heard.push(e.type);
        if (e.type === 'pads') pad = p.t;
        if (e.type === 'hit') bat = p.t;
      };
      const done = out(p);
      const a = done.appeal;
      expect(a?.kind === 'lbw').toBe(heard.includes('pads'));
      if (done.by === 'keeper' && p.stroke?.thin) expect(a).toBeDefined();
      if (!a) {
        expect(done.out).not.toBe('lbw');
        continue;
      }
      // Whoever is given out here is out for the third umpire too.
      expect(judge(a, p.plan, true).out).toBe(!!done.out);
      if (a.kind === 'lbw') {
        seen.lbw += 1;
        seen.given += Number(!!done.out);
        expect(a.touched).toBe(false);
        expect(a.pad!.t).toBe(pad);
        // On the way that was foreseen.
        const k = (a.pad!.t - p.plan.bat) / (p.plan.stumps - p.plan.bat);
        const { line, atStumps } = p.plan;
        const foreseen = line + (atStumps.line - line) * k;
        expect(Math.abs(a.pad!.at[2] - foreseen)).toBeLessThan(0.03);
      } else {
        expect(a.touched).toBe(heard.includes('hit'));
        expect(a.bat?.t).toBe(bat);
        seen[a.touched ? 'edge' : 'near'] += 1;
      }
      const copy = again(p);
      expect(out(copy)).toEqual(done);
    }
    for (const [what, n] of Object.entries(seen))
      expect(n, what).toBeGreaterThan(3);
    expect(seen.lbw).toBeGreaterThan(seen.given);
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

test('fielders dive for the ball and need longer to throw; runners slide when it is close', () => {
  const r = rng(29);
  const wait = { dive: [] as number[], stand: [] as number[] };
  let slid = 0,
    ran = 0;
  for (let i = 0; i < 500; i += 1) {
    const d = chooseBall(ground, BOWLERS[i % 4]!, 'normal', FREE, [], r);
    const p = new Play({ ...base, delivery: { ...d, noball: false } });
    p.swing(p.plan.bat + 0.05, (r() * 2 - 1) * 1.1, 'ground');
    let at = -1,
      down = false;
    p.on = (e) => {
      if (e.type === 'pick' && !e.air) {
        at = p.t;
        down = !!e.dive;
        expect(p.diving).toBe(down);
      }
      if (e.type === 'throw' && at >= 0) {
        wait[down ? 'dive' : 'stand'].push(p.t - at);
        at = -1;
      }
    };
    while (p.phase !== 'dead' && p.t < 25) {
      if (p.steps % 24 === 0 && wantsRun(p, 0.8)) p.call(p.t, 'run');
      const before = p.runners.map((x) => x.slide);
      p.step();
      p.runners.forEach((x, k) => {
        if (!x.slide || before[k]) return;
        slid += 1;
        // Still on the way, near enough to see how it will end.
        expect(Math.abs(x.end * ground.crease - x.x)).toBeLessThan(4.7);
      });
    }
    ran += p.legs;
  }
  const mean = (a: number[]) => a.reduce((n, x) => n + x, 0) / a.length;
  expect(wait.dive.length).toBeGreaterThan(5);
  expect(mean(wait.dive)).toBeGreaterThan(mean(wait.stand) + 0.35);
  expect(slid).toBeGreaterThan(20);
  expect(slid).toBeLessThan(ran * 2);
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

describe('a friend in the field', () => {
  /** A ball that is hit softly along the ground, and the man who gets it. */
  const softly = (loft = false) => {
    const setup: Setup = {
      ...base,
      delivery: delivery(ground, 'fast', 4, -0.15),
    };
    const first = new Play(setup);
    first.swing(first.moment, 0.6, loft ? 'loft' : 'ground');
    const run = (inputs: Input[] = []) => {
      const p = new Play(setup);
      p.swing(p.moment, 0.6, loft ? 'loft' : 'ground');
      for (const i of inputs) p.feed(i);
      return p;
    };
    while (first.phase === 'flight') first.step();
    return { run, first };
  };
  const at = (p: Play, k: number) => p.men[k]!;

  test('runs, picks up and throws where he wants; the same inputs, the same ball', () => {
    const { run } = softly();
    const p = run();
    while (p.holder < 0 && p.phase !== 'dead') p.step();
    expect(p.phase).toBe('live');
    const man = p.holder,
      when = p.t;
    const { x, z } = at(p, man);
    const inputs: Input[] = [];
    // He runs there himself, a little earlier than the figure would.
    const q = run();
    while (q.phase === 'flight') q.step();
    const from = { ...at(q, man) },
      start = q.t;
    const n = Math.ceil((when - start) / 0.1);
    for (let i = 0; i <= n + 5; i += 1) {
      const k = Math.min(1, i / n);
      inputs.push({
        at: start + i * 0.1,
        do: 'go',
        man,
        x: from.x + (x - from.x) * k,
        z: from.z + (z - from.z) * k,
        vx: 0,
        vz: 0,
      });
    }
    const without = run(inputs);
    without.until(when + 0.1);
    // Nobody does it for him.
    expect(without.holder).toBe(-1);
    const all: Input[] = [
      ...inputs,
      { at: when + 0.05, do: 'take', man, x, z, said: when },
      { at: when + 0.4, do: 'throw', man, end: -1 },
    ];
    const end = [0, 1].map(() => {
      const b = run(all);
      const seen: string[] = [];
      b.on = (e) => {
        if (e.type === 'pick' || e.type === 'throw')
          seen.push(`${e.type} ${e.man}${e.type === 'throw' ? e.end : ''}`);
      };
      b.until(when + 3);
      return JSON.stringify([seen, b.ball.x, b.ball.z, b.done]);
    });
    expect(end[0]).toBe(end[1]);
    expect(end[0]).toContain(`pick ${man}`);
    expect(end[0]).toContain(`throw ${man}-1`);
  });

  test('a click far from the ball, or after it was over, takes nothing', () => {
    const { run } = softly();
    const p = run();
    while (p.phase === 'flight') p.step();
    const t = p.t + 0.3;
    p.feed({
      at: t,
      do: 'take',
      man: 0,
      x: at(p, 0).x,
      z: at(p, 0).z,
      said: t,
    });
    p.feed({ at: t, do: 'take', man: 1, x: p.ball.x, z: p.ball.z, said: t });
    p.until(t + 0.05);
    expect(p.holder).toBe(-1);
    expect(p.phase).toBe('live');
  });

  test('he runs and stops: after a second the figure goes on by itself', () => {
    const { run } = softly();
    const p = run();
    while (p.phase === 'flight') p.step();
    const { chaser } = p;
    const { x, z } = at(p, chaser);
    p.feed({ at: p.t, do: 'go', man: chaser, x, z, vx: 0, vz: 0 });
    p.until(p.t + 0.5);
    expect(p.steers(chaser)).toBe(true);
    p.until(p.t + 12);
    expect(p.steers(chaser)).toBe(false);
    expect(p.phase).toBe('dead');
  });
});
