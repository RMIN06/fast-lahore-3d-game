import { readFileSync } from 'node:fs';
import { beforeAll, expect, test } from 'vitest';
import { importNavMesh, init } from 'recast-navigation';
import type { NavMesh } from 'recast-navigation';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';
import { createNpcSim } from '../world/npc-world';
import { campusFixtures } from './fixtures';
import { seatFinder } from './seats';
import type { Under } from './seats';

// Every place to sit has something to sit on, and in a whole day nobody sits
// beside it, over it or on the way to it.

const { campus } = loadedCampus;
const layouts = interiorLayouts(campus);
const find = seatFinder(campus, layouts);
let navMesh: NavMesh;
beforeAll(async () => {
  await init();
  const bytes = readFileSync(
    new URL('../../public/navmesh/campus.bin', import.meta.url),
  );
  navMesh = importNavMesh(new Uint8Array(bytes)).navMesh;
});

/** From the middle of the piece, sideways and to front or back (m). */
const offset = ({ item }: Under, [x, , z]: readonly number[]) => {
  const dx = x! - item!.position[0],
    dz = z! - item!.position[2];
  const c = Math.cos(item!.yaw),
    s = Math.sin(item!.yaw);
  return { side: dx * c - dz * s, deep: dx * s + dz * c };
};

test('every seat of the campus has a piece of furniture under it', () => {
  const seats = campusFixtures(campus, layouts).filter((f) =>
    ['seat', 'pc', 'bench'].includes(f.kind),
  );
  expect(seats.length).toBeGreaterThan(5000);
  const without = seats.filter((f) => !find(f.position)).map((f) => f.id);
  expect(without).toEqual([]);
  let sofas = 0,
    benches = 0;
  for (const f of seats) {
    const under = find(f.position)!;
    if (!under.item) continue;
    expect(Math.abs(under.floor - f.position[1]), f.id).toBeLessThan(0.02);
    const { side, deep } = offset(under, f.position);
    // Swivel chairs are pulled a little towards the desk.
    expect(Math.abs(deep), f.id).toBeLessThan(0.15);
    if (under.item.model === 'sofa_two') {
      // On a cushion, not on the gap between the two.
      expect(Math.abs(side), f.id).toBeGreaterThan(0.3);
      expect(Math.abs(side), f.id).toBeLessThan(0.42);
      sofas += 1;
    } else if (under.item.row) {
      // Three to a long bench of the Seminar Hall: in the middle or 53 cm beside it.
      const off = Math.abs(side) > 0.3 ? Math.abs(side) - 0.53 : side;
      expect(Math.abs(off), f.id).toBeLessThan(0.05);
      benches += 1;
    } else expect(Math.abs(side), f.id).toBeLessThan(0.1);
  }
  expect(sofas).toBeGreaterThan(3);
  expect(benches).toBe(130);
});

test(
  'in a day nobody sits beside a seat, over it or on the way to it',
  { timeout: 240_000 },
  () => {
    const { sim, crowd } = createNpcSim(navMesh, campus);
    const seen = { chair: 0, stool: 0, rising: 0 };
    const wrong = new Set<string>();
    const was = new Map<string, { sat: boolean; at: readonly number[] }>();
    const dt = 0.1;
    const cafe = campusFixtures(campus, layouts).find(
      (f) => f.spaceId === 'F-G-CAFE' && f.kind === 'seat',
    )!.position;
    // Lessons and lunch, watched from the courtyard and from the cafe.
    for (const [from, to, eye] of [
      [470, 560, [40, 0, 95]],
      [690, 800, cafe],
    ] as const) {
      sim.setDay(0);
      was.clear();
      for (let minutes = from; minutes < to; minutes += dt) {
        sim.update(dt, { day: 0, minutes }, [...eye] as [
          number,
          number,
          number,
        ]);
        for (const npc of sim.present) {
          const id = npc.day.id;
          const sits = sim.sitting(npc);
          const before = was.get(id);
          if (before?.sat && !sits && npc.agent && npc.status === 'travel') {
            // Getting up happens on the spot.
            seen.rising += 1;
            const [x, , z] = npc.position;
            if (Math.hypot(x - before.at[0]!, z - before.at[2]!) > 0.05)
              wrong.add(`${id} slides off the chair`);
          }
          was.set(id, { sat: sits, at: npc.position });
          if (!sits) continue;
          const doing = sim.doing(npc)!;
          if (doing.yaw === undefined) {
            seen.stool += 1;
            continue;
          }
          seen.chair += 1;
          const under = find(doing.position);
          if (!under) wrong.add(`${id}: nothing to sit on`);
          else if (
            Math.hypot(
              npc.position[0] - doing.position[0],
              npc.position[2] - doing.position[2],
            ) > 0.05
          )
            wrong.add(`${id}: beside the seat`);
          else if (Math.abs(npc.position[1] - under.floor) > 0.3)
            wrong.add(`${id}: over or under the seat`);
        }
      }
    }
    crowd.destroy();
    expect([...wrong]).toEqual([]);
    expect(seen.chair).toBeGreaterThan(10_000);
    expect(seen.rising).toBeGreaterThan(5);
  },
);
