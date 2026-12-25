import { readFileSync } from 'node:fs';
import { init, importNavMesh, type NavMeshQuery } from 'recast-navigation';
import { beforeAll, describe, expect, test } from 'vitest';
import courtyard from '../../data/details/courtyard.json';
import seats from '../../data/details/seats.json';
import { departmentSpawn } from '../systems/campus-geometry';
import {
  createPhysicsWorld,
  initRapier,
  type Rapier,
} from '../systems/physics';
import { PlayerController } from '../systems/player-controller';
import type { Vec2 } from '../types/campus';
import { loadedCampus } from './campus';
import { campusPhysics, outdoorBaseAt, outdoorGroundAt } from './interiors';
import { createNpcSim, wayBetween } from './npc-world';
import { standingSpot } from './standing-spot';

// The garden of the CBD lies three steps below the Highway and the floors round
// the blocks (data/details/courtyard.json, `low`). Points are metres in its frame:
// a from Block C to the Highway, b from the block signed B to Block D.

const { campus } = loadedCampus;
const DEEP = -courtyard.low.depth;
const { origin, axis } = courtyard.frame;
const n = Math.hypot(axis[0]!, axis[1]!),
  ux = axis[0]! / n,
  uz = axis[1]! / n;
const at = ([a, b]: Vec2): Vec2 => [
  origin[0]! + ux * a - uz * b,
  origin[1]! + uz * a + ux * b,
];

/** Way, and the height of its last point. */
const WAYS: Record<string, { way: Vec2[]; end: number }> = {
  'down from the Highway': {
    way: [
      [43, 1.6],
      [36, 1.6],
    ],
    end: DEEP,
  },
  'up to the Highway': {
    way: [
      [33, -1.6],
      [43, -1.6],
    ],
    end: 0,
  },
  'into Block C': {
    way: [
      [-22, 1.6],
      [-27.9, 0.6],
      [-32, 0],
    ],
    end: 0.15,
  },
  'out of Block C': {
    way: [
      [-32, 0],
      [-28.2, 0],
      [-26.9, 5],
      [-25, 5],
    ],
    end: DEEP,
  },
  'into the block signed B': {
    way: [
      [1.6, -8],
      [1.6, -15],
      [0, -18],
      [0, -22.5],
    ],
    end: 0.45,
  },
  'out of the block signed B': {
    way: [
      [0, -22.5],
      [0, -17],
      [-7, -11.5],
    ],
    end: DEEP,
  },
  'into Block D': {
    way: [
      [-1.6, 7],
      [-1.9, 13.5],
      [-1.88, 19.5],
    ],
    end: 0.45,
  },
  'out of Block D': {
    way: [
      [-1.88, 19.5],
      [-1.9, 13.5],
      [6, 10.4],
    ],
    end: DEEP,
  },
  'from the washroom exit to the prayer place': {
    way: [
      [26.9, -23.6],
      [26.9, -21],
      [16.5, -21.2],
      [16.5, -18.6],
    ],
    end: DEEP,
  },
  'back from the prayer place': {
    way: [
      [16.5, -18.6],
      [16.5, -21.2],
      [26.9, -21],
      [26.9, -23.6],
    ],
    end: 0.45,
  },
  'up the ramp to the car park': {
    way: [
      [34.9, 6],
      [34.9, 17.8],
    ],
    end: 0,
  },
  'down the ramp': {
    way: [
      [34.9, 17.8],
      [34.9, 6],
    ],
    end: DEEP,
  },
};

let R: Rapier;
const physics = campusPhysics(campus);
const start = (p: Vec2, y: number) => {
  const [x, z] = at(p);
  const world = createPhysicsWorld(R, physics.colliders, {
    groundCenter: [x, z],
    groundHalfSize: 400,
    groundHoles: physics.groundHoles,
  });
  return { world, player: new PlayerController(R, world, [x, y, z]) };
};

beforeAll(async () => {
  R = await initRapier();
  await init();
});

describe('the player', () => {
  for (const fps of [60, 20])
    for (const [name, { way, end }] of Object.entries(WAYS))
      test(`${name} (${fps} steps a second)`, () => {
        const inside = (p: Vec2) => p[0] < -29.5 || p[1] < -20.5 || p[1] > 19;
        const { world, player } = start(
          way[0]!,
          (inside(way[0]!)
            ? name.includes('Block C')
              ? 0.15
              : 0.45
            : outdoorGroundAt(...at(way[0]!))) + 0.05,
        );
        let next = 1,
          low = 9;
        for (let t = 0; t < 16 && next < way.length; t += 1 / fps) {
          const [x, y, z] = player.feet(),
            [gx, gz] = at(way[next]!);
          low = Math.min(low, y);
          if (Math.hypot(gx - x, gz - z) < 0.25) next += 1;
          player.step(1 / fps, {
            forward: 1,
            right: 0,
            sprint: false,
            jump: false,
            yaw: Math.atan2(-(gx - x), -(gz - z)),
          });
        }
        const y = player.feet()[1];
        world.free();
        expect(next, 'points reached').toBe(way.length);
        expect(y).toBeGreaterThan(end - 0.05);
        expect(y).toBeLessThan(end + 0.13);
        expect(low).toBeGreaterThan(DEEP - 0.05);
      });

  test('nobody falls out of the world at the edge of the garden, running or jumping', () => {
    const ring = courtyard.low.outline as Vec2[];
    const { world, player } = start([0, -8], DEEP + 0.05);
    const bad: string[] = [];
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length]!;
      for (const s of [0.25, 0.75])
        for (const jump of [false, true]) {
          const m: Vec2 = [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s];
          for (const turn of [0, 1, 2, 3]) {
            const [x, z] = at(m);
            player.teleport([x, 0.7, z]);
            for (let k = 0; k < 90; k += 1)
              player.step(1 / 60, {
                forward: 1,
                right: 0,
                sprint: true,
                jump,
                yaw: (turn * Math.PI) / 2 + 0.33,
              });
            const [fx, y, fz] = player.feet();
            if (y < outdoorBaseAt(fx, fz) - 0.05)
              bad.push(`${m.join()} heading ${turn}: ${y.toFixed(2)}`);
          }
        }
    });
    world.free();
    expect(bad).toEqual([]);
  });

  test('new games and old saves in the garden start on its ground', () => {
    for (const id of ['cs', 'ee', 'mgmt']) {
      const [x, z] = departmentSpawn(campus, id).position;
      expect(standingSpot(campus, [x, 0, z])?.[1]).toBe(outdoorGroundAt(x, z));
    }
    const [x, z] = at([10, 0.9 + 0.6]);
    expect(standingSpot(campus, [x, 0, z])?.[1]).toBe(DEEP);
  });
});

test('benches and prayer mats lie on the ground of the garden', () => {
  const inside = seats.spots.filter((s) => outdoorBaseAt(s.x, s.z) < 0);
  expect(inside).toHaveLength(29);
  for (const s of inside)
    expect(Math.abs(s.y - outdoorGroundAt(s.x, s.z)), s.kind).toBeLessThan(
      0.18,
    );
});

describe('people', () => {
  let query: NavMeshQuery;
  beforeAll(() => {
    const { navMesh } = importNavMesh(
      new Uint8Array(readFileSync('public/navmesh/campus.bin')),
    );
    query = createNpcSim(navMesh, campus).query;
  });
  for (const [name, { way, end }] of Object.entries(WAYS))
    test(name, () => {
      const [a, b] = [way[0]!, way.at(-1)!].map(at) as [Vec2, Vec2];
      const height = (p: Vec2, w: Vec2) =>
        w === way.at(-1) ? end : Math.max(outdoorGroundAt(...p), DEEP);
      const path = wayBetween(
        query,
        [a[0], height(a, way[0]!), a[1]],
        [b[0], end, b[1]],
      );
      const straight = way
        .slice(1)
        .reduce(
          (s, p, i) => s + Math.hypot(p[0] - way[i]![0], p[1] - way[i]![1]),
          0,
        );
      const length = path
        ?.slice(1)
        .reduce(
          (s, p, i) => s + Math.hypot(p[0] - path[i]![0], p[2] - path[i]![2]),
          0,
        );
      expect(length).toBeDefined();
      expect(length!).toBeLessThan(straight + 4);
      expect(path!.at(-1)![1]).toBeGreaterThan(end - 0.15);
      expect(path!.at(-1)![1]).toBeLessThan(end + 0.25);
    });
});
