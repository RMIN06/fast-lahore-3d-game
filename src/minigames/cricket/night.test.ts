import { Group } from 'three';
import { afterEach, expect, test } from 'vitest';
import { air } from '../../realism/atmosphere';
import { gameClock } from '../../state/clock-store';
import { pretend, skyMinutes } from '../../state/pretend';
import { skyAt } from '../../systems/sky';
import { cricketCourt } from '../sports/courts';
import { groundOf } from './ground';
import {
  EVENING,
  isNight,
  lightCircle,
  lightOf,
  lightRow,
  lightsAlone,
  lightUp,
  mastHeads,
  NIGHT,
} from './night';

const ground = groundOf(
  cricketCourt({
    id: 'cricket',
    label: '',
    y: 0,
    center: [0, 0],
    u: [1, 0],
    v: [0, 1],
    length: 0,
    width: 0,
  }),
);
const state = () => ({
  flood: air.uFlood.value.toArray(),
  torch: [air.uTorch.value.toArray(), air.uTorchDir.value.toArray()],
  shade: air.uTorchShade.value,
  pretend: structuredClone(pretend),
  sky: skyMinutes(),
  clock: gameClock.minutes,
});
const noon = 12 * 60,
  evening = 22 * 60;
const was = gameClock.minutes;
afterEach(() => {
  gameClock.minutes = was;
});

test('by day the light outside comes first, at night the dark ground', () => {
  expect(isNight(noon)).toBe(false);
  expect(isNight(evening)).toBe(true);
  expect(isNight(NIGHT)).toBe(true);
  expect(lightRow(false).map((r) => r.id)).toEqual(['outside', 'dark', 'lit']);
  expect(lightRow(true).map((r) => r.id)).toEqual(['dark', 'lit']);
});

test('whoever plays alone by day begins in the late afternoon', () => {
  const row = lightsAlone(false);
  expect(row.map((r) => r.id)).toEqual(['evening', 'outside', 'dark', 'lit']);
  expect(lightOf(undefined, false, row)).toBe('evening');
  expect(lightOf('outside', false, row)).toBe('outside');
  expect(lightsAlone(true)).toEqual(lightRow(true));
  // Shadows twice as long as people, sun between them, and the lamps glare already.
  gameClock.minutes = noon;
  const root = new Group(),
    before = state();
  const undo = lightUp(ground, 'evening', root);
  expect(skyMinutes()).toBe(EVENING);
  expect(isNight(skyMinutes())).toBe(false);
  const { direction } = skyAt(EVENING);
  expect(direction[1]).toBeGreaterThan(0.3);
  expect(direction[1]).toBeLessThan(0.5);
  expect(root.children.length).toBe(1);
  undo();
  expect(state()).toEqual(before);
});

test('an unknown or impossible choice falls back', () => {
  expect(lightOf('lit', true)).toBe('lit');
  expect(lightOf('lit', false)).toBe('lit');
  expect(lightOf('outside', true)).toBe('dark');
  expect(lightOf('disco', true)).toBe('dark');
  expect(lightOf(undefined, false)).toBe('outside');
  expect(lightOf(2, false)).toBe('outside');
});

test.each([
  ['by day', noon],
  ['at night', evening],
])('everything comes back %s, also when it is undone twice', (_, minutes) => {
  gameClock.minutes = minutes;
  const root = new Group(),
    before = state();
  for (const light of ['dark', 'lit', 'outside'] as const) {
    const undo = lightUp(ground, light, root);
    expect(air.uFlood.value.w > 0).toBe(light === 'lit');
    expect(air.uTorch.value.w > 0).toBe(light === 'lit');
    expect(root.children.length).toBe(light === 'lit' ? 1 : 0);
    if (light !== 'outside') expect(isNight(skyMinutes())).toBe(true);
    else expect(skyMinutes()).toBe(minutes);
    undo();
    expect(state()).toEqual(before);
    expect(root.children.length).toBe(0);
    undo();
    expect(state()).toEqual(before);
  }
});

test('a second choice replaces the first, and the old undo no longer counts', () => {
  gameClock.minutes = noon;
  const root = new Group(),
    before = state();
  const first = lightUp(ground, 'lit', root),
    second = lightUp(ground, 'lit', root);
  expect(root.children.length).toBe(1);
  first();
  expect(air.uFlood.value.w).toBeGreaterThan(0);
  expect(skyMinutes()).toBe(NIGHT);
  second();
  expect(state()).toEqual(before);
});

test('the light covers the whole ground, and masts stand round it', () => {
  const [x, z, r] = lightCircle(ground);
  const court = cricketCourt({
    id: '',
    label: '',
    y: 0,
    center: [0, 0],
    u: [1, 0],
    v: [0, 1],
    length: 0,
    width: 0,
  });
  for (const p of court.edge)
    expect(Math.hypot(p[0] - x, p[1] - z)).toBeLessThanOrEqual(r + 0.01);
  expect(r).toBeLessThan(80);
  const heads = mastHeads(x, z);
  expect(heads.length).toBeGreaterThanOrEqual(4);
  for (const h of heads) expect(h.every(Number.isFinite)).toBe(true);
});
