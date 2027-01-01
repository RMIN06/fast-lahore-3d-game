import { expect, test } from 'vitest';
import outdoor from '../../data/details/outdoor.json';
import { departmentSpawn } from '../systems/campus-geometry';
import { inRect, toLocal, toWorld } from '../systems/interior';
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

test('a save from any floor of the lower F Block of before loads on the same floor', () => {
  // The whole block went up by 1.05 m on 23 December.
  const { frame, interior, floors } = layout('F');
  const lost: string[] = [];
  for (const { base } of floors)
    for (let u = interior.u0 + 1; u < interior.u1; u += 4.3)
      for (let v = interior.v0 + 1; v < interior.v1; v += 4.3) {
        const [x, z] = toWorld(frame, u, v);
        const spot = standingSpot(campus, [x, base - 1.05, z]);
        if (!spot || Math.abs(spot[1] - base) > 0.1)
          lost.push(`${u.toFixed(1)}, ${v.toFixed(1)}, ${base}: ${spot}`);
      }
  expect(lost).toEqual([]);
}, 60_000);

test('a save from the stairs of the lower F Block of before is not under a step', () => {
  const { frame, ramps } = layout('F');
  const under: string[] = [];
  for (const { rect, y0, y1 } of ramps)
    for (const k of [0.1, 0.35, 0.6, 0.85]) {
      const step = y0 + (y1 - y0) * k;
      const u = rect.u0 + (rect.u1 - rect.u0) * k;
      const [x, z] = toWorld(frame, u, (rect.v0 + rect.v1) / 2);
      const spot = standingSpot(campus, [x, step - 1.05, z]);
      if (spot && spot[0] === x && spot[1] < step - 0.05)
        under.push(`${u.toFixed(1)}, ${step.toFixed(2)}: ${spot[1]}`);
    }
  expect(under).toEqual([]);
});

test('a save from the open side of the stairs loads clear of the rail', () => {
  // The rail beside the steps was only solid at its lower end until 24 December.
  for (const id of ['C', 'F']) {
    const { frame, ramps, shaft, interior } = layout(id);
    const left = Math.abs(shaft.v1 - interior.v1) < 0.01;
    const rail = left ? shaft.v0 : shaft.v1;
    const { rect, y0, y1 } = ramps[0]!;
    const [x, z] = toWorld(frame, rect.u0 + (rect.u1 - rect.u0) * 0.7, rail);
    const step = y0 + (y1 - y0) * 0.7;
    const spot = standingSpot(campus, [x, step, z])!;
    expect(Math.hypot(spot[0] - x, spot[2] - z)).toBeGreaterThan(0.25);
    expect(String(standingSpot(campus, spot))).toBe(String(spot));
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

test('a save from a room whose place is a railed opening today loads in the corridor beside it', () => {
  // The girls' prayer area of F was a room of its own until 24 December.
  const l = layout('F'),
    floor = l.floors.find((f) => f.wells)!,
    [well] = floor.wells!;
  for (const fu of [0.05, 0.5, 0.95])
    for (const fv of [0.05, 0.5, 0.95]) {
      const u = well!.u0 + (well!.u1 - well!.u0) * fu,
        v = well!.v0 + (well!.v1 - well!.v0) * fv;
      const [x, z] = toWorld(l.frame, u, v);
      const spot = standingSpot(campus, [x, floor.base + 0.02, z])!;
      const now = toLocal(l.frame, [spot[0], spot[2]]);
      expect(spot[1]).toBeCloseTo(floor.base, 1);
      expect(floor.corridors!.some((c) => inRect(c, ...now, -0.3))).toBe(true);
      expect(standingSpot(campus, spot)).toEqual(spot);
    }
});
