import { beforeEach, describe, expect, test } from 'vitest';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';
import {
  awayFrom,
  Burn,
  CLEAR,
  Flight,
  FLEE,
  HOLY,
  LONGER,
  mayBurn,
  quietPlaces,
  RING,
} from './burn';
import type { Person3 } from './burn';

const DT = 1 / 60;
/** Runs until it ends; `near(t)`: somebody is close. */
function burn(
  near: (t: number) => boolean,
  quiet: (t: number) => boolean = () => false,
) {
  const b = new Burn();
  for (let i = 0; i < 60 * 30; i += 1) {
    const end = b.update(DT, near(b.t), quiet(b.t));
    if (end) return { end, t: b.t, again: b.update(DT, false, false) };
  }
  return { end: undefined, t: b.t, again: undefined };
}

describe('the fire', () => {
  test('the ring is seven seconds, then it goes up once', () => {
    const { end, t, again } = burn(() => false);
    expect(end).toBe('blast');
    expect(t).toBeCloseTo(RING, 1);
    expect(again).toBeUndefined();
  });
  test('it waits for people, and goes out when they stay', () => {
    const late = burn((t) => t < RING + 3);
    expect(late.end).toBe('blast');
    expect(late.t).toBeCloseTo(RING + 3, 1);
    const never = burn(() => true);
    expect(never.end).toBe('out');
    expect(never.t).toBeCloseTo(RING + LONGER, 1);
  });
  test('somebody begins to pray or sits down near it: it goes out', () => {
    const { end, t } = burn(
      () => false,
      (s) => s > 3,
    );
    expect(end).toBe('out');
    expect(t).toBeLessThan(3.1);
  });
  test('the beeps come faster and faster', () => {
    const b = new Burn();
    const at: number[] = [];
    while (!b.over) {
      b.update(DT, false, false);
      if (b.beeps(DT)) at.push(b.t);
    }
    const gaps = at.slice(1).map((t, i) => t - at[i]!);
    expect(gaps[0]).toBeGreaterThan(0.7);
    expect(gaps.at(-1)).toBeLessThan(0.25);
    for (let i = 1; i < gaps.length; i += 1)
      expect(gaps[i]!).toBeLessThan(gaps[i - 1]! + 0.02);
  });
});

describe('where', () => {
  const { campus } = loadedCampus;
  const quiet = quietPlaces(campus, interiorLayouts(campus));

  test('never within 25 m of a place of prayer of the real campus', () => {
    expect(quiet.areas.length).toBeGreaterThan(1);
    expect(quiet.mats.length).toBeGreaterThan(10);
    for (const area of quiet.areas)
      for (const [x, z] of area)
        for (let k = 0; k < 16; k += 1)
          for (const r of [0, 8, HOLY - 0.5]) {
            const at = {
              x: x + Math.cos((k * Math.PI) / 8) * r,
              y: 0,
              z: z + Math.sin((k * Math.PI) / 8) * r,
            };
            expect(mayBurn(at, quiet, [])).toBe(false);
          }
    for (const m of quiet.mats)
      expect(mayBurn({ x: m.x + HOLY - 1, y: 0, z: m.z }, quiet, [])).toBe(
        false,
      );
  });
  test('elsewhere it may, but not in a basement and not beside people who sit', () => {
    const none = { areas: [], mats: [] };
    const at = { x: 0, y: 0, z: 0 };
    expect(mayBurn(at, none, [])).toBe(true);
    expect(mayBurn({ ...at, y: -3 }, none, [])).toBe(false);
    expect(mayBurn(at, none, [{ x: 20, y: 0, z: 0 }])).toBe(false);
    expect(mayBurn(at, none, [{ x: 26, y: 0, z: 0 }])).toBe(true);
  });
  test('metres to a polygon', () => {
    const square = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ] as [number, number][];
    expect(awayFrom(square, 5, 5)).toBe(0);
    expect(awayFrom(square, 13, 14)).toBeCloseTo(5);
    expect(awayFrom(square, -2, 5)).toBeCloseTo(2);
  });
});

describe('people', () => {
  const fire = { x: 0, y: 0, z: 0 };
  let people: Person3[];
  beforeEach(() => {
    people = Array.from({ length: 24 }, (_, i) => ({
      id: `p${i}`,
      x: Math.cos(i) * (1.5 + (i % 9) * 2),
      y: 0,
      z: Math.sin(i) * (1.5 + (i % 9) * 2),
      stays: false,
    }));
  });
  const far = (f: Flight, p: Person3) => {
    const a = f.of(p.id);
    return Math.hypot(p.x + (a?.x ?? 0), p.z + (a?.z ?? 0));
  };

  test('everybody is far enough away long before it goes up', () => {
    const f = new Flight();
    for (let t = 0; t < RING; t += DT) f.update(DT, people, fire, () => true);
    for (const p of people) expect(far(f, p)).toBeGreaterThan(CLEAR + 5);
  });
  test('round a wall, never through it', () => {
    const f = new Flight();
    const wall = (x: number) => x > 6 && x < 6.4;
    for (let t = 0; t < RING; t += DT) {
      f.update(
        DT,
        people,
        fire,
        (x, _y, _z, fx) => !(fx < 6.4 !== x < 6.4) && !wall(x),
      );
      for (const p of people) {
        const x = p.x + (f.of(p.id)?.x ?? 0);
        if (p.x < 6) expect(x).toBeLessThan(6.6);
      }
    }
    for (const p of people) expect(far(f, p)).toBeGreaterThan(CLEAR);
  });
  test('afterwards they walk back and are free', () => {
    const f = new Flight();
    for (let t = 0; t < RING; t += DT) f.update(DT, people, fire, () => true);
    expect(f.busy).toBe(true);
    for (let t = 0; t < 14; t += DT)
      f.update(DT, people, undefined, () => true);
    expect(f.busy).toBe(false);
  });
  test('they look at it from a distance, and nobody moves who prays', () => {
    const f = new Flight();
    people[0]!.stays = true;
    for (let t = 0; t < RING; t += DT) f.update(DT, people, fire, () => true);
    expect(f.of('p0')).toBeUndefined();
    const a = f.of('p1')!;
    expect(a.state).toBe('idle');
    const x = people[1]!.x + a.x,
      z = people[1]!.z + a.z;
    expect(Math.hypot(x, z)).toBeGreaterThan(FLEE - 0.2);
    // The eyes look along (−sin yaw, −cos yaw).
    expect(-Math.sin(a.yaw!) * x - Math.cos(a.yaw!) * z).toBeLessThan(
      -FLEE + 1,
    );
  });
});
