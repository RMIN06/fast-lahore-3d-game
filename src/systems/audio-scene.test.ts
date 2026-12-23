import { describe, expect, test, vi } from 'vitest';
import {
  AirWatch,
  airCutoff,
  birdCalls,
  crosses,
  due,
  echoOf,
  hitCutoff,
  hitGain,
  muffle,
  reach,
  trafficRate,
} from './audio-scene';
import type { Bird } from './audio-scene';
import { impactStrength, onSound, playSound } from './audio-events';

const calls = (h: number) => birdCalls(h * 60, {} as Record<Bird, number>);

describe('birds of the hour', () => {
  test('sparrows and bulbuls lead at dawn, crows and mynas at dusk', () => {
    const dawn = calls(6.1),
      dusk = calls(18.1);
    expect(dawn.sparrow).toBeGreaterThan(dawn.crow * 3);
    expect(dawn.bulbul).toBeGreaterThan(dawn.myna);
    expect(dusk.crow).toBeGreaterThan(dusk.sparrow * 2);
    expect(dusk.myna).toBeGreaterThan(dawn.myna);
  });
  test('the day is thinner than dawn, with a kite around noon only', () => {
    const noon = calls(12.5);
    expect(noon.sparrow).toBeLessThan(calls(6.1).sparrow / 2);
    expect(noon.kite).toBeGreaterThan(0.5);
    expect(calls(7).kite).toBe(0);
  });
  test('no bird calls at night', () => {
    for (const h of [0, 3, 21, 23.5])
      expect(Object.values(calls(h)).every((v) => v === 0)).toBe(true);
  });
});

test('traffic: rush hours over noon, nights nearly empty, Sundays lighter', () => {
  expect(trafficRate(0, 17.8 * 60)).toBeGreaterThan(trafficRate(0, 13 * 60));
  expect(trafficRate(0, 3 * 60)).toBeLessThan(1);
  expect(trafficRate(6, 13 * 60)).toBeLessThan(trafficRate(0, 13 * 60));
});

test('each kind of place has its own echo', () => {
  expect(echoOf({ indoors: false })).toBe('garden');
  expect(echoOf({ indoors: true })).toBe('corridor');
  expect(echoOf({ indoors: true, part: 'atrium' })).toBe('atrium');
  expect(echoOf({ indoors: true, part: 'stairs' })).toBe('hall');
  expect(echoOf({ indoors: true, roomKind: 'classroom' })).toBe('room');
  expect(echoOf({ indoors: true, roomKind: 'library' })).toBe('library');
  expect(echoOf({ indoors: true, roomKind: 'auditorium' })).toBe('hall');
});

test('walls muffle the outside, a door lets it in, a basement shuts it out', () => {
  const at = (inside: boolean, d: number, level: number) =>
    muffle(inside, d, level, { cutoff: 0, gain: 0 });
  expect(at(false, 99, 0)).toEqual({ cutoff: 20000, gain: 1 });
  const door = at(true, 1, 0),
    deep = at(true, 40, 0),
    cellar = at(true, 1, -1);
  expect(door.cutoff).toBeGreaterThan(4000);
  expect(deep.cutoff).toBeLessThan(600);
  expect(deep.gain).toBeLessThan(door.gain / 2);
  expect(cellar.gain).toBeLessThan(deep.gain / 2);
});

test('distance dulls, a building shadows, and sources fade out completely', () => {
  expect(airCutoff(5)).toBeGreaterThan(airCutoff(80) * 2);
  const block = [
    [10, -5],
    [20, -5],
    [20, 5],
    [10, 5],
  ] as [number, number][];
  expect(crosses(0, 0, 30, 0, block)).toBe(true);
  expect(crosses(0, 0, 8, 0, block)).toBe(false);
  expect(crosses(0, 20, 30, 20, block)).toBe(false);
  expect(reach(0, 50)).toBe(1);
  expect(reach(50, 50)).toBe(0);
});

test('hits: harder is louder and brighter, a resting ball is silent', () => {
  expect(hitGain(0.7)).toBeCloseTo(1);
  expect(hitGain(0.2)).toBeLessThan(0.25);
  expect(hitCutoff(1)).toBeGreaterThan(hitCutoff(0.2) * 4);
  expect(impactStrength(0.2)).toBe(0);
  expect(impactStrength(3)).toBeGreaterThan(0.3);
  expect(impactStrength(40)).toBe(1);
});

test('random events come at the asked rate', () => {
  let n = 0,
    seed = 0.5;
  for (let i = 0; i < 60 * 60 * 10; i += 1) {
    seed = (seed * 16807 + 0.137) % 1;
    if (due(6, 0.1, seed)) n += 1;
  }
  expect(n / 60).toBeGreaterThan(4.5);
  expect(n / 60).toBeLessThan(7.5);
});

describe('jump and landing', () => {
  const dt = 1 / 60;
  const fly = (watch: AirWatch, held: boolean) => {
    const seen: string[] = [];
    let y = 0,
      v = 3.6;
    for (let i = 0; i < 80; i += 1) {
      const e = watch.update(y, dt, held && i < 10);
      if (e) seen.push(e);
      y += v * dt;
      v -= 9.81 * dt;
      if (y <= 0) {
        y = 0;
        v = 0;
      }
    }
    return seen;
  };
  test('a jump gives one push-off and one landing', () => {
    const w = new AirWatch();
    w.update(0, dt, false);
    expect(fly(w, true)).toEqual(['jump', 'land']);
    expect(w.drop).toBeGreaterThan(0.4);
  });
  test.each([60, 30, 15])(
    'stepping off a terrace or lawn at %i frames a second leaves nothing hanging',
    (fps) => {
      const step = 1 / fps;
      for (const height of [0.45, 0.17]) {
        const w = new AirWatch();
        const seen: string[] = [];
        let y = height,
          v = 0;
        for (let i = 0; i < fps * 2; i += 1) {
          const e = w.update(y, step, false);
          if (e) seen.push(e);
          if (i < 3) continue;
          v -= 9.81 * step;
          y = Math.max(0, y + v * step);
          if (y === 0) v = 0;
        }
        expect(seen.length).toBeLessThanOrEqual(1);
        expect(seen).not.toContain('jump');
        // Later, walking down a ramp: no late landing.
        for (let i = 0; i < fps; i += 1)
          expect(w.update(-i * 0.02, step, false)).toBeUndefined();
      }
    },
  );
  test('a jump onto a high ledge lands there', () => {
    const w = new AirWatch();
    const seen: string[] = [];
    let y = 0,
      v = 3.6;
    for (let i = 0; i < 80; i += 1) {
      const e = w.update(y, dt, i < 10);
      if (e) seen.push(e);
      y += v * dt;
      v -= 9.81 * dt;
      if (v < 0 && y <= 0.6) {
        y = 0.6;
        v = 0;
      }
    }
    expect(seen).toEqual(['jump', 'land']);
  });
  test('stairs, standing still and teleports make no landing', () => {
    const w = new AirWatch();
    let y = 0;
    for (let i = 0; i < 200; i += 1) {
      y += i < 100 ? 0.03 : -0.03; // 1.8 m/s up, then down a ramp
      expect(w.update(y, dt, false)).toBeUndefined();
    }
    expect(w.update(50, dt, true)).toBeUndefined();
    expect(w.update(50, dt, false)).toBeUndefined();
  });
});

test('playSound reaches listeners until they unsubscribe', () => {
  const heard = vi.fn();
  const stop = onSound(heard);
  playSound('piece-place', { strength: 0.5 });
  stop();
  playSound('piece-place');
  expect(heard).toHaveBeenCalledTimes(1);
  expect(heard).toHaveBeenCalledWith('piece-place', { strength: 0.5 });
});
