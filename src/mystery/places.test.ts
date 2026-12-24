import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import { importNavMesh, init, NavMeshQuery } from 'recast-navigation';
import { loadedCampus } from '../world/campus';
import { campusPhysics, interiorLayouts } from '../world/interiors';
import { campusFixtures } from '../systems/fixtures';
import { roomAt } from '../systems/interior';
import { pointInPolygon } from '../systems/campus-geometry';
import { isFurnitureId } from '../systems/furniture-colliders';
import type { BoxCollider } from '../systems/furniture-colliders';
import { createPhysicsWorld, initRapier } from '../systems/physics';
import type { Rapier, World } from '../systems/physics';
import { REACH } from '../systems/interaction';
import { BOXES, CASES, CAT, CLUES, ITEMS, STORY } from './data';
import { lookHeight, spotAt } from './spots';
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
let R: Rapier, world: World, full: World;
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
  // The same campus with its furniture, which the game puts in floor by floor.
  full = createPhysicsWorld(R, physics.colliders, {
    groundCenter: [0, 0],
    groundHalfSize: 400,
    groundHoles: physics.groundHoles,
  });
  for (const c of physics.colliders) {
    if (c.kind !== 'box' || !isFurnitureId(c.id)) continue;
    const { center, halfExtents, rotationY = 0 }: BoxCollider = c;
    full.createCollider(
      R.ColliderDesc.cuboid(...halfExtents)
        .setTranslation(...center)
        .setRotation({
          x: 0,
          y: Math.sin(rotationY / 2),
          z: 0,
          w: Math.cos(rotationY / 2),
        }),
    );
  }
  full.step();
}, 60_000);

test('every clue and box has its blurred picture', () => {
  for (const { id } of [...CLUES, ...BOXES])
    expect(existsSync(`public/mystery/hints/${id}.webp`), id).toBe(true);
});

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
    // Still in the room of the thing it hangs on, not behind its wall.
    const home = layouts.find((l) => l.buildingId === spot.buildingId);
    if (home)
      expect(roomAt(home, [x, z], spot.floorId!)?.spaceId).toBe(spot.spaceId);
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

  test('can be reached on foot from Gate-5, and used from there', () => {
    const spot = spotAt(p.at),
      [x, , z] = spot.position;
    const from = query.findClosestPoint({ x: gate[0]!, y: 0, z: gate[1]! + 6 });
    /** A free place to stand at (px, pz) that one can walk to. */
    const standing = (px: number, pz: number) => {
      const near = query.findClosestPoint(
        { x: px, y: spot.floor + 0.1, z: pz },
        { halfExtents: { x: 0.4, y: 0.8, z: 0.4 } },
      );
      if (
        !near.success ||
        Math.hypot(near.point.x - px, near.point.z - pz) > 0.35
      )
        return undefined;
      const end = query
        .computePath(from.point, near.point, {
          maxPathPolys: 4096,
          maxStraightPathPoints: 4096,
        })
        .path.at(-1);
      return end && Math.hypot(end.x - near.point.x, end.z - near.point.z) < 0.3
        ? near.point
        : undefined;
    };
    const clue = CLUES.find((c) => c.id === p.id);
    if (clue?.do === 'circle') {
      // Nothing to use: the whole way around has to be free.
      for (let i = 0; i < 16; i += 1) {
        const a = (i * Math.PI) / 8;
        const free = [0.95, 0.85, 0.75, 0.65, 0.55].some((k) =>
          standing(
            x + Math.cos(a) * clue.radius! * k,
            z + Math.sin(a) * clue.radius! * k,
          ),
        );
        expect(free, `${i} of 16`).toBe(true);
      }
      return;
    }
    // Deeds without a key are done on the spot itself.
    const onSpot = clue?.do === 'look' || clue?.do === 'still';
    const places = (onSpot ? [0, 0.5, 0.9] : [0.7, 1.2, 1.7, 2]).flatMap((r) =>
      Array.from({ length: 16 }, (_, i) => [
        x + Math.cos((i * Math.PI) / 8) * r,
        z + Math.sin((i * Math.PI) / 8) * r,
      ]),
    );
    const usable = places.some(([px, pz]) => {
      const feet = standing(px!, pz!);
      if (!feet || Math.hypot(feet.x - x, feet.z - z) > REACH) return false;
      if (onSpot) return true;
      // The same look as in the game: eyes at 1.5 m, only walls in the way.
      const to = {
          x: x - feet.x,
          // People are looked in the face, things where they lie.
          y: p.person ? 0 : lookHeight(spot) - 1.5,
          z: z - feet.z,
        },
        d = Math.hypot(to.x, to.y, to.z);
      const hit = world.castRay(
        new R.Ray(
          { x: feet.x, y: spot.floor + 1.5, z: feet.z },
          { x: to.x / d, y: to.y / d, z: to.z / d },
        ),
        d,
        true,
      );
      return !hit || hit.timeOfImpact > d - 0.35;
    });
    expect(usable).toBe(true);
  });

  test('is not stuck in a wall or in furniture', () => {
    const spot = spotAt(p.at),
      [x, y, z] = spot.position;
    const clue = CLUES.find((c) => c.id === p.id);
    // What lies on a bench or shelf is inside its rough box; rings go round things.
    if (p.person || y - spot.floor > 0.1 || clue?.do === 'circle') return;
    let seen = 0;
    for (const far of [1.1, 1.5, 1.9])
      for (let i = 0; i < 16; i += 1) {
        const a = (i * Math.PI) / 8;
        const near = query.findClosestPoint(
          {
            x: x + Math.cos(a) * far,
            y: spot.floor + 0.1,
            z: z + Math.sin(a) * far,
          },
          { halfExtents: { x: 0.2, y: 0.6, z: 0.2 } },
        );
        if (!near.success) continue;
        const eye = { ...near.point, y: near.point.y + 1.6 };
        const to = { x: x - eye.x, y: y + 0.1 - eye.y, z: z - eye.z },
          d = Math.hypot(to.x, to.y, to.z);
        const hit = full.castRay(
          new R.Ray(eye, { x: to.x / d, y: to.y / d, z: to.z / d }),
          d,
          true,
        );
        if (!hit || hit.timeOfImpact > d - 0.12) seen += 1;
      }
    expect(seen).toBeGreaterThanOrEqual(8);
  });
});
