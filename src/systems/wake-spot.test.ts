import { expect, test } from 'vitest';
import { isClear, isPrayerPlace } from '../stories/kit/ground';
import { loadedCampus } from '../world/campus';
import { interiorLayouts, outdoorGroundAt } from '../world/interiors';
import { pointInPolygon } from './campus-geometry';
import { insideInterior } from './interior';
import { wakeSpot } from './wake-spot';

const { campus } = loadedCampus;

test('one wakes up outside the Medical Centre, on free ground', () => {
  const { position, yaw, at } = wakeSpot(campus, 'cs');
  const [x, y, z] = position;
  expect(at).toBe('the Medical Centre');
  expect(isClear(position, 0.22)).toBe(true);
  expect(y).toBeCloseTo(outdoorGroundAt(x, z), 3);
  expect(isPrayerPlace(x, z)).toBe(false);
  expect(pointInPolygon([x, z], campus.boundary.polygon!)).toBe(true);
  const layouts = interiorLayouts(campus);
  expect(layouts.some((l) => insideInterior(l, [x, z]))).toBe(false);

  const home = campus.buildings.find((b) =>
    b.floors.some((f) => f.spaces.some((s) => s.kind === 'medical')),
  )!;
  const door = layouts.find((l) => l.buildingId === home.id)!.doors[0]!;
  const far = Math.hypot(x - door.position[0], z - door.position[1]);
  expect(far).toBeGreaterThan(2);
  expect(far).toBeLessThan(12);
  // A few steps ahead lead away from the door, not into it.
  const ahead = [x - Math.sin(yaw) * 2, z - Math.cos(yaw) * 2] as const;
  expect(
    Math.hypot(ahead[0] - door.position[0], ahead[1] - door.position[1]),
  ).toBeGreaterThan(far + 1);
});

test('without a Medical Centre: at the department', () => {
  const none = {
    ...campus,
    buildings: campus.buildings.map((b) => ({
      ...b,
      floors: b.floors.map((f) => ({
        ...f,
        spaces: f.spaces.filter((s) => s.kind !== 'medical'),
      })),
    })),
  };
  const spot = wakeSpot(none, 'cs');
  expect(spot.at).toBe('your department');
  expect(spot.position.every(Number.isFinite)).toBe(true);
});
