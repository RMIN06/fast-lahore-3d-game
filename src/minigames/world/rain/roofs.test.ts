import { readFileSync } from 'node:fs';
import { importNavMesh, init } from 'recast-navigation';
import type { NavMeshQuery } from 'recast-navigation';
import { BoxGeometry, Group, Mesh } from 'three';
import { beforeAll, describe, expect, test } from 'vitest';
import blocksJson from '../../../../data/details/blocks.json';
import outdoorJson from '../../../../data/details/outdoor.json';
import { centroid } from '../../../systems/geometry-utils';
import { insideInterior } from '../../../systems/interior';
import { loadedCampus } from '../../../world/campus';
import { interiorLayouts } from '../../../world/interiors';
import { createNpcSim } from '../../../world/npc-world';
import type { Vec3 } from '../../types';
import { ground } from '../routes';
import { builtMeshes, Roofs } from './roofs';
import { builtCampus } from './roofs-fixture';
import { insideBuilding } from './van';
import { newDash, RECOVER_S, stepDash, TURNS } from './rules';

// The owner's words: the umbrella recovers when one goes inside a block or
// stands under a roof. Asked here for every block and every roof there is, with
// the finished models of the campus from above.

const { campus } = loadedCampus,
  layouts = interiorLayouts(campus);
let roofs: Roofs, query: NavMeshQuery;
beforeAll(async () => {
  await init();
  query = createNpcSim(
    importNavMesh(
      new Uint8Array(
        readFileSync(
          new URL('../../../../public/navmesh/campus.bin', import.meta.url),
        ),
      ),
    ).navMesh,
    campus,
  ).query;
  roofs = new Roofs(builtMeshes(await builtCampus()));
  let steps = 0;
  while (!roofs.ready) {
    roofs.step();
    steps += 1;
  }
  console.info('steps', steps, 'numbers', roofs.size);
}, 120_000);

/** Seconds until a turned umbrella is whole for somebody who stands there; undefined: never. */
function whole(roofed: number, cover = roofed): number | undefined {
  const d = { ...newDash(), over: true, toTurn: TURNS, strain: 1 };
  for (let t = 0; t < 6; t += 1 / 60) {
    if (!d.over) return t;
    stepDash(d, 1 / 60, {
      cover,
      roofed,
      rain: 1,
      speed: 0,
      turning: 0,
      puddle: 0,
      smooth: true,
      gust: 0,
      tight: false,
    });
  }
  return undefined;
}

describe('in every block', () => {
  test.each(layouts.map((l) => [l.buildingId, l] as const))(
    'block %s: every room, the hall and every door',
    (_, l) => {
      const { origin, u, v } = l.frame;
      const world = (a: number, b: number): [number, number] => [
        origin[0] + u[0] * a + v[0] * b,
        origin[1] + u[1] * a + v[1] * b,
      ];
      const middle = (r: { u0: number; u1: number; v0: number; v1: number }) =>
        world((r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2);
      const spots = [
        ...l.floors.flatMap((f) => f.rooms.map((r) => middle(r.rect))),
        middle(l.hall),
        ...l.doors.map((d) => middle(d.vestibule)),
      ];
      expect(spots.length).toBeGreaterThan(2);
      for (const at of spots) {
        expect(insideInterior(l, at), `${at}`).toBe(true);
        expect(whole(insideInterior(l, at) ? 1 : 0)).toBeCloseTo(RECOVER_S, 1);
      }
    },
  );
});

const at = (x: number, z: number) => ground(query, [x, 0, z], 0.4);
const inBlock = (x: number, z: number) =>
  layouts.some((l) => insideInterior(l, [x, z]));
/** What the game asks: in a block, or something built overhead? */
const roofed = (p: Vec3) => (inBlock(p[0], p[2]) ? 1 : roofs.over(p));
/** The nearest place to stand where the umbrella comes back, and how far it is (m). */
function nearest(x: number, z: number, reach: number): number {
  let best = Infinity;
  for (let dx = -reach; dx <= reach; dx += 0.5)
    for (let dz = -reach; dz <= reach; dz += 0.5) {
      const p = at(x + dx, z + dz);
      if (p && whole(roofed(p)) !== undefined)
        best = Math.min(best, Math.hypot(dx, dz));
    }
  return best;
}

describe('under every roof', () => {
  const doors = campus.buildings.flatMap((b) =>
    b.entries.flatMap((e) =>
      e.position ? [[`${b.id}/${e.id}`, e.position] as const] : [],
    ),
  );
  test.each(doors)('at the door %s, before one is inside', (_, [x, z]) => {
    expect(nearest(x, z, 2.5)).toBeLessThan(2.5);
  });
  test.each(
    Object.entries(blocksJson.blocks).flatMap(([id, b]) =>
      (b.canopies as { a: number[]; b: number[] }[]).map(
        (c, i) =>
          [
            `${id} ${i}`,
            (c.a[0]! + c.b[0]!) / 2,
            (c.a[1]! + c.b[1]!) / 2,
          ] as const,
      ),
    ),
  )('under the covered way of block %s', (_, x, z) => {
    expect(nearest(x, z, 1)).toBeLessThan(1);
  });
  test.each(['juice-corner', 'tuck-shop', 'new-cafe', 'bike-parking'])(
    'at %s',
    (id) => {
      const [x, z] = centroid(campus.areas.find((a) => a.id === id)!.polygon!);
      expect(nearest(x, z, 5)).toBeLessThan(5);
    },
  );
  test('everywhere on the campus where something is built overhead', () => {
    let under = 0,
      open = 0;
    for (let x = -90; x < 180; x += 1)
      for (let z = -45; z < 245; z += 1) {
        const p = at(x, z);
        if (!p || inBlock(x, z)) continue;
        const share = roofs.over(p),
          t = whole(share);
        if (share >= 0.85) {
          under += 1;
          expect(t, `${p}`).toBeCloseTo(RECOVER_S, 1);
        } else {
          open += 1;
          expect(t, `${p}`).toBeUndefined();
        }
      }
    console.info('square metres under roofs', under, 'in the open', open);
    expect(under).toBeGreaterThan(1500);
    expect(open).toBeGreaterThan(under * 5);
  }, 120_000);
});

describe('where it must not come back', () => {
  test('beside the trunk of a tree, unless a roof is there as well', () => {
    let alone = 0;
    for (const [x, z] of outdoorJson.trunks as number[][]) {
      const p = at(x! + 0.9, z!);
      if (!p || inBlock(p[0], p[2])) continue;
      // Dry under the leaves, and still nothing happens.
      if (whole(roofs.over(p), 1) === undefined) alone += 1;
    }
    console.info('trees that stand alone', alone);
    expect(alone).toBeGreaterThan(150);
  });
  test('plants in the scene are never asked', () => {
    const scene = new Group(),
      roof = () => new Mesh(new BoxGeometry(6, 0.1, 6).translate(0, 4, 0));
    const plants = new Group(),
      part = new Group();
    plants.name = 'plants';
    plants.add(roof());
    part.name = 'part:north';
    part.add(roof());
    const over = () => {
      const r = new Roofs(builtMeshes(scene));
      while (!r.ready) r.step();
      return [r.over([0, 0, 0]), r.over([0, 3, 0]), r.over([4.1, 0, 0])];
    };
    scene.add(plants);
    expect(over()).toEqual([0, 0, 0]);
    scene.add(part);
    // Under it, with the head above it, and a metre beside it.
    expect(over()).toEqual([1, 0, 0]);
  });
  test('a metre before the walls of the blocks there is mostly open sky', () => {
    let open = 0,
      all = 0;
    for (const b of campus.buildings) {
      const f = b.footprint!;
      f.forEach((p, i) => {
        const q = f[(i + 1) % f.length]!,
          long = Math.hypot(q[0] - p[0], q[1] - p[1]);
        for (let d = 1; d < long - 1; d += 2)
          for (const side of [-1, 1]) {
            const x = p[0] + ((q[0] - p[0]) * d - side * (q[1] - p[1])) / long,
              z = p[1] + ((q[1] - p[1]) * d + side * (q[0] - p[0])) / long,
              stand = at(x, z);
            if (!stand || insideBuilding(campus, x, z)) continue;
            all += 1;
            if (whole(roofed(stand)) === undefined) open += 1;
          }
      });
    }
    console.info('before walls', all, 'open', open);
    expect(all).toBeGreaterThan(100);
    expect(open / all).toBeGreaterThan(0.6);
  });
});
