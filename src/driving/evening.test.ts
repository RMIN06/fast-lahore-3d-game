import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import type { Manifest } from '../realism/manifest';
import { parseTime } from '../systems/time';
import { commuters, hoursOf, isAway } from './evening';
import type { Parked } from './fleet';

const cars = ['south', 'extras']
  .flatMap(
    (f) =>
      (JSON.parse(readFileSync(`public/world/${f}.json`, 'utf8')) as Manifest)
        .vehicles ?? [],
  )
  .map((s, i): Parked => ({
    id: `yard:${i}`,
    kind: s.kind,
    x: s.x,
    y: s.y ?? 0.05,
    z: s.z,
    yaw: s.r,
    colour: 0,
    field: i,
    gone: false,
  }));
const all = cars.filter((p) => p.kind !== 'bike').length;
const list = commuters(cars, []);
const here = (time: string) =>
  all - [...list.values()].filter((h) => isAway(h, parseTime(time))).length;

test('the car park is full by day and about a third full at night', () => {
  expect(here('10:00')).toBe(all);
  expect(here('16:00')).toBe(all);
  for (const t of ['21:00', '23:46', '03:00', '06:30']) {
    expect(here(t) / all).toBeGreaterThan(0.25);
    expect(here(t) / all).toBeLessThan(0.42);
  }
});

test('they drive home one after the other', () => {
  const rest = ['17:00', '18:00', '19:00', '20:00', '21:00'].map(here);
  for (let i = 1; i < rest.length; i += 1)
    expect(rest[i]!).toBeLessThan(rest[i - 1]!);
});

test('a car has the same hours every day; motorbikes and cars of a hiding place stay', () => {
  const p = [...list.keys()][0]!;
  expect(hoursOf(p.x, p.z)).toEqual(list.get(p));
  expect([...list.keys()].some((q) => q.kind === 'bike')).toBe(false);
  expect(commuters(cars, [{ x: p.x, z: p.z, within: 1 }]).has(p)).toBe(false);
});
