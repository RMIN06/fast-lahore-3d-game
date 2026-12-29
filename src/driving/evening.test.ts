import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera } from 'three';
import type { Manifest } from '../realism/manifest';
import { gameClock } from '../state/clock-store';
import { parseTime } from '../systems/time';
import { commuters, evenings, hoursOf, isAway } from './evening';
import type { Parked } from './fleet';
import type { DriveView } from './parts';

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

test('nobody sees a car vanish; a clock that was set changes all at once', () => {
  const parked = cars.map((p) => ({ ...p }));
  const fleet = {
    parked,
    moved: new Map(),
    sendAway: (p: Parked) => void (p.gone = p.away = true),
    placeFree: () => true,
    back: (id: string) => {
      const p = parked.find((q) => q.id === id)!;
      p.gone = p.away = false;
    },
    fresh: () => undefined,
  };
  const camera = new PerspectiveCamera(70, 16 / 9),
    view = { fleet, camera } as unknown as DriveView,
    part = evenings(view),
    gone = () => parked.filter((p) => p.away),
    // Looks from far west over the whole car park (east is +x).
    look = (yaw: number) => {
      camera.position.set(-60, 1.7, 170);
      camera.rotation.set(0, yaw, 0);
      camera.updateMatrixWorld();
      for (let i = 0; i < 80; i += 1) part.update(1, view);
    };
  const start = gameClock.minutes;
  try {
    gameClock.setTime(parseTime('12:00'));
    look(-Math.PI / 2);
    expect(gone()).toHaveLength(0);
    // The evening comes on slowly while the car park is in view.
    for (let t = parseTime('16:30'); t <= parseTime('20:40'); t += 20) {
      gameClock.setTime(t);
      look(-Math.PI / 2);
    }
    expect(gone()).toHaveLength(0);
    look(Math.PI / 2);
    expect(gone().length).toBeGreaterThan(60);
    gameClock.setTime(parseTime('10:00'));
    part.update(1, view);
    expect(gone()).toHaveLength(0);
    gameClock.setTime(parseTime('23:46'));
    part.update(1, view);
    const night = gone();
    expect(night.length).toBeGreaterThan(60);
    // One that somebody drives is nobody's to send or bring.
    night[0]!.away = false;
    gameClock.setTime(parseTime('10:00'));
    part.update(1, view);
    expect(parked.filter((p) => p.gone)).toEqual([night[0]]);
  } finally {
    gameClock.setTime(start);
  }
});
