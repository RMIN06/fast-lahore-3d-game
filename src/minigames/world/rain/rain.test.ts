import { readFileSync } from 'node:fs';
import { importNavMesh, init } from 'recast-navigation';
import type { NavMeshQuery } from 'recast-navigation';
import { beforeAll, describe, expect, test } from 'vitest';
import campusJson from '../../../../data/campus.json';
import groundJson from '../../../../data/details/ground.json';
import { pointInPolygon } from '../../../systems/campus-geometry';
import { rng } from '../../../systems/npc';
import { loadCampus } from '../../../world/campus-loader';
import type { GroundMap } from '../../../world/ground-map';
import { createNpcSim } from '../../../world/npc-world';
import type { Vec3 } from '../../types';
import { placeAt, worldGames } from '../data';
import { ground, pointAlong, walkVia, wayLength } from '../routes';
import {
  closing,
  drench,
  FALL_S,
  folding,
  gain,
  gustOf,
  LOST_AT,
  missing,
  newDash,
  newStorm,
  PAGES,
  points,
  rate,
  RECOVER_S,
  shelter,
  stepDash,
  stepStorm,
  targetTime,
  turnBack,
  TURNS,
} from './rules';
import type { Dash, DashEvent, StormEvent, Surroundings } from './rules';
import { clothAt, ribBack } from './umbrella';
import { insideBuilding, lanesBeside, reachOf } from './van';
import type { Lane } from './van';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const GROUND = groundJson as GroundMap;
let query: NavMeshQuery;
beforeAll(async () => {
  await init();
  const bytes = readFileSync(
    new URL('../../../../public/navmesh/campus.bin', import.meta.url),
  );
  query = createNpcSim(
    importNavMesh(new Uint8Array(bytes)).navMesh,
    campus,
  ).query;
});
const indoors = (x: number, z: number) => insideBuilding(campus, x, z);
const wayOf = (r: (typeof worldGames.rain)[number]): Vec3[] =>
  walkVia(
    query,
    [r.from, r.via, r.to].map((p) => ground(query, placeAt(campus, p))!),
  )!;

const calm: Surroundings = {
  cover: 0,
  roofed: 0,
  rain: 0.6,
  speed: 0,
  turning: 0,
  puddle: 0,
  smooth: true,
  gust: 0,
  tight: false,
};
const run = (d: Dash, seconds: number, s: Partial<Surroundings> = {}) => {
  const out: DashEvent[] = [];
  for (let t = 0; t < seconds; t += 0.05)
    out.push(...stepDash(d, 0.05, { ...calm, ...s }));
  return out;
};

describe('the ways', () => {
  test('all three can be walked by way of the friend, in one to two and a half minutes', () => {
    const holy = campus.areas.filter((a) => /masjid|prayer/.test(a.kind));
    for (const r of worldGames.rain) {
      const way = wayOf(r);
      expect(way, r.id).toBeDefined();
      const target = targetTime(wayLength(way));
      expect(target, r.id).toBeGreaterThan(55);
      expect(target, r.id).toBeLessThan(150);
      for (const p of [way[0]!, way.at(-1)!])
        expect(
          holy.some(
            (a) => a.polygon && pointInPolygon([p[0], p[2]], a.polygon),
          ),
        ).toBe(false);
    }
  });
  test('a van has room beside the way: its lane is paved and free', () => {
    const found = worldGames.rain.map((r) => {
      const way = wayOf(r);
      const lanes = lanesBeside(query, GROUND, way, indoors);
      const dry = Array.from({ length: Math.floor(wayLength(way)) }, (_, i) =>
        pointAlong(way, i),
      ).filter((p) => indoors(p.at[0], p.at[2])).length;
      console.info(
        r.id,
        'indoors',
        dry,
        'of',
        wayLength(way) | 0,
        lanes.map((l) => [l.along, l.before]),
      );
      for (const l of lanes) {
        expect(Math.hypot(l.dx, l.dz)).toBeCloseTo(1);
        // Never over the start or the goal.
        expect(l.along).toBeGreaterThan(20);
        for (const p of [l.from, l.pool, l.to])
          expect(ground(query, p, 0.4)).toBeDefined();
      }
      return lanes.length;
    });
    console.info('vans per way', found);
    // The first way in the list has one; through the garden no van can drive.
    expect(found[0]).toBeGreaterThan(0);
    expect(found.filter(Boolean).length).toBeGreaterThan(1);
  });
});

describe('umbrella', () => {
  test('a gust turns it over, but never before one can react', () => {
    const d = newDash();
    let t = 0;
    while (!d.over && t < 9) {
      stepDash(d, 0.05, { ...calm, gust: 1 });
      t += 0.05;
    }
    expect(d.over).toBe(true);
    expect(t).toBeGreaterThan(1);
    expect(t).toBeLessThan(2.6); // shorter than a gust
  });
  test('held tight it stands every gust', () => {
    const d = newDash();
    run(d, 20, { gust: 1, tight: true });
    expect(d.over).toBe(false);
    expect(d.strain).toBe(0);
  });
  test('under a roof the wind does not reach it', () => {
    const d = newDash();
    run(d, 20, { gust: 1, cover: 1 });
    expect(d.over).toBe(false);
  });
  test('three presses bring it back, one more does nothing', () => {
    const d = newDash();
    run(d, 4, { gust: 1 });
    expect(shelter(d, 0, false)).toBeLessThan(0.25);
    for (let i = 1; i < TURNS; i += 1) expect(turnBack(d)).toBe(false);
    expect(turnBack(d)).toBe(true);
    expect(turnBack(d)).toBe(false);
    expect(d.over).toBe(false);
    expect(shelter(d, 0, false)).toBeGreaterThan(0.75);
  });
  test('it keeps most of the rain off; bent or inside out much less', () => {
    const with1 = newDash(),
      without = newDash();
    without.over = true;
    run(with1, 8);
    run(without, 8);
    expect(with1.wet).toBeLessThan(without.wet * 0.25);
  });
  test('the cloth: a dome, a bowl when inside out, a stick when shut', () => {
    const p = { x: 0, y: 0, z: 0 };
    const c = {
      strain: 0,
      over: 0,
      back: 0,
      shut: 0,
      gust: 0,
      wind: 0,
      time: 0,
    };
    clothAt(0, 0, c, p);
    const tip = p.y;
    clothAt(1, 0.4, c, p);
    expect(p.y).toBeLessThan(tip - 0.1);
    clothAt(1, 0.4, { ...c, over: 1 }, p);
    expect(p.y).toBeGreaterThan(tip + 0.1);
    clothAt(1, 0.4, { ...c, shut: 1 }, p);
    expect(Math.hypot(p.x, p.z)).toBeLessThan(0.08);
    // The side the wind comes from is lifted.
    clothAt(1, Math.PI, { ...c, strain: 1 }, p);
    const windward = p.y;
    clothAt(1, 0, { ...c, strain: 1 }, p);
    expect(windward).toBeGreaterThan(p.y + 0.1);
  });
  test('under a roof one rib after the other goes back, without a tear', () => {
    const p = { x: 0, y: 0, z: 0 };
    const high = (back: number, a: number) => {
      clothAt(
        1,
        a,
        { strain: 0, over: 1, back, shut: 0, gust: 0, wind: 0, time: 0 },
        p,
      );
      return p.y;
    };
    const rib = (i: number) => (i / 8) * Math.PI * 2;
    expect(high(0.5, rib(1))).toBeLessThan(high(0.5, rib(6)) - 0.3);
    for (let i = 0; i < 8; i += 1) {
      let before = high(0, rib(i));
      for (let back = 0.05; back < 1.01; back += 0.05) {
        const now = high(Math.min(1, back), rib(i));
        expect(now).toBeLessThan(before + 1e-6);
        before = now;
      }
      expect(before).toBeLessThan(0.65);
      expect(ribBack(0, i)).toBe(0);
      expect(ribBack(1, i)).toBe(1);
      // The cloth hangs together on both sides of each rib, all the time.
      for (const back of [0.2, 0.5, 0.9])
        expect(
          Math.abs(
            high(back, rib(i) + 0.004) -
              high(back, (rib(i) - 0.004 + Math.PI * 2) % (Math.PI * 2)),
          ),
        ).toBeLessThan(0.02);
    }
  });
});

describe('a roof brings the umbrella back', () => {
  const ROOF = { cover: 1, roofed: 1 },
    TREE = { cover: 1, roofed: 0 };
  /** Inside out, in the open. */
  const turned = () => {
    const d = newDash();
    run(d, 4, { gust: 1 });
    expect(d.over).toBe(true);
    return d;
  };
  const step = (d: Dash, frames: number, dt: number, s = {}) => {
    const out: DashEvent[] = [];
    for (let i = 0; i < frames; i += 1)
      out.push(...stepDash(d, dt, { ...calm, ...s }));
    return out;
  };
  test('after 1.2 seconds, standing, running, in a gust; not sooner', () => {
    for (const s of [{}, { speed: 4.8 }, { gust: 1 }]) {
      const d = turned();
      expect(step(d, 22, 0.05, { ...ROOF, ...s })).toEqual(['folds']);
      expect(d.over).toBe(true);
      expect(step(d, 2, 0.05, { ...ROOF, ...s })).toEqual(['back']);
      expect([d.over, d.strain, d.toTurn]).toEqual([false, 0, 0]);
      expect(d.turned).toBe(1);
      // Only once for each time it turned over.
      expect(run(d, 9, { ...ROOF, ...s })).toEqual([]);
    }
  });
  test('a break starts the count again', () => {
    const d = turned();
    run(d, 0.8, ROOF);
    run(d, 0.2);
    run(d, 0.8, ROOF);
    expect(d.over).toBe(true);
    run(d, 0.45, ROOF);
    expect(d.over).toBe(false);
  });
  test('a tree never does it, and nobody who lies on the ground gets it', () => {
    const d = turned();
    expect(run(d, 60, TREE)).toEqual([]);
    expect(d.over).toBe(true);
    d.down = 5;
    run(d, 4.9, ROOF);
    expect([d.over, d.drying]).toEqual([true, 0]);
    run(d, 1.4, ROOF);
    expect(d.over).toBe(false);
  });
  test('E still works and is quicker; both together count once', () => {
    const d = turned();
    turnBack(d);
    turnBack(d);
    step(d, 23, 0.05, ROOF);
    expect([d.over, d.toTurn]).toEqual([true, 1]);
    // The frame of the roof comes first, then the third press.
    expect(step(d, 1, 0.05, ROOF)).toEqual(['back']);
    expect(turnBack(d)).toBe(false);
    const e = turned();
    step(e, 23, 0.05, ROOF);
    turnBack(e);
    turnBack(e);
    expect(turnBack(e)).toBe(true);
    expect(run(e, 3, ROOF)).toEqual([]);
  });
  test('the next time it turns over the count begins at nothing', () => {
    const d = turned();
    run(d, 0.8, ROOF);
    for (let i = 0; i < TURNS; i += 1) turnBack(d);
    run(d, 6, { gust: 1 });
    expect([d.over, d.turned, d.drying]).toEqual([true, 2, 0]);
    run(d, 1, ROOF);
    expect(d.over).toBe(true);
  });
  test('the edge of a roof: in at 0.85, out only under 0.7', () => {
    const d = turned();
    for (let i = 0; i < 24; i += 1)
      step(d, 1, 0.05, { cover: 1, roofed: i % 2 ? 0.8 : 0.9 });
    expect(d.over).toBe(false);
    const e = turned();
    run(e, 9, { cover: 1, roofed: 0.8 });
    expect(e.over).toBe(true);
  });
  test('the same with 30 and with 144 pictures a second', () => {
    const after = [30, 60, 144].map((fps) => {
      const d = turned();
      let n = 0;
      while (d.over && n < 999) {
        stepDash(d, 1 / fps, { ...calm, ...ROOF });
        n += 1;
      }
      expect(Math.abs(n - RECOVER_S * fps)).toBeLessThanOrEqual(1);
      return n / fps;
    });
    expect(Math.max(...after) - Math.min(...after)).toBeLessThan(1 / 30);
  });
  test('the meter runs from red to green meanwhile', () => {
    const d = turned();
    expect(folding(d)).toBe(0);
    let before = 0;
    while (d.over) {
      const now = folding(d);
      expect(now).toBeGreaterThanOrEqual(before);
      before = now;
      step(d, 1, 1 / 60, ROOF);
    }
    expect(before).toBeGreaterThan(0.95);
    expect(folding(d)).toBe(0);
  });
  test('a bent one straightens faster under a roof', () => {
    const left = (s: Partial<Surroundings>) => {
      const d = { ...newDash(), strain: 0.9 };
      step(d, 10, 0.05, s);
      return d.strain;
    };
    expect(left(ROOF)).toBeCloseTo(0.2);
    expect(left(TREE)).toBeCloseTo(0.675);
    expect(left({})).toBeCloseTo(0.675);
  });
  test('on the doorstep the wind takes hold slowly for a moment', () => {
    const until = (d: Dash) => {
      let t = 0;
      while (!d.over && t < 9) {
        stepDash(d, 0.01, { ...calm, gust: 1 });
        t += 0.01;
      }
      return t;
    };
    const plain = until(newDash()),
      out = newDash();
    run(out, 2, ROOF);
    // Half speed for 1.5 s: it lasts 0.75 s longer, if it needs that long.
    expect(until(out) - plain).toBeCloseTo(0.75, 1);
    expect(out.grace).toBe(0);
  });
});

describe('getting wet', () => {
  test('lost pages stay lost, cover dries the file', () => {
    const d = newDash();
    d.over = true;
    while (d.wet < LOST_AT[1]) stepDash(d, 0.05, calm);
    expect(d.pages).toBe(PAGES - 1 - 2);
    run(d, 30, { cover: 1 });
    expect(d.wet).toBe(0);
    expect(d.pages).toBe(PAGES - 1 - 2);
    gain(d);
    expect(d.pages).toBe(PAGES - 2);
    // The page of the friend is not taken by the old wetness.
    run(d, 5, { cover: 1 });
    expect(d.pages).toBe(PAGES - 2);
  });
  test('without the umbrella it is over in half a minute to a minute', () => {
    const d = newDash();
    d.over = true;
    let t = 0;
    while (d.pages && t < 200) {
      stepDash(d, 0.05, { ...calm, rain: 1 });
      t += 0.05;
    }
    expect(t).toBeGreaterThan(15);
    expect(t).toBeLessThan(60);
  });
  test('inside out the umbrella lets the bag soak half as fast again', () => {
    // On the ground both shelter the same; only one of them is a funnel.
    const lying = { ...newDash(), down: 9 },
      over = { ...newDash(), down: 9, over: true };
    run(lying, 5);
    run(over, 5);
    expect(over.wet / lying.wet).toBeCloseTo(1.5);
  });
  test('a puddle splashes once per step, not while standing', () => {
    const wade = { cover: 1, speed: 3, puddle: 0.8 };
    expect(run(newDash(), 1, wade).filter((e) => e === 'splash')).toHaveLength(
      2,
    );
    expect(run(newDash(), 1, { ...wade, speed: 0 })).toEqual([]);
  });
  test('one slips only when running, gets up again, and not at once a second time', () => {
    const deep = { speed: 4.8, puddle: 0.95 };
    expect(run(newDash(), 3, { ...deep, speed: 2.5 })).not.toContain('slip');
    expect(run(newDash(), 3, { ...deep, smooth: false })).not.toContain('slip');
    const d = newDash();
    const events = run(d, 5, deep);
    expect(events.filter((e) => e === 'slip')).toHaveLength(1);
    expect(events).toContain('up');
    expect(d.down).toBe(0);
    expect(FALL_S).toBeLessThan(2);
    expect(run(newDash(), 1, { speed: 4.8, turning: 9 })).toContain('slip');
    // Straight over wet tiles: nobody falls.
    expect(run(newDash(), 9, { speed: 4.8 })).not.toContain('slip');
  });
  test('the van: far away nothing, near a lot, behind the umbrella little', () => {
    const lane: Lane = {
      from: [-15, 0, 0],
      pool: [0, 0, 0],
      to: [11, 0, 0],
      dx: 1,
      dz: 0,
      before: 15,
      after: 11,
      along: 30,
    };
    expect(reachOf(lane, 0, 2, 9)).toBe(1);
    expect(reachOf(lane, 0, 5, 9)).toBe(0);
    expect(reachOf(lane, 6, 2, 9)).toBe(0);
    expect(reachOf(lane, 0, 2, 0)).toBe(0);
    const open = newDash(),
      tight = newDash();
    drench(open, 1, false);
    drench(tight, 1, true);
    expect(tight.wet).toBeLessThan(open.wet / 3);
    expect(drench(newDash(), 0, false)).toEqual([]);
  });
  test('stars and points', () => {
    const n = (pages: number, time: number, slips = 0) =>
      rate({ pages, time, slips }, 45);
    expect(n(5, 40)).toBe(3);
    expect(n(5, 60)).toBe(2);
    expect(n(1, 20)).toBe(1);
    expect(n(0, 20)).toBe(0);
    // Dry and quick is not enough for somebody who falls all the time.
    expect(n(4, 40, 1)).toBe(3);
    expect(n(4, 40, 2)).toBe(2);
    expect(n(4, 40, 4)).toBe(2);
    expect(n(4, 40, 5)).toBe(1);
    expect(points({ pages: 4, time: 45 }, 45)).toBe(500);
    expect(points({ pages: 4, time: 60 }, 45)).toBeLessThan(500);
  });
});

describe('why a star is missing', () => {
  const why = (pages: number, time: number, slips: number) =>
    missing({ pages, time, slips }, 40, (s) => `${s} s`);
  test('one plain line, about what the next star asks for', () => {
    expect(why(4, 30, 1)).toBeUndefined();
    expect(why(4, 30, 4)).toBe(
      'Three stars: fall at most once. You fell 4 times.',
    );
    expect(why(3, 30, 4)).toBe('Three stars: bring at least 4 dry pages.');
    expect(why(4, 50, 0)).toBe('Three stars: be there within 40 s.');
    expect(why(4, 30, 5)).toBe(
      'Two stars: fall at most 4 times. You fell 5 times.',
    );
    expect(why(4, 70, 0)).toBe('Two stars: be there within 60 s.');
    expect(why(0, 70, 0)).toBe('Two stars: bring at least 3 dry pages.');
  });
});

describe('the storm', () => {
  test('every gust and cloudburst is announced, and there are lulls', () => {
    const s = newStorm(),
      random = rng(5),
      seen: StormEvent[] = [];
    let calmFor = 0,
      longest = 0;
    for (let t = 0; t < 180; t += 1 / 30) {
      seen.push(...stepStorm(s, 1 / 30, random));
      calmFor = gustOf(s) === 0 && s.burst === 0 ? calmFor + 1 / 30 : 0;
      longest = Math.max(longest, calmFor);
      expect(gustOf(s)).toBeLessThanOrEqual(1);
    }
    const only = (list: StormEvent[]) => seen.filter((e) => list.includes(e));
    only(['gust-soon', 'gust']).forEach((e, i) =>
      expect(e).toBe(i % 2 ? 'gust' : 'gust-soon'),
    );
    only(['burst-soon', 'burst', 'lull']).forEach((e, i) =>
      expect(e).toBe((['burst-soon', 'burst', 'lull'] as const)[i % 3]),
    );
    expect(seen.filter((e) => e === 'gust').length).toBeGreaterThan(12);
    expect(seen.filter((e) => e === 'burst').length).toBeGreaterThan(4);
    expect(longest).toBeGreaterThan(4);
  });

  /** Plays a whole round: `careful` holds tight, shelters and walks round water. */
  function play(
    metres: number,
    seed: number,
    careful: boolean,
    /** Roofs on the way of the careless one, and whether they repair. */
    roofs: 'none' | 'only dry' | 'repair' = 'none',
  ) {
    const d = newDash(),
      s = newStorm(),
      random = rng(seed),
      dt = 1 / 30,
      closes = closing(targetTime(metres));
    let gone = 0,
      gustSoon = 0,
      friend = false;
    while (gone < metres && d.pages && d.time < closes) {
      for (const e of stepStorm(s, dt, random))
        if (e === 'gust-soon') gustSoon = 1.8;
      gustSoon -= dt;
      const gust = gustOf(s);
      // A roof every 25 m, reached a little late.
      const roof = careful && s.burst > 0 && gone % 25 < 2;
      // The careless one runs through one now and then without stopping.
      const passes = roofs !== 'none' && gone % 40 > 33;
      const tight =
        careful && !d.over && (gust > 0 || (gustSoon > 0 && gustSoon < 1));
      const wading = !careful && random() < 0.003; // a deep puddle every 50 m
      const speed = d.down > 0 || roof ? 0 : tight ? 1.7 : careful ? 4.2 : 4.8;
      stepDash(d, dt, {
        cover: roof || passes ? 1 : 0,
        roofed: roof || (passes && roofs === 'repair') ? 1 : 0,
        rain: s.rain,
        speed,
        turning: 0,
        puddle: wading ? 0.9 : 0,
        smooth: true,
        gust,
        tight,
      });
      // The careless one needs three seconds to see what is wrong.
      if (d.over && random() < dt / (careful ? 0.4 : 1.2)) turnBack(d);
      gone += speed * dt;
      if (!friend && gone > metres * 0.55) {
        friend = true;
        gain(d);
      }
    }
    return { pages: d.pages, time: d.time, there: gone >= metres, closes };
  }
  test('a careful player always arrives with most pages, on every way', () => {
    for (const r of worldGames.rain) {
      const metres = wayLength(wayOf(r));
      for (let seed = 1; seed <= 25; seed += 1) {
        const end = play(metres, seed, true);
        expect(end.there, `${r.id} ${seed} ${JSON.stringify(end)}`).toBe(true);
        expect(end.pages, `${r.id} ${seed}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
  test('a careless one arrives as well, mostly, but with fewer pages', () => {
    const all = worldGames.rain.map((r) => wayLength(wayOf(r)));
    console.info('ways', all);
    const ends = Array.from({ length: 60 }, (_, i) =>
      play(all[i % 3]!, i + 1, false),
    );
    const mean = ends.reduce((n, e) => n + e.pages, 0) / ends.length;
    console.info(
      'careless: pages',
      mean,
      'there',
      ends.filter((e) => e.there).length,
    );
    expect(mean).toBeLessThan(4);
    expect(ends.filter((e) => e.there).length).toBeGreaterThan(40);
  });
  test('roofs only help: nobody arrives with less than without them', () => {
    const all = worldGames.rain.map((r) => wayLength(wayOf(r)));
    const mean = (roofs: 'only dry' | 'repair') =>
      Array.from(
        { length: 60 },
        (_, i) => play(all[i % 3]!, i + 1, false, roofs).pages,
      ).reduce((n, p) => n + p, 0) / 60;
    const [without, withThem] = [mean('only dry'), mean('repair')];
    console.info('careless: pages without and with roofs', without, withThem);
    expect(withThem).toBeGreaterThanOrEqual(without);
  });
  test('nobody waits for ever: standing still ends the round too', () => {
    const d = newDash(),
      closes = closing(targetTime(200));
    run(d, closes + 1, { cover: 1 });
    expect(d.pages).toBe(PAGES - 1);
    expect(d.time).toBeGreaterThan(closes);
  });
});
