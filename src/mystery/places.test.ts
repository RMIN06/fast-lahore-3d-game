import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import { importNavMesh, init, NavMeshQuery } from 'recast-navigation';
import { loadedCampus } from '../world/campus';
import { campusPhysics, interiorLayouts } from '../world/interiors';
import { campusFixtures } from '../systems/fixtures';
import { pointInPolygon } from '../systems/campus-geometry';
import { isFurnitureId } from '../systems/furniture-colliders';
import { createPhysicsWorld, initRapier } from '../systems/physics';
import type { Rapier, World } from '../systems/physics';
import { REACH } from '../systems/interaction';
import { BOXES, CASES, CAT, CLUES, ITEMS, STORY } from './data';
import { spotAt } from './spots';
import type { At } from './schema';

const { campus } = loadedCampus;
const layouts = interiorLayouts(campus);
type Place = { id: string; at: At; person?: true };
const all: Place[] = [
  ...CLUES,
  ...BOXES,
  ...ITEMS,
  ...CAT.places.map((p) => ({ ...p, id: `cat-${p.id}` })),
  ...STORY.helpers.map((h) => ({ ...h, person: true as const })),
  ...CASES.flatMap((c) => [
    ...c.facts,
    ...c.suspects.map((s) => ({ ...s, person: true as const })),
  ]),
];
/** Rooms nobody should have to search. */
const CLOSED =
  /wash|prayer|masjid|kitchen|faculty|staff|head|girlscommon|medical/i;

let query: NavMeshQuery;
let R: Rapier, world: World;
const gate = campus.gates.find((g) => g.id === 'G5')?.position ?? [0, 0];

beforeAll(async () => {
  await init();
  const { navMesh } = importNavMesh(
    new Uint8Array(readFileSync('public/navmesh/campus.bin')),
  );
  query = new NavMeshQuery(navMesh, { maxNodes: 65535 });
  R = await initRapier();
  const physics = campusPhysics(campus);
  world = createPhysicsWorld(
    R,
    // Walls and trunks; tables and shelves do not hide what lies on them.
    physics.colliders.filter((c) => !isFurnitureId(c.id)),
    {
      groundCenter: [0, 0],
      groundHalfSize: 400,
      groundHoles: physics.groundHoles,
    },
  );
  world.step();
}, 60_000);

test('ids are unique', () => {
  expect(new Set(all.map((p) => p.id)).size).toBe(all.length);
  expect(CLUES.length).toBeGreaterThanOrEqual(48);
  expect(ITEMS).toHaveLength(20);
});

describe.each(all.map((p) => [p.id, p] as const))('%s', (_, p) => {
  test('stands in a place where anybody may search', () => {
    const spot = spotAt(p.at),
      [x, y, z] = spot.position;
    expect(pointInPolygon([x, z], campus.boundary.polygon!)).toBe(true);
    expect(spot.spaceId ?? '').not.toMatch(CLOSED);
    const kind = campus.buildings
      .flatMap((b) => b.floors ?? [])
      .flatMap((f) => f.spaces)
      .find((s) => s.id === spot.spaceId)?.kind;
    expect(kind ?? '').not.toMatch(/washroom|prayer/);
    for (const area of campus.areas)
      if (area.polygon && ['prayer', 'masjid'].includes(area.kind))
        expect(pointInPolygon([x, z], area.polygon), area.id).toBe(false);
    for (const f of campusFixtures(campus, layouts))
      if (f.kind === 'prayer' && Math.abs(f.position[1] - y) < 2.5)
        expect(
          Math.hypot(f.position[0] - x, f.position[2] - z),
          f.id,
        ).toBeGreaterThan(4);
  });

  test('can be reached on foot from Gate-5, and is seen from there', () => {
    const spot = spotAt(p.at),
      [x, y, z] = spot.position;
    const near = query.findClosestPoint(
      { x, y: spot.floor + 0.1, z },
      { halfExtents: { x: 1.9, y: 1, z: 1.9 } },
    );
    expect(near.success).toBe(true);
    const away = Math.hypot(near.point.x - x, near.point.z - z);
    expect(away).toBeLessThan(p.person ? 1 : REACH - 0.4);
    const from = query.findClosestPoint({ x: gate[0]!, y: 0, z: gate[1]! + 6 });
    const { path } = query.computePath(from.point, near.point, {
      maxPathPolys: 4096,
      maxStraightPathPoints: 4096,
    });
    const end = path.at(-1)!;
    expect(Math.hypot(end.x - near.point.x, end.z - near.point.z)).toBeLessThan(
      1.5,
    );
    // Nothing solid between the eyes and the thing.
    const eye = { x: near.point.x, y: spot.floor + 1.5, z: near.point.z },
      to = { x: x - eye.x, y: y + 0.12 - eye.y, z: z - eye.z },
      d = Math.hypot(to.x, to.y, to.z);
    const hit = world.castRay(
      new R.Ray(eye, { x: to.x / d, y: to.y / d, z: to.z / d }),
      d,
      true,
    );
    expect(!hit || hit.timeOfImpact > d - 0.35).toBe(true);
  });
});
