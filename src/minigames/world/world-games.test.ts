import { describe, expect, test } from 'vitest';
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
import { coverAt, roofHeight } from '../../systems/roof-map';
import type { RoofMap } from '../../systems/roof-map';
import { WEATHERS } from '../../systems/weather';
import { clockText, stars } from './best';
import { pretendNow } from './conditions';
import { OFFERS, offerFor } from './offers';
import type { Moment } from './offers';
import { puddleAt } from './puddles';
import { bearing, pointAlong, progressOn, wayLength } from './routes';
import { WORLD_GAMES } from '../schema';
import { MINIGAMES } from '../registry';
import type { Vec3 } from '../types';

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

describe('rain (the rules of rain dash: rain/rain.test.ts)', () => {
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
