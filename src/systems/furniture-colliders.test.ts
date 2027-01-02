import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import { loadCampus } from '../world/campus-loader';
import { campusPhysics, interiorLayouts } from '../world/interiors';
import {
  campusFixtures,
  campusFurniture,
  gamesTables,
  SEATING,
} from './fixtures';
import type { Fixture } from './fixtures';
import {
  freeFeet,
  furnitureColliders,
  lockerColliders,
  FurnitureSwitch,
  INSET,
  isFurnitureId,
  PAST_FURNITURE,
  SOLID,
} from './furniture-colliders';
import type { BoxCollider } from './furniture-colliders';
import { raze } from '../state/razed';
import { FOCUS_HEIGHT, REACH } from './interaction';
import { interiorColliders, toLocal, toWorld } from './interior';
import type { FloorLayout, InteriorLayout, RoomLayout } from './interior';
import { navMeshInput } from './navmesh';
import { createPhysicsWorld, initRapier } from './physics';
import type { Rapier, World } from './physics';
import { DEFAULT_PLAYER, PlayerController } from './player-controller';
import type { Vec3 } from './player-controller';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const layouts = interiorLayouts(campus);
const items = campusFurniture(campus, layouts);
const boxes = [...furnitureColliders(items), ...lockerColliders(layouts)];
const fixtures = campusFixtures(campus, layouts);
const physics = campusPhysics(campus);

let R: Rapier;
let world: World;
let player: PlayerController;
/** With a registry, as in the game: without one the building shells are left out. */
const build = () =>
  createPhysicsWorld(
    R,
    physics.colliders,
    {
      groundCenter: [0, 0],
      groundHalfSize: 400,
      groundHoles: physics.groundHoles,
    },
    new Map(),
  );
beforeAll(async () => {
  R = await initRapier();
  const started = performance.now();
  world = build();
  furniture = new FurnitureSwitch(R, world, physics.colliders, layouts);
  player = new PlayerController(R, world, [0, 0, 0]);
  console.log(
    `${boxes.length} furniture boxes, ${physics.colliders.length} colliders, world in ${(performance.now() - started).toFixed(0)} ms`,
  );
}, 120_000);

/** Distance from a floor point to a box seen from above; below 0 inside. */
function gap(c: BoxCollider, x: number, z: number) {
  const dx = x - c.center[0],
    dz = z - c.center[2],
    cos = Math.cos(c.rotationY),
    sin = Math.sin(c.rotationY);
  const a = Math.abs(dx * cos - dz * sin) - c.halfExtents[0],
    b = Math.abs(dx * sin + dz * cos) - c.halfExtents[2];
  return (
    Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0)
  );
}

// ---- Which floor squares a person can walk to, seen from above ----

const CELL = 0.1;
/** Body radius, the controller's skin and a little air. */
const BODY = DEFAULT_PLAYER.radius + 0.03;

interface Ways {
  layout: InteriorLayout;
  floor: FloorLayout;
  /** Previous square on the way from the stairs; -1 = no way there. */
  from: Int32Array;
  columns: number;
  at: (i: number) => [number, number];
  index: (x: number, z: number) => number;
}

/** Flood fill of one floor from both stair landings, round walls and furniture. */
function explore(
  layout: InteriorLayout,
  floor: FloorLayout,
  furniture: boolean,
): Ways {
  const { interior: r, frame, shaft } = layout;
  const columns = Math.ceil((r.u1 - r.u0) / CELL) + 1,
    rows = Math.ceil((r.v1 - r.v0) / CELL) + 1;
  const open = new Uint8Array(columns * rows);
  const cells = (
    u0: number,
    u1: number,
    v0: number,
    v1: number,
    visit: (i: number, u: number, v: number) => void,
  ) => {
    for (
      let b = Math.max(0, Math.ceil((v0 - r.v0) / CELL));
      b < rows && r.v0 + b * CELL <= v1;
      b += 1
    )
      for (
        let a = Math.max(0, Math.ceil((u0 - r.u0) / CELL));
        a < columns && r.u0 + a * CELL <= u1;
        a += 1
      )
        visit(b * columns + a, r.u0 + a * CELL, r.v0 + b * CELL);
  };
  for (const s of layout.slabs)
    if (Math.abs(s.top - floor.base) < 0.05)
      cells(s.rect.u0, s.rect.u1, s.rect.v0, s.rect.v1, (i) => (open[i] = 1));
  const solid = [
    ...interiorColliders(layout).filter((c) => !c.id.startsWith('door:')),
    ...(furniture
      ? boxes.filter(
          (b) => Math.abs(b.center[1] - b.halfExtents[1] - floor.base) < 0.05,
        )
      : []),
  ] as BoxCollider[];
  for (const c of solid) {
    if (c.tiltZ) continue;
    // Only what stands between knee and head.
    if (c.center[1] + c.halfExtents[1] < floor.base + 0.35) continue;
    if (c.center[1] - c.halfExtents[1] > floor.base + 1.7) continue;
    const [u, v] = toLocal(frame, [c.center[0], c.center[2]]);
    // Half size along u and v (walls are long, so a circle would cost too much).
    const cos = Math.cos(c.rotationY),
      sin = Math.sin(c.rotationY),
      [hx, , hz] = c.halfExtents;
    const along = ([x, z]: readonly [number, number]) =>
      Math.abs(cos * x - sin * z) * hx +
      Math.abs(sin * x + cos * z) * hz +
      BODY;
    const du = along(frame.u),
      dv = along(frame.v);
    cells(u - du, u + du, v - dv, v + dv, (i, a, b) => {
      if (!open[i]) return;
      const [x, z] = toWorld(frame, a, b);
      if (gap(c, x, z) < BODY) open[i] = 0;
    });
  }
  // Stairs in the middle of a wide corridor go up from this floor: nobody walks through them or their posts.
  for (const f of layout.middle ?? [])
    if (Math.abs(f.y0 - floor.base) < 0.05)
      cells(
        Math.min(f.from[0], f.to[0]) - 0.25 - BODY,
        Math.max(f.from[0], f.to[0]) + 0.25 + BODY,
        f.from[1] - f.width / 2 - 0.12 - BODY,
        f.from[1] + f.width / 2 + 0.12 + BODY,
        (i) => (open[i] = 0),
      );
  const from = new Int32Array(columns * rows).fill(-1);
  const at = (i: number) =>
    toWorld(
      frame,
      r.u0 + (i % columns) * CELL,
      r.v0 + Math.floor(i / columns) * CELL,
    ) as [number, number];
  const index = (x: number, z: number) => {
    const [u, v] = toLocal(frame, [x, z]);
    const a = Math.round((u - r.u0) / CELL),
      b = Math.round((v - r.v0) / CELL);
    return a < 0 || b < 0 || a >= columns || b >= rows ? -1 : b * columns + a;
  };
  const queue: number[] = [];
  for (const u of [shaft.u0 - 1, shaft.u1 + 1]) {
    const i = index(...(toWorld(frame, u, layout.lane) as [number, number]));
    if (i < 0 || !open[i] || from[i] !== -1) continue;
    from[i] = i;
    queue.push(i);
  }
  for (let q = 0; q < queue.length; q += 1) {
    const i = queue[q]!,
      a = i % columns;
    for (const [da, db] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const j = i + da + db * columns;
      if (a + da < 0 || a + da >= columns || j < 0 || j >= open.length)
        continue;
      if (!open[j] || from[j] !== -1) continue;
      from[j] = i;
      queue.push(j);
    }
  }
  return { layout, floor, from, columns, at, index };
}

/** Nearest square to a point that can be walked to, within `reach` metres. */
function nearest(w: Ways, x: number, z: number, reach: number) {
  const n = Math.ceil(reach / CELL),
    mid = w.index(x, z);
  let best: { i: number; d: number } | undefined;
  if (mid < 0) return best;
  for (let b = -n; b <= n; b += 1)
    for (let a = -n; a <= n; a += 1) {
      const i = mid + a + b * w.columns;
      if (i < 0 || i >= w.from.length || w.from[i] === -1) continue;
      if (best && Math.hypot(a, b) * CELL > best.d + CELL) continue;
      const p = w.at(i),
        d = Math.hypot(p[0] - x, p[1] - z);
      if (d <= reach && (!best || d < best.d)) best = { i, d };
    }
  return best;
}

/** Can the player pick this fixture from here? The same ray as PlayerRig. */
function sees([x, z]: [number, number], f: Fixture) {
  const eye = { x, y: f.position[1] + 1.5, z };
  const to = {
    x: f.position[0] - x,
    y: FOCUS_HEIGHT[f.kind] - 1.5,
    z: f.position[2] - z,
  };
  const d = Math.hypot(to.x, to.y, to.z);
  const ray = new R.Ray(eye, { x: to.x / d, y: to.y / d, z: to.z / d });
  const hit = world.castRay(
    ray,
    d,
    true,
    undefined,
    PAST_FURNITURE,
    player.collider,
  );
  return !hit || hit.timeOfImpact >= d - 0.35;
}

const floors = layouts.flatMap((layout) =>
  layout.floors.map((floor) => ({ layout, floor })),
);
let ways: Ways[] | undefined;
const allWays = () =>
  (ways ??= floors.map(({ layout, floor }) => explore(layout, floor, true)));
const waysOf = (f: { buildingId?: string; floorId?: string }) =>
  allWays().find(
    (w) =>
      w.layout.buildingId === f.buildingId && w.floor.floorId === f.floorId,
  )!;
const inRoom = (f: Fixture) => f.spaceId !== undefined && f.kind !== 'door';

/** As in the game: only the furniture of the floor the player is on. */
let furniture: FurnitureSwitch;
function goTo(feet: Vec3) {
  furniture.update(feet);
  player.teleport(feet);
}

const step = (yaw: number, sprint = false) =>
  player.step(1 / 60, { forward: 1, right: 0, sprint, jump: false, yaw });

describe('furniture boxes', () => {
  test('fit inside their models (public/world/furniture.glb)', () => {
    const file = readFileSync(
      new URL('../../public/world/furniture.glb', import.meta.url),
    );
    const gltf = JSON.parse(
      file.subarray(20, 20 + file.readUInt32LE(12)).toString(),
    ) as {
      nodes: { name: string; mesh?: number; children?: number[] }[];
      meshes: { primitives: { attributes: { POSITION: number } }[] }[];
      accessors: { min: number[]; max: number[] }[];
    };
    for (const [model, [width, front, back]] of Object.entries(SOLID)) {
      const lo = [9, 9, 9],
        hi = [-9, -9, -9];
      const visit = (n: (typeof gltf.nodes)[number]) => {
        for (const p of n.mesh === undefined
          ? []
          : gltf.meshes[n.mesh]!.primitives) {
          const a = gltf.accessors[p.attributes.POSITION]!;
          for (const k of [0, 1, 2]) {
            lo[k] = Math.min(lo[k]!, a.min[k]!);
            hi[k] = Math.max(hi[k]!, a.max[k]!);
          }
        }
        n.children?.forEach((c) => visit(gltf.nodes[c]!));
      };
      const node = gltf.nodes.find((n) => n.name === model);
      if (!node) {
        // Vehicles come from vehicles.glb.
        expect(model).toMatch(/^(car_.+|bike)$/);
        continue;
      }
      visit(node);
      expect(width / 2 - INSET, model).toBeLessThanOrEqual(hi[0]!);
      expect(-width / 2 + INSET, model).toBeGreaterThanOrEqual(lo[0]!);
      expect(front + INSET, model).toBeGreaterThanOrEqual(lo[2]!);
      expect(back - INSET, model).toBeLessThanOrEqual(hi[2]!);
    }
  });

  test('are in the player physics but not in the navmesh input', () => {
    const own = physics.colliders.filter((c) => isFurnitureId(c.id));
    expect(own).toHaveLength(boxes.length);
    expect(new Set(own.map((c) => c.id)).size).toBe(boxes.length);
    const without = physics.colliders.filter((c) => !isFurnitureId(c.id));
    const a = navMeshInput(campus, physics.colliders, physics.groundHoles),
      b = navMeshInput(campus, without, physics.groundHoles);
    expect(a.indices.length).toBe(b.indices.length);
    expect(a.positions.length).toBe(b.positions.length);
  });

  test('chairs, stools, bins and plants stay without a box', () => {
    // The long wooden boxes with plants are walls one walks round.
    for (const model of Object.keys(SOLID).filter(
      (m) => !/^plant_.*_box$/.test(m),
    ))
      expect(model).not.toMatch(/chair|stool|bin_|plant/);
  });
});

describe('every room stays usable', { timeout: 300_000 }, () => {
  test('all rooms, main doors and fixtures can be reached on foot', () => {
    const lost: string[] = [];
    let count = 0,
      worst = { d: 0, id: '' };
    for (const { layout, floor } of floors) {
      const w = waysOf({
        buildingId: layout.buildingId,
        floorId: floor.floorId,
      });
      if (floor.level === 0)
        for (const door of layout.doors) {
          const v = door.vestibule;
          const [x, z] = toWorld(
            layout.frame,
            Math.min(
              Math.max((v.u0 + v.u1) / 2, layout.interior.u0 + 0.6),
              layout.interior.u1 - 0.6,
            ),
            Math.min(
              Math.max((v.v0 + v.v1) / 2, layout.interior.v0 + 0.6),
              layout.interior.v1 - 0.6,
            ),
          );
          if (!nearest(w, x, z, 0.3))
            lost.push(`${layout.buildingId} door ${door.id}`);
        }
      for (const room of floor.rooms) {
        const inside = toWorld(
          layout.frame,
          room.door.u - room.doorFacing.u * 0.6,
          room.door.v - room.doorFacing.v * 0.6,
        );
        if (!nearest(w, inside[0], inside[1], 0.3))
          lost.push(`${room.spaceId}: doorway`);
      }
      for (const f of fixtures) {
        if (f.buildingId !== layout.buildingId || f.floorId !== floor.floorId)
          continue;
        if (!inRoom(f)) continue;
        count += 1;
        const spot = nearest(w, f.position[0], f.position[2], REACH - 0.2);
        if (!spot || !sees(w.at(spot.i), f)) {
          lost.push(`${f.id}: ${spot ? 'behind a wall' : 'no way there'}`);
          continue;
        }
        if (spot.d > worst.d) worst = { d: spot.d, id: f.id };
      }
    }
    console.log(
      `${count} fixtures reachable except ${lost.length}; furthest stand ${worst.d.toFixed(2)} m from ${worst.id}`,
    );
    expect(lost).toEqual([]);
    expect(worst.d).toBeLessThan(1.1);
  });

  test('getting up from every seat ends on free, connected floor', () => {
    const stuck: string[] = [];
    let count = 0,
      moved = 0,
      far = 0;
    const seats = fixtures.filter((f) => inRoom(f) && SEATING.includes(f.kind));
    for (const f of seats) {
      goTo(f.position);
      const feet = freeFeet(
        R,
        world,
        f.position,
        f.yaw,
        DEFAULT_PLAYER,
        player.collider,
      );
      count += 1;
      const away = Math.hypot(feet[0] - f.position[0], feet[2] - f.position[2]);
      if (away) moved += 1;
      far = Math.max(far, away);
      const room = boxes.filter((b) => b.id.includes(`:${f.spaceId}:`));
      const inside = room.find(
        (b) => gap(b, feet[0], feet[2]) < DEFAULT_PLAYER.radius - 0.011,
      );
      if (inside) stuck.push(`${f.id}: in ${inside.id}`);
      else if (!nearest(waysOf(f), feet[0], feet[2], 0.25))
        stuck.push(`${f.id}: cut off`);
    }
    console.log(
      `${count} seats: ${moved} step aside to get up, at most ${far.toFixed(2)} m`,
    );
    expect(stuck).toEqual([]);
    // Board-game players wait 0.45 m behind their stool (minigames/board/seat.ts).
    for (const t of gamesTables(campus, layouts))
      for (const s of t.seats) {
        const x = s.position[0] + Math.sin(s.yaw) * 0.45,
          z = s.position[2] + Math.cos(s.yaw) * 0.45;
        for (const b of boxes)
          if (Math.abs(b.center[1] - s.position[1]) < 2)
            expect(gap(b, x, z), `${t.id} ${b.id}`).toBeGreaterThan(0.29);
      }
  });

  test('the real player walks from the stairs to the far side of every room', () => {
    const failed: string[] = [];
    let metres = 0,
      rooms = 0;
    for (const { layout, floor } of floors) {
      const w = waysOf({
        buildingId: layout.buildingId,
        floorId: floor.floorId,
      });
      const length = (i: number) => {
        let n = 0;
        for (let k = i; w.from[k] !== k; k = w.from[k]!) n += 1;
        return n;
      };
      const target = (room: RoomLayout) => {
        // The fixture that takes the longest walk, or the middle of the room.
        let best = { i: -1, n: -1 };
        for (const f of fixtures) {
          if (f.spaceId !== room.spaceId || !inRoom(f)) continue;
          const spot = nearest(w, f.position[0], f.position[2], REACH - 0.2);
          if (!spot) continue;
          const n = length(spot.i);
          if (n > best.n) best = { i: spot.i, n };
        }
        return best.i >= 0
          ? best.i
          : (nearest(w, room.anchor[0], room.anchor[2], 3)?.i ?? -1);
      };
      for (const room of floor.rooms) {
        rooms += 1;
        const end = target(room);
        if (end < 0) {
          failed.push(`${room.spaceId}: no way`);
          continue;
        }
        const path: number[] = [end];
        while (w.from[path[0]!] !== path[0]) path.unshift(w.from[path[0]!]!);
        metres += path.length * CELL;
        const [sx, sz] = w.at(path[0]!);
        goTo([sx, floor.base + 0.02, sz]);
        let k = 0,
          t = 0;
        const limit = (path.length * CELL) / 2.4 + 4;
        for (; t < limit && k < path.length; t += 1 / 60) {
          const [x, , z] = player.feet();
          const p = w.at(path[k]!);
          if (Math.hypot(p[0] - x, p[1] - z) < 0.12) {
            k =
              k === path.length - 1
                ? path.length
                : Math.min(k + 2, path.length - 1);
            continue;
          }
          step(Math.atan2(-(p[0] - x), -(p[1] - z)), true);
        }
        const [x, y, z] = player.feet();
        if (k < path.length || Math.abs(y - floor.base) > 0.1)
          failed.push(
            `${room.spaceId}: stopped at ${(k * CELL).toFixed(1)} of ${(path.length * CELL).toFixed(1)} m (${x.toFixed(1)}, ${y.toFixed(2)}, ${z.toFixed(1)})`,
          );
      }
    }
    console.log(`${rooms} rooms, ${metres.toFixed(0)} m walked`);
    expect(failed).toEqual([]);
  });

  test('no furniture stands where people use a shelf or counter', () => {
    const blocked: string[] = [];
    for (const f of fixtures) {
      if (!f.spaceId || (f.kind !== 'shelf' && f.kind !== 'counter')) continue;
      // Players and the task teleport stand one metre in front.
      const x = f.position[0] - Math.sin(f.yaw),
        z = f.position[2] - Math.cos(f.yaw);
      for (const b of boxes)
        if (
          Math.abs(b.center[1] - b.halfExtents[1] - f.position[1]) < 1.5 &&
          gap(b, x, z) < DEFAULT_PLAYER.radius
        )
          blocked.push(`${f.label}: ${b.id}`);
    }
    expect(blocked).toEqual([]);
  });

  test('nobody walks through a desk, shelf, counter, sofa or seat row', () => {
    const through: string[] = [];
    const tried = new Set<string>();
    for (const b of boxes) {
      const model = b.id.split(':')[4]!;
      if (tried.has(model)) continue;
      // Start in front of or behind the piece, where there is room to stand.
      for (const side of [-1, 1]) {
        const reach = b.halfExtents[2] + 0.45;
        const x = b.center[0] + Math.sin(b.rotationY) * reach * side,
          z = b.center[2] + Math.cos(b.rotationY) * reach * side;
        const y = b.center[1] - b.halfExtents[1];
        goTo([x, y + 0.02, z]);
        if (
          freeFeet(
            R,
            world,
            [x, y, z],
            0,
            DEFAULT_PLAYER,
            player.collider,
          )[0] !== x
        )
          continue;
        const w = allWays().find(
          (o) => Math.abs(o.floor.base - y) < 0.05 && nearest(o, x, z, 0.15),
        );
        if (!w) continue;
        tried.add(model);
        for (let t = 0; t < 90; t += 1)
          step(b.rotationY + (side < 0 ? Math.PI : 0), t > 45);
        const [px, py, pz] = player.feet();
        if (gap(b, px, pz) < DEFAULT_PLAYER.radius - 0.02 || py > y + 0.1)
          through.push(
            `${b.id} (${gap(b, px, pz).toFixed(2)} m, up ${(py - y).toFixed(2)})`,
          );
        break;
      }
    }
    console.log(`pushed against ${tried.size} kinds: ${[...tried].join(', ')}`);
    expect(through).toEqual([]);
    expect(tried.size).toBeGreaterThan(24);
  });
});

describe('only the furniture of the floor the player is on is there', () => {
  let small: World;
  let walker: PlayerController;
  let own: FurnitureSwitch;
  let bare = 0;
  beforeAll(() => {
    small = build();
    bare = small.colliders.len();
    own = new FurnitureSwitch(R, small, physics.colliders, layouts);
    walker = new PlayerController(R, small, [2, 0, 3.5]);
  });
  afterAll(() => small.free());
  /** Median time of a player step (ms). */
  const cost = () => {
    const times = Array.from({ length: 400 }, (_, i) => {
      const started = performance.now();
      walker.step(1 / 60, {
        forward: 1,
        right: 0,
        sprint: false,
        jump: false,
        yaw: i / 40,
      });
      return performance.now() - started;
    });
    return times.sort((a, b) => a - b)[200]!;
  };

  test('none outdoors, at the start and after leaving a building', () => {
    const none = physics.colliders.filter((c) => !isFurnitureId(c.id));
    expect(bare).toBe(none.length + 1); // and the ground
    own.update([2, 0, 3.5]); // Gate-5
    expect(own.count).toBe(0);
    own.update([...layouts[0]!.floors[0]!.rooms[0]!.anchor]);
    expect(own.count).toBeGreaterThan(0);
    own.update([2, 0, 3.5]);
    expect(own.count).toBe(0);
    expect(small.colliders.len()).toBe(bare + 1); // and the player
    console.log(`outdoors: player step ${cost().toFixed(2)} ms`);
  });

  test('none in the air over a block that a game has taken away', () => {
    const { buildingId, floors: all } = layouts[0]!,
      at: Vec3 = [...all[0]!.rooms[0]!.anchor];
    const back = raze(buildingId, []);
    own.update(at);
    expect(own.count).toBe(0);
    back();
    own.update(at);
    expect(own.count).toBeGreaterThan(0);
    own.update([2, 0, 3.5]);
  });

  test('indoors exactly the boxes of that floor, in every room', () => {
    let most = { n: 0, at: [0, 0, 0] as Vec3, id: '' };
    let slowest = 0;
    for (const { layout, floor } of floors) {
      const id = `${layout.buildingId}:${floor.floorId}`;
      const n = boxes.filter((b) => b.id.startsWith(`furniture:${id}:`)).length;
      for (const room of floor.rooms) {
        const started = performance.now();
        own.update([...room.anchor]);
        slowest = Math.max(slowest, performance.now() - started);
        expect(own.count, room.spaceId).toBe(n);
        expect(small.colliders.len()).toBe(bare + 1 + n);
      }
      if (n > most.n) most = { n, at: [...floor.rooms[0]!.anchor], id };
    }
    own.update(most.at);
    walker.teleport(most.at);
    console.log(
      `fullest floor ${most.id}: ${most.n} boxes, player step ${cost().toFixed(2)} ms; changing floor takes at most ${slowest.toFixed(1)} ms`,
    );
  });
});
