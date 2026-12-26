import { afterEach, describe, expect, test, vi } from 'vitest';
import { roof } from '../systems/roof-map';
import type { RoofMap } from '../systems/roof-map';
import { advanceWeather, strike, weatherLook } from '../state/weather-store';
import { levelAhead } from '../realism/mirror';
import { edgesOf } from '../realism/rain';
import {
  addPool,
  callGust,
  onSplash,
  pools,
  rainNow,
  splash,
  stepRain,
  waterAt,
} from './water';

/** A picture from above with one roof, 6 m high, over x > 0. */
const roofed = (): RoofMap => {
  const pixels = 144,
    data = new Uint8Array(pixels * pixels * 4);
  const pack = (high: number, i: number) => {
    const v = ((45 - high) / 60) * 0.99999;
    data[i] = Math.floor(v * 256);
    data[i + 1] = Math.floor((v * 65536) % 256);
  };
  for (let y = 0; y < pixels; y += 1)
    for (let x = 0; x < pixels; x += 1)
      pack(x >= pixels / 2 ? 6 : 0.05, (y * pixels + x) * 4);
  return { at: [0, 0], side: 72, pixels, top: 45, depth: 60, data };
};

afterEach(() => {
  roof.map = undefined;
  weatherLook.wet = 0;
});

describe('water for every game', () => {
  test('a pool is there without rain, is deep in its middle and dries again', () => {
    expect(waterAt(5, 5).depth).toBe(0);
    const away = addPool({ x: 5, z: 5, r: 2, full: 1 });
    expect(waterAt(5, 5).depth).toBeGreaterThan(0.03);
    expect(waterAt(5, 5, 1).puddle).toBe(0); // on a bench
    expect(waterAt(12, 5).puddle).toBe(0);
    away();
    away();
    expect(waterAt(5, 5).depth).toBe(0);
    expect(pools.list).toHaveLength(0);
  });
  test('it is dry under a roof', () => {
    weatherLook.wet = 1;
    roof.map = roofed();
    expect(waterAt(-10, 3).wet).toBe(1);
    expect(waterAt(10, 3).wet).toBe(0);
  });
  test('a splash reaches who listens, also silent', () => {
    const heard = vi.fn();
    const off = onSplash((s) => heard(s.kind, s.strength));
    splash('wheel', [1, 0, 2], { strength: 9, silent: true });
    off();
    splash('foot', [1, 0, 2], { silent: true });
    expect(heard.mock.calls).toEqual([['wheel', 1.5]]);
  });
  test('a gust that was called comes fast and goes again', () => {
    callGust(1, 3);
    let most = 0;
    for (let t = 0; t < 1.5; t += 0.05) {
      stepRain(0.05);
      most = Math.max(most, rainNow().gust);
    }
    expect(most).toBeGreaterThan(0.95);
  });
  test('lightnings of a game never follow each other closely', () => {
    let struck = 0;
    for (let t = 0; t < 3; t += 0.1) {
      advanceWeather(0.1);
      if (strike(400)) struck += 1;
    }
    expect(struck).toBeLessThanOrEqual(3);
    expect(struck).toBeGreaterThan(1);
  });
  test('the mirror lies on the floor in view, not on the step under the feet', () => {
    // A step 0.12 m high, then a terrace.
    const ground = (x: number) => (x < 1 ? 0.12 : 0.45);
    expect(levelAhead(ground, 0, 0, 1, 0, 1.8, 0.12)).toBe(0.45);
    // Looking away from it: the path below.
    expect(levelAhead(ground, 0, 0, -1, 0, 1.8, 0.45)).toBe(0.12);
    // A floor higher than the eye mirrors nothing.
    expect(levelAhead(() => 3, 0, 0, 1, 0, 1.8, 0)).toBe(3);
    // Half and half: it stays where it was.
    const half = (x: number) => (x < 5 ? 0 : 0.3);
    expect(levelAhead(half, 0, 0, 1, 0, 1.8, 0)).toBe(0);
    expect(levelAhead(half, 0, 0, 1, 0, 1.8, 0.3)).toBe(0.3);
  });
  test('water drips from the edge of the roof and nowhere else', () => {
    let k = 0;
    const edges = edgesOf(
      roofed(),
      { x: 0, z: 0 },
      [],
      50,
      () => (k = (k + 0.37) % 1),
    );
    expect(edges.length).toBeGreaterThan(5);
    expect(edges.length).toBeLessThanOrEqual(50);
    for (const e of edges) {
      expect(Math.abs(e.x)).toBeLessThan(1.2);
      expect(e.y).toBeGreaterThan(5);
      expect(e.ground).toBeLessThan(0.5);
    }
  });
});
