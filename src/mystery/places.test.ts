import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import { importNavMesh, init, NavMeshQuery } from 'recast-navigation';
import { loadedCampus } from '../world/campus';
import { campusPhysics, interiorLayouts } from '../world/interiors';
import { signLetter } from '../world/signs';
import { campusFixtures } from '../systems/fixtures';
import { roomAt } from '../systems/interior';
import { pointInPolygon } from '../systems/campus-geometry';
import { isFurnitureId } from '../systems/furniture-colliders';
import type { BoxCollider } from '../systems/furniture-colliders';
import { createPhysicsWorld, initRapier } from '../systems/physics';
import type { Rapier, World } from '../systems/physics';
import { FOCUS_HEIGHT, pickFocus, REACH, VERB } from '../systems/interaction';
import type { Interactable } from '../systems/interaction';
import { BOXES, CASES, CAT, CLUES, ITEMS, STORY } from './data';
import { lookHeight, spotAt, whereIsAt } from './spots';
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

test('every clue and box has its picture', () => {
  for (const { id } of [...CLUES, ...BOXES])
    expect(existsSync(`public/mystery/photos/${id}.webp`), id).toBe(true);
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
    const places = [0.7, 1.2, 1.7, 2].flatMap((r) =>
      Array.from({ length: 16 }, (_, i) => [
        x + Math.cos((i * Math.PI) / 8) * r,
        z + Math.sin((i * Math.PI) / 8) * r,
      ]),
    );
    const usable = places.some(([px, pz]) => {
      const feet = standing(px!, pz!);
      if (!feet || Math.hypot(feet.x - x, feet.z - z) > REACH) return false;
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
    // What lies on a bench or shelf is inside its rough box.
    if (p.person || y - spot.floor > 0.1) return;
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

/** What E could mean beside a thing: the thing itself, and all to sit at or ask. */
const rivals = (): Interactable[] => [
  ...campusFixtures(campus, layouts).map((f): Interactable => ({
    id: f.id,
    type: 'fixture',
    position: f.position,
    height: FOCUS_HEIGHT[f.kind],
    label: f.kind,
    verb: VERB[f.kind],
  })),
  ...ITEMS.map((i): Interactable => {
    const spot = spotAt(i.at);
    return {
      id: i.id,
      type: 'actor',
      position: [spot.position[0], spot.floor, spot.position[2]],
      height: lookHeight(spot),
      label: i.name,
      verb: 'Pick up',
    };
  }),
];

/** Places on foot around a thing where a whole body fits and E means the thing. */
function stands(id: string, at: At, around: Interactable[]) {
  const spot = spotAt(at),
    [x, , z] = spot.position,
    from = query.findClosestPoint({ x: gate[0]!, y: 0, z: gate[1]! + 6 }),
    body = new R.Capsule(0.55, 0.25),
    level = { x: 0, y: 0, z: 0, w: 1 };
  const good: [number, number, number][] = [];
  for (const far of [1, 1.3, 1.6, 1.9])
    for (let i = 0; i < 16; i += 1) {
      const a = (i * Math.PI) / 8,
        px = x + Math.cos(a) * far,
        pz = z + Math.sin(a) * far;
      const near = query.findClosestPoint(
        { x: px, y: spot.floor + 0.1, z: pz },
        { halfExtents: { x: 0.3, y: 0.8, z: 0.3 } },
      );
      if (!near.success) continue;
      const p = near.point;
      if (Math.hypot(p.x - px, p.z - pz) > 0.25) continue;
      const end = query
        .computePath(from.point, p, {
          maxPathPolys: 4096,
          maxStraightPathPoints: 4096,
        })
        .path.at(-1);
      if (!end || Math.hypot(end.x - p.x, end.z - p.z) > 0.3) continue;
      const middle = { x: p.x, y: spot.floor + 1, z: p.z };
      if (full.intersectionWithShape(middle, level, body)) continue;
      const eye = { x: p.x, y: spot.floor + 1.5, z: p.z };
      const focus = pickFocus(
        [p.x, spot.floor, p.z],
        Math.atan2(p.x - x, p.z - z),
        around,
        (c) => {
          const to = {
              x: c.position[0] - eye.x,
              y: c.position[1] + c.height - eye.y,
              z: c.position[2] - eye.z,
            },
            d = Math.hypot(to.x, to.y, to.z);
          const hit = world.castRay(
            new R.Ray(eye, { x: to.x / d, y: to.y / d, z: to.z / d }),
            d,
            true,
          );
          return Boolean(hit && hit.timeOfImpact < d - 0.35);
        },
      );
      if (focus?.id === id) good.push([p.x, spot.floor, p.z]);
    }
  return good;
}

describe.each(ITEMS.map((i) => [i.id, i] as const))('thing %s', (id, item) => {
  test('E beside it means the thing, from several places on foot', () => {
    const spot = spotAt(item.at);
    const around = rivals().filter(
      (c) =>
        Math.hypot(
          c.position[0] - spot.position[0],
          c.position[2] - spot.position[2],
        ) < 6,
    );
    expect(stands(id, item.at, around).length).toBeGreaterThanOrEqual(3);
  });

  test('is told by its name, its whisper and its story, at the right block', () => {
    expect(item.name.length).toBeGreaterThan(3);
    expect(item.whisper.length).toBeGreaterThan(15);
    expect(item.story.length).toBeGreaterThan(40);
    const spot = spotAt(item.at);
    // The words name the letter on the real sign of the block.
    const block = /^Block ([A-F])/.exec(item.area)?.[1];
    expect(Boolean(block)).toBe(item.area.startsWith('Block'));
    if (block) expect(signLetter(spot.buildingId!)).toBe(block);
    if (item.area.includes('first floor'))
      expect(whereIsAt(item.at)).toContain('first floor');
  });
});
