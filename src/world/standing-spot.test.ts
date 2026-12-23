import { expect, test } from 'vitest';
import outdoor from '../../data/details/outdoor.json';
import { departmentSpawn } from '../systems/campus-geometry';
import { toWorld } from '../systems/interior';
import { loadedCampus } from './campus';
import { interiorLayouts, outdoorGroundAt } from './interiors';
import { standingSpot } from './standing-spot';

const { campus } = loadedCampus;
const layout = (id: string) =>
  interiorLayouts(campus).find((l) => l.buildingId === id)!;
/** A point in the corridor of a block, which is always free. */
const hall = (id: string): [number, number] => {
  const { frame, doors } = layout(id);
  const r = doors[0]!.vestibule;
  return toWorld(frame, (r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2);
};

test('a free position stays exactly where it was', () => {
  for (const { id } of campus.departments) {
    const [x, z] = departmentSpawn(campus, id).position;
    const spot = [x, outdoorGroundAt(x, z), z];
    expect(standingSpot(campus, spot as [number, number, number])).toEqual(
      spot,
    );
  }
});

test('a position inside a tree moves out of it, but not far', () => {
  for (const [x, z] of outdoor.trunks.slice(0, 12) as [number, number][]) {
    const spot = standingSpot(campus, [x, 0, z]);
    expect(spot).toBeDefined();
    const moved = Math.hypot(spot![0] - x, spot![2] - z);
    expect(moved).toBeGreaterThan(0.25);
    expect(moved).toBeLessThanOrEqual(3.01);
    expect(spot![1]).toBeGreaterThanOrEqual(
      outdoorGroundAt(spot![0], spot![2]),
    );
  }
});

test('an old save on a ground floor is lifted to today’s floor', () => {
  for (const id of ['A', 'B', 'F']) {
    const [x, z] = hall(id);
    const ground = layout(id).floors.find((f) => f.base >= 0)!.base;
    expect(standingSpot(campus, [x, 0, z])![1]).toBeCloseTo(ground);
  }
});
