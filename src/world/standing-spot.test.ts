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

test('a save from anywhere in the older Block B loads on a free spot of the same floor', () => {
  // Its rooms were divided differently until 23 December; hall and gallery stay.
  const { frame, interior, grand, ground } = layout('A');
  const places: [number, number, number][] = [];
  for (let u = interior.u0 + 0.5; u < interior.u1; u += 2.1)
    for (let v = interior.v0 + 0.5; v < interior.v1; v += 2.1)
      places.push([u, ground, v]);
  for (const d of grand!.decks)
    places.push([(d.u0 + d.u1) / 2, grand!.top, (d.v0 + d.v1) / 2]);
  const lost: string[] = [];
  for (const [u, y, v] of places) {
    const [x, z] = toWorld(frame, u, v);
    const spot = standingSpot(campus, [x, y + 0.02, z]);
    // Free means that loading once more changes nothing.
    if (
      !spot ||
      Math.abs(spot[1] - y) > 0.1 ||
      String(standingSpot(campus, spot)) !== String(spot)
    )
      lost.push(`${u.toFixed(1)}, ${v.toFixed(1)}, ${y}: ${spot}`);
  }
  expect(places.length).toBeGreaterThan(150);
  expect(lost).toEqual([]);
}, 60_000);
