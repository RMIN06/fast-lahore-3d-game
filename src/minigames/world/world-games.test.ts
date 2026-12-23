import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import { importNavMesh, init } from 'recast-navigation';
import type { NavMeshQuery } from 'recast-navigation';
import campusJson from '../../../data/campus.json';
import { air } from '../../realism/atmosphere';
import { gameClock } from '../../state/clock-store';
import { powerAt, pretend, skyMinutes } from '../../state/pretend';
import {
  advanceWeather,
  isWet,
  useWeatherStore,
  weatherLook,
  weatherNow,
} from '../../state/weather-store';
import { pointInPolygon } from '../../systems/campus-geometry';
import { coverAt, roofHeight } from '../../systems/roof-map';
import type { RoofMap } from '../../systems/roof-map';
import { WEATHERS } from '../../systems/weather';
import { loadCampus } from '../../world/campus-loader';
import { createNpcSim } from '../../world/npc-world';
import { clockText, stars } from './best';
import { pretendNow } from './conditions';
import { placeAt, worldGames } from './data';
import { OFFERS, offerFor } from './offers';
import type { Moment } from './offers';
import { puddleAt } from './puddles';
import {
  bearing,
  ground,
  pointAlong,
  progressOn,
  walk,
  wayLength,
} from './routes';
import {
  LOST_AT,
  newDash,
  PAGES,
  points,
  rate,
  stepDash,
  targetTime,
} from './rain/rules';
import { WORLD_GAMES } from '../schema';
import { MINIGAMES } from '../registry';
import type { Vec3 } from '../types';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
let query: NavMeshQuery;
beforeAll(async () => {
  await init();
  const bytes = readFileSync(
    new URL('../../../public/navmesh/campus.bin', import.meta.url),
  );
  const { navMesh } = importNavMesh(new Uint8Array(bytes));
  query = createNpcSim(navMesh, campus).query;
});

/** No game leads into a place of prayer. */
const holy = campus.areas.filter((a) => /masjid|prayer/.test(a.kind));
const inHoly = (p: readonly number[]) =>
  holy.some((a) => a.polygon && pointInPolygon([p[0]!, p[2]!], a.polygon));

describe('other conditions for a game', () => {
  const real = () => ({
    look: { ...weatherLook },
    now: { ...weatherNow() },
    picked: useWeatherStore.getState().picked,
    minutes: gameClock.minutes,
    day: gameClock.day,
    paused: gameClock.paused,
    live: gameClock.live,
    speed: gameClock.speed,
    sky: skyMinutes(),
    pretend: structuredClone(pretend),
    power: air.uPower.value.map((v) => v.toArray()),
    torch: air.uTorch.value.toArray(),
  });
  test('weather, clock, lights and torch come back exactly', () => {
    advanceWeather(0.1);
    useWeatherStore.getState().pick('cloudy');
    for (let i = 0; i < 30; i += 1) advanceWeather(0.1); // half way there
    const before = real();
    const back = pretendNow({
      minutes: 1300,
      weather: WEATHERS.storm,
      hold: true,
      empty: true,
      power: [{ x: 0, z: 0, on: 0 }],
    });
    air.uTorch.value.set(1, 2, 3, 1);
    for (let i = 0; i < 50; i += 1) advanceWeather(0.1);
    expect(isWet()).toBe(true);
    expect(weatherLook.wet).toBe(1);
    expect(skyMinutes()).toBe(1300);
    expect(powerAt(3, 3)).toBe(0);
    expect(gameClock.minutes).toBe(before.minutes); // the clock itself is not touched
    back();
    const after = real();
    // Only an old lightning is forgotten.
    expect(after).toEqual({ ...before, look: { ...before.look, flashAt: 0 } });
    // Twice does no harm, also when another game has begun since.
    const other = pretendNow({ minutes: 60 });
    back();
    expect(skyMinutes()).toBe(60);
    other();
    expect(real().sky).toBe(before.sky);
  });
  test('power belongs to the nearest box', () => {
    const back = pretendNow({
      power: [
        { x: 0, z: 0, on: 1 },
        { x: 10, z: 0, on: 0 },
      ],
    });
    expect(powerAt(2, 1)).toBe(1);
    expect(powerAt(9, 1)).toBe(0);
    back();
    expect(powerAt(9, 1)).toBe(1);
  });
});

describe('ways over the campus', () => {
  const way: Vec3[] = [
    [0, 0, 0],
    [10, 0, 0],
    [10, 0, 10],
  ];
  test('length, points and progress', () => {
    expect(wayLength(way)).toBe(20);
    expect(pointAlong(way, 15).at).toEqual([10, 0, 5]);
    expect(pointAlong(way, 5).yaw).toBeCloseTo(-Math.PI / 2);
    expect(pointAlong(way, 99).at).toEqual([10, 0, 10]);
    expect(progressOn(way, 12, 4)).toEqual({ along: 14, aside: 2 });
  });
  test('bearing: ahead, right, behind', () => {
    expect(bearing([0, 0, 0], 0, [0, 0, -5])).toBeCloseTo(0);
    expect(bearing([0, 0, 0], 0, [5, 0, 0])).toBeCloseTo(Math.PI / 2);
    expect(bearing([0, 0, 0], Math.PI / 2, [-5, 0, 0])).toBeCloseTo(0);
    expect(Math.abs(bearing([0, 0, 0], 0, [0, 0, 5]))).toBeCloseTo(Math.PI);
  });
  test('texts', () => {
    expect(clockText(83.44)).toBe('1:23.4');
    expect(clockText(59.97)).toBe('1:00.0');
    expect(clockText(5, false)).toBe('0:05');
    expect(stars(2)).toBe('★★☆');
  });
});

describe('games on the list', () => {
  test('every offer starts a game and a mode that exist', () => {
    for (const o of OFFERS) {
      expect(WORLD_GAMES.has(o.id)).toBe(true);
      expect(MINIGAMES[o.id].modes.map((m) => m.id)).toContain(o.mode);
    }
  });
  const calm: Moment = {
    place: 'Campus',
    indoors: false,
    raining: false,
    sight: 20000,
    dark: 0,
    toSunset: 300,
  };
  test('offers fit the moment', () => {
    expect(offerFor(calm)).toEqual([]);
    expect(offerFor({ ...calm, raining: true })[0]?.id).toBe('raindash');
    expect(offerFor({ ...calm, raining: true, indoors: true })).toEqual([]);
  });
});

describe('rain dash', () => {
  test('every route can be walked and takes 20 s to 2 min', () => {
    for (const r of worldGames.rain) {
      const from = ground(query, placeAt(campus, r.from)),
        to = ground(query, placeAt(campus, r.to));
      expect(from, r.id).toBeDefined();
      expect(to, r.id).toBeDefined();
      const way = walk(query, from!, to!);
      expect(way, r.id).toBeDefined();
      const target = targetTime(wayLength(way!));
      expect(target, r.id).toBeGreaterThan(20);
      expect(target, r.id).toBeLessThan(120);
      expect(inHoly(from!) || inHoly(to!)).toBe(false);
    }
  });
  const open = { cover: 0, rain: 0.75, speed: 0, puddle: 0 };
  test('open sky soaks, cover dries, lost pages stay lost', () => {
    const d = newDash();
    const events = [];
    while (d.wet < LOST_AT[1]) events.push(...stepDash(d, 0.05, open));
    expect(d.pages).toBe(PAGES - 2);
    expect(events).toEqual(['page', 'page']);
    for (let i = 0; i < 400; i += 1) stepDash(d, 0.05, { ...open, cover: 1 });
    expect(d.wet).toBe(0);
    expect(d.pages).toBe(PAGES - 2);
    while (d.pages) stepDash(d, 0.05, open);
    expect(d.wet).toBeGreaterThanOrEqual(LOST_AT[4] - 1);
  });
  test('half a roof is better than none, but does not dry', () => {
    const a = newDash(),
      b = newDash();
    for (let i = 0; i < 100; i += 1) {
      stepDash(a, 0.05, open);
      stepDash(b, 0.05, { ...open, cover: 0.5 });
    }
    expect(b.wet).toBeGreaterThan(0);
    expect(b.wet).toBeLessThan(a.wet * 0.6);
  });
  test('a puddle splashes once per step, not while standing', () => {
    const d = newDash();
    const splash = { cover: 1, rain: 0.75, speed: 4, puddle: 0.9 };
    let n = 0;
    for (let i = 0; i < 20; i += 1)
      n += stepDash(d, 0.05, splash).filter((e) => e === 'splash').length;
    expect(n).toBe(3);
    expect(stepDash(newDash(), 0.05, { ...splash, speed: 0 })).toEqual([]);
  });
  test('stars and points', () => {
    expect(rate({ pages: 5, time: 40 }, 45)).toBe(3);
    expect(rate({ pages: 5, time: 60 }, 45)).toBe(2);
    expect(rate({ pages: 1, time: 20 }, 45)).toBe(1);
    expect(rate({ pages: 0, time: 20 }, 45)).toBe(0);
    expect(points({ pages: 4, time: 45 }, 45)).toBe(500);
    expect(points({ pages: 4, time: 60 }, 45)).toBeLessThan(500);
  });
  test('puddles lie where the ground shader draws them', () => {
    let wet = 0;
    for (let x = 0; x < 60; x += 0.5)
      for (let z = 0; z < 60; z += 0.5) wet += puddleAt(x, z) > 0.35 ? 1 : 0;
    // A few percent of the ground: enough to jump over, never a lake.
    expect(wet / 14400).toBeGreaterThan(0.05);
    expect(wet / 14400).toBeLessThan(0.35);
    expect(puddleAt(3, 3, 0)).toBe(0);
  });
  test('the picture from above tells where it is dry', () => {
    const map: RoofMap = {
      at: [100, 50],
      side: 72,
      pixels: 72,
      top: 45,
      depth: 60,
      data: new Uint8Array(72 * 72 * 4),
    };
    // Ground at 0 m (depth 0.75), a roof at 5 m (depth 2/3) over the north-east.
    for (let v = 0; v < 72; v += 1)
      for (let u = 0; u < 72; u += 1) {
        const roofed = u >= 36 && v >= 36;
        const depth = (roofed ? 40 / 60 : 45 / 60) * 256;
        const i = (v * 72 + u) * 4;
        map.data[i] = Math.floor(depth);
        map.data[i + 1] = Math.floor((depth % 1) * 256);
      }
    expect(roofHeight(map, 110, 40)).toBeCloseTo(5, 1);
    expect(roofHeight(map, 110, 60)).toBeCloseTo(0, 1);
    expect(coverAt(map, 110, 40, 0)).toBe(1);
    expect(coverAt(map, 90, 40, 0)).toBe(0);
    expect(coverAt(map, 100, 40, 0)).toBeGreaterThan(0.2);
    expect(coverAt(map, 100, 40, 0)).toBeLessThan(0.9);
    expect(coverAt(map, 110, 40, 4)).toBe(0); // up on the roof
    expect(coverAt(map, 180, 40, 0)).toBeUndefined();
  });
});
