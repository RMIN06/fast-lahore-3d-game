import { Vector3, Vector4 } from 'three';
import { expect, test } from 'vitest';
import { loadedCampus } from '../world/campus';
import { pointInPolygon } from '../systems/campus-geometry';
import { nearestPortals, portalsOf, withDoorLights } from './wall-wash';

const portals = portalsOf(loadedCampus.campus);
const slots = () => Array.from({ length: 4 }, () => new Vector4());

test('every block has an entrance with a light, and it hangs outside', () => {
  const { buildings } = loadedCampus.campus;
  expect(portals.length).toBeGreaterThanOrEqual(buildings.length);
  for (const { lamp } of portals)
    for (const b of buildings)
      expect(pointInPolygon([lamp[0], lamp[2]], b.footprint!)).toBe(false);
});

test('the nearest entrances come first, and none jumps in or out on a walk', () => {
  const s = slots(),
    light = new Map<string, number>();
  for (let z = -20; z < 230; z += 0.5) {
    nearestPortals(portals, new Vector3(60, 1.7, z), 1, s);
    const now = new Map(s.map((v) => [`${v.x} ${v.y}`, v.z]));
    for (const key of new Set([...light.keys(), ...now.keys()]))
      if (z > -20)
        expect(
          Math.abs((now.get(key) ?? 0) - (light.get(key) ?? 0)),
        ).toBeLessThan(0.2);
    light.clear();
    now.forEach((v, k) => light.set(k, v));
  }
});

test('an entrance that has lamps of its own gets no second light', () => {
  const [a, b] = portals.map((p) => p.lamp);
  const own = [a![0] + 1, 3, a![2]] as const;
  const all = withDoorLights([own], portals.slice(0, 2));
  expect(all).toEqual([own, b]);
});

test('by day no front is lit', () => {
  const s = slots();
  nearestPortals(portals, new Vector3(), 1, s);
  nearestPortals(portals, new Vector3(), 0, s);
  expect(s.every((v) => v.z === 0)).toBe(true);
});
