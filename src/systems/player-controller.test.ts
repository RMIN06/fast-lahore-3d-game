import { beforeAll, describe, expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import { loadCampus } from '../world/campus-loader';
import type { Vec2 } from '../types/campus';
import {
  campusBounds,
  gateSpawn,
  pointInPolygon,
  staticColliders,
} from './campus-geometry';
import type { StaticCollider } from './campus-geometry';
import { createPhysicsWorld, initRapier } from './physics';
import type { Rapier } from './physics';
import {
  cameraArmLength,
  DEFAULT_PLAYER,
  faceWay,
  Facing,
  FixedStepper,
  FreeWalk,
  PlayerController,
  speedOf,
  WALK_FEEL,
} from './player-controller';
import type { MoveInput } from './player-controller';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const DT = 1 / 60;
let R: Rapier;
beforeAll(async () => {
  R = await initRapier();
});

const box = (
  id: string,
  center: [number, number, number],
  halfExtents: [number, number, number],
  rotationY = 0,
): StaticCollider => ({ kind: 'box', id, center, halfExtents, rotationY });
const testWorld = (colliders: StaticCollider[]) =>
  createPhysicsWorld(R, colliders, {
    groundCenter: [0, 0],
    groundHalfSize: 200,
  });
const run = (
  player: PlayerController,
  seconds: number,
  input: Partial<MoveInput>,
) => {
  for (let t = 0; t < seconds; t += DT)
    player.step(DT, {
      forward: 0,
      right: 0,
      sprint: false,
      jump: false,
      yaw: 0,
      ...input,
    });
};

describe('kinematic capsule (synthetic world)', () => {
  test('stands on the ground at capsule height and walks forward at walk speed', () => {
    const world = testWorld([]);
    const player = new PlayerController(R, world, [0, 0.5, 0]);
    run(player, 1, {});
    expect(player.grounded).toBe(true);
    expect(player.feet()[1]).toBeCloseTo(0, 1);
    run(player, 2, { forward: 1 }); // yaw 0 faces -Z (north)
    expect(player.feet()[2]).toBeCloseTo(-2 * DEFAULT_PLAYER.walkSpeed, 0);
    expect(Math.abs(player.feet()[0])).toBeLessThan(0.01);
  });

  test('a resting player does not sink into the ground over time', () => {
    const player = new PlayerController(R, testWorld([]), [0, 0.3, 0]);
    run(player, 10, {});
    expect(player.grounded).toBe(true);
    expect(player.feet()[1]).toBeGreaterThan(-0.01);
    expect(player.feet()[1]).toBeLessThan(0.05);
  });

  test('sprint is faster than walking; strafing follows the camera yaw', () => {
    const world = testWorld([]);
    const walker = new PlayerController(R, world, [0, 0, 0]);
    run(walker, 1, { forward: 1 });
    const runner = new PlayerController(R, testWorld([]), [0, 0, 0]);
    run(runner, 1, { forward: 1, sprint: true });
    expect(-runner.feet()[2]).toBeGreaterThan(-walker.feet()[2] * 2.5);
    const strafer = new PlayerController(R, testWorld([]), [0, 0, 0]);
    run(strafer, 1, { right: 1, yaw: Math.PI / 2 }); // facing west, right is north
    expect(strafer.feet()[2]).toBeLessThan(-1);
    expect(Math.abs(strafer.feet()[0])).toBeLessThan(0.05);
  });

  test('jump leaves the ground and lands again', () => {
    const player = new PlayerController(R, testWorld([]), [0, 0, 0]);
    run(player, 0.5, {});
    let peak = 0;
    player.step(DT, {
      forward: 0,
      right: 0,
      sprint: false,
      jump: true,
      yaw: 0,
    });
    for (let t = 0; t < 1.5; t += DT) {
      player.step(DT, {
        forward: 0,
        right: 0,
        sprint: false,
        jump: false,
        yaw: 0,
      });
      peak = Math.max(peak, player.feet()[1]);
    }
    expect(peak).toBeGreaterThan(0.4);
    expect(player.grounded).toBe(true);
    expect(player.feet()[1]).toBeCloseTo(0, 1);
  });

  /** Steps of 1/6 m down towards -Z from a landing 3 m high, along a wall. */
  const stairs = () =>
    testWorld([
      box('landing', [0, 1.5, 5], [3, 1.5, 5]),
      box('wall', [3.1, 3, 0], [0.1, 3, 12]),
      ...Array.from({ length: 17 }, (_, i) => {
        const half = (3 - (i + 1) / 6) / 2;
        return box(`step-${i}`, [0, half, -0.15 - i * 0.3], [3, half, 0.15]);
      }),
    ]);

  test.each([false, true])(
    'down the stairs the feet stay on them (at a run: %s)',
    (sprint) => {
      const player = new PlayerController(R, stairs(), [2.68, 3, 2]);
      run(player, 0.3, {});
      let hops = 0;
      for (let i = 0; i < 400 && player.feet()[2] > -6; i += 1) {
        player.step(DT, {
          forward: 1,
          right: 0.2,
          sprint,
          jump: false,
          yaw: 0,
        });
        if (!player.grounded) hops += 1;
      }
      expect(player.feet()[2]).toBeLessThan(-5.9);
      expect(player.feet()[1]).toBeLessThan(0.05);
      expect(hops).toBe(0);
    },
  );

  test('off a high ledge one falls, also along a wall', () => {
    const world = testWorld([
      box('landing', [0, 1.5, 5], [3, 1.5, 5]),
      box('wall', [3.1, 3, 0], [0.1, 3, 12]),
    ]);
    const player = new PlayerController(R, world, [2.68, 3, 0.5]);
    run(player, 0.9, { forward: 1, right: 0.2, sprint: true });
    expect(player.grounded).toBe(false);
    run(player, 0.6, {});
    expect(player.feet()[1]).toBeLessThan(0.05);
  });

  test('a jump pressed a moment too early or too late is still made, and only once', () => {
    const jumps = (at: (i: number, p: PlayerController) => boolean) => {
      const player = new PlayerController(R, testWorld([]), [0, 0.35, 0]);
      let up = 0,
        was = false;
      for (let i = 0; i < 150; i += 1) {
        const before = player.feet()[1];
        player.step(DT, {
          forward: 0,
          right: 0,
          sprint: false,
          jump: at(i, player),
          yaw: 0,
        });
        const rises = player.feet()[1] > before + 0.02;
        if (rises && !was) up += 1;
        was = rises;
      }
      return up;
    };
    // It lands after about 0.26 s, in step 15 or 16.
    expect(jumps((i) => i === 11)).toBe(1);
    expect(jumps((i) => i === 2)).toBe(0);
    // Just after a ledge.
    const ledge = testWorld([box('landing', [0, 1.5, 5], [3, 1.5, 5])]);
    const player = new PlayerController(R, ledge, [0, 3, 0.5]);
    const go = { right: 0, sprint: true, yaw: 0, forward: 1 };
    let off = 0;
    for (let i = 0; i < 120 && off < 3; i += 1) {
      player.step(DT, { ...go, jump: false });
      if (i > 10 && !player.grounded) off += 1;
    }
    const from = player.feet()[1];
    player.step(DT, { ...go, jump: true });
    for (let i = 0; i < 10; i += 1) player.step(DT, { ...go, jump: true });
    expect(player.feet()[1]).toBeGreaterThan(from + 0.3);
  });

  test('a game may set its own speeds', () => {
    expect(speedOf(DEFAULT_PLAYER, false)).toBe(DEFAULT_PLAYER.walkSpeed);
    expect(speedOf(DEFAULT_PLAYER, true)).toBe(DEFAULT_PLAYER.sprintSpeed);
    const pace = { walk: 4.2, sprint: 5.2 };
    expect(speedOf(DEFAULT_PLAYER, false, pace)).toBe(4.2);
    expect(speedOf(DEFAULT_PLAYER, true, pace)).toBe(5.2);
    const player = new PlayerController(R, testWorld([]), [0, 0.1, 0]);
    run(player, 0.5, {});
    const from = player.feet();
    run(player, 1, { forward: 1, pace });
    expect(from[2] - player.feet()[2]).toBeCloseTo(4.2, 0);
  });

  test('no tunnelling: even absurd speed cannot pass a 0.25 m wall', () => {
    const wall = box('wall', [0, 1.25, -5], [10, 1.25, 0.125]);
    const fast = { ...DEFAULT_PLAYER, sprintSpeed: 400 };
    const player = new PlayerController(R, testWorld([wall]), [0, 0, 0], fast);
    run(player, 2, { forward: 1, sprint: true });
    expect(player.feet()[2]).toBeGreaterThan(-5 + 0.125);
  });

  test('climbs a 0.25 m step but not a 0.6 m ledge', () => {
    const low = new PlayerController(
      R,
      testWorld([box('step', [0, 0.125, -5], [3, 0.125, 3])]),
      [0, 0, 0],
    );
    run(low, 3, { forward: 1 });
    expect(low.feet()[1]).toBeCloseTo(0.25, 1);
    const high = new PlayerController(
      R,
      testWorld([box('ledge', [0, 0.3, -5], [3, 0.3, 3])]),
      [0, 0, 0],
    );
    run(high, 3, { forward: 1 });
    expect(high.feet()[1]).toBeLessThan(0.1);
    expect(high.feet()[2]).toBeGreaterThan(-2.1);
  });

  test('walks up a 25° ramp', () => {
    const world = createPhysicsWorld(R, [], {
      groundCenter: [0, 0],
      groundHalfSize: 200,
    });
    const angle = (25 * Math.PI) / 180;
    const fixed = world.createRigidBody(R.RigidBodyDesc.fixed());
    world.createCollider(
      R.ColliderDesc.cuboid(3, 0.2, 6)
        .setTranslation(0, 6 * Math.sin(angle) - 0.2, -2 - 6 * Math.cos(angle))
        .setRotation({
          x: Math.sin(angle / 2),
          y: 0,
          z: 0,
          w: Math.cos(angle / 2),
        }),
      fixed,
    );
    const player = new PlayerController(R, world, [0, 0, 0]);
    run(player, 4, { forward: 1 });
    expect(player.feet()[1]).toBeGreaterThan(1.5);
  });

  test('third-person arm shortens in front of a wall and stays long in the open', () => {
    const world = testWorld([box('wall', [0, 2, 2], [5, 2, 0.2])]);
    const player = new PlayerController(R, world, [0, 0, 0]);
    run(player, 0.2, {});
    const pivot: [number, number, number] = [0, 1.6, 0];
    expect(
      cameraArmLength(R, world, pivot, [0, 0, 1], 3.5, player.collider),
    ).toBeLessThan(2);
    expect(
      cameraArmLength(R, world, pivot, [0, 0, -1], 3.5, player.collider),
    ).toBe(3.5);
  });

  test('fixed stepper is frame-rate independent and caps catch-up steps', () => {
    const stepper = new FixedStepper(1 / 60, 5);
    expect(stepper.advance(1 / 30)).toBe(2);
    expect(stepper.advance(1)).toBe(5);
  });
});

// ---- The free walk: weight in the speed, and still at once on the keys ----

describe('free walk', () => {
  const WALK = DEFAULT_PLAYER.walkSpeed,
    RUN = DEFAULT_PLAYER.sprintSpeed;
  /** Seconds until `done`, and the way gone by then (m). */
  const until = (
    walk: FreeWalk,
    done: () => boolean,
    dx: number,
    dz: number,
    speed: number,
  ) => {
    let t = 0,
      way = 0;
    while (!done() && t < 5) {
      walk.step(DT, dx, dz, speed);
      way += walk.speed * DT;
      t += DT;
    }
    return { t, way };
  };

  test('the first step moves at once, walking pace comes in a quarter of a second, a run in under half', () => {
    const walk = new FreeWalk(WALK, RUN);
    walk.step(DT, 0, -1, WALK);
    expect(walk.vz).toBeLessThan(-WALK * WALK_FEEL.kick);
    expect(walk.vx).toBe(0);
    const a = until(walk, () => walk.speed >= WALK - 1e-6, 0, -1, WALK);
    expect(a.t).toBeGreaterThan(0.15);
    expect(a.t).toBeLessThan(0.3);
    const run = new FreeWalk(WALK, RUN);
    const b = until(run, () => run.speed >= RUN - 1e-6, 0, -1, RUN);
    expect(b.t).toBeGreaterThan(0.3);
    expect(b.t).toBeLessThan(0.5);
    // Never faster than asked for.
    for (let i = 0; i < 60; i += 1) run.step(DT, 0, -1, RUN);
    expect(run.speed).toBeCloseTo(RUN, 6);
  });

  test('letting go brakes on a short way', () => {
    for (const [speed, most, time] of [
      [WALK, 0.2, 0.28],
      [RUN, 0.6, 0.4],
    ] as const) {
      const walk = new FreeWalk(WALK, RUN);
      walk.set(0, -speed);
      const { t, way } = until(walk, () => walk.speed === 0, 0, 0, 0);
      expect(way).toBeLessThan(most);
      expect(t).toBeLessThan(time);
    }
  });

  test('at a run the way bends, slower the faster one is, and never jumps', () => {
    const turnOf = (speed: number) => {
      const walk = new FreeWalk(WALK, RUN);
      walk.set(0, -speed);
      let t = 0;
      let last = Math.atan2(-walk.vx, -walk.vz);
      let most = 0;
      // Now to the west: a quarter turn.
      while (Math.abs(walk.vz) > 0.05 * speed && t < 3) {
        walk.step(DT, -1, 0, speed);
        const way = Math.atan2(-walk.vx, -walk.vz);
        most = Math.max(most, Math.abs(way - last) / DT);
        last = way;
        t += DT;
        // The pace is kept: nobody stops to turn.
        expect(walk.speed).toBeGreaterThan(speed * 0.6);
      }
      return { t, most };
    };
    const slow = turnOf(WALK),
      fast = turnOf(RUN);
    expect(slow.t).toBeLessThan(0.2);
    expect(fast.t).toBeGreaterThan(slow.t * 1.5);
    expect(fast.t).toBeLessThan(0.4);
    expect(fast.most).toBeLessThan(WALK_FEEL.turnWalk + 0.01);
    expect(slow.most).toBeLessThanOrEqual(WALK_FEEL.turnWalk + 0.01);
  });

  test('straight back is a planted foot and a push: no way to the side', () => {
    const walk = new FreeWalk(WALK, RUN);
    walk.set(0, -RUN);
    let x = 0,
      z = 0,
      furthest = 0,
      planted = 0;
    for (let t = 0; t < 1; t += DT) {
      walk.step(DT, 0, 1, RUN);
      if (walk.planting) planted += DT;
      x += walk.vx * DT;
      z += walk.vz * DT;
      furthest = Math.min(furthest, z);
    }
    expect(Math.abs(x)).toBeLessThan(1e-6);
    expect(planted).toBeGreaterThan(0.1);
    expect(planted).toBeLessThan(0.25);
    // Half a metre more at most, then back the way one came.
    expect(furthest).toBeGreaterThan(-0.5);
    expect(walk.vz).toBeCloseTo(RUN, 3);
  });

  test('looks the same at 30 and at 120 steps a second', () => {
    const way = (hz: number) => {
      const walk = new FreeWalk(WALK, RUN);
      let z = 0;
      for (let i = 0; i < hz; i += 1) {
        walk.step(1 / hz, 0, -1, RUN);
        z -= walk.vz / hz;
      }
      return z;
    };
    expect(way(30)).toBeCloseTo(way(120), 0);
    expect(Math.abs(way(30) - way(120))).toBeLessThan(0.25);
  });

  test('the body comes round to the way it goes, quickly and without a jump', () => {
    let yaw = 0;
    let most = 0;
    let t = 0;
    for (; Math.abs(yaw - Math.PI) > 0.05 && t < 2; t += DT) {
      const next = faceWay(yaw, Math.PI, DT);
      most = Math.max(most, Math.abs(next - yaw) / DT);
      yaw = next;
    }
    expect(t).toBeGreaterThan(0.25);
    expect(t).toBeLessThan(0.6);
    expect(most).toBeLessThan(10.01);
    // The short way round.
    expect(faceWay(3, -3, DT)).toBeGreaterThan(3);
  });

  test('a body with weight gathers its turn and slows it down, and does not turn too far', () => {
    for (const dt of [1 / 30, 1 / 60, 1 / 144]) {
      const body = new Facing();
      let yaw = 0,
        far = 0,
        t = 0;
      for (; t < 0.8; t += dt) {
        const before = body.spin;
        yaw = body.step(yaw, 3, dt, true);
        far = Math.max(far, yaw);
        expect(Math.abs(body.spin - before)).toBeLessThan(130 * dt + 1e-6);
        if (Math.abs(t - 0.45) < dt / 2) expect(yaw).toBeGreaterThan(2.7);
      }
      expect(yaw).toBeCloseTo(3, 1);
      expect(far).toBeLessThan(3.12);
    }
  });

  test('the capsule gathers speed, stops within reach, and keeps no speed against a wall', () => {
    const wall = box('wall', [0, 1.25, -3], [10, 1.25, 0.125]);
    const player = new PlayerController(R, testWorld([wall]), [0, 0, 0]);
    run(player, 0.3, {});
    player.step(DT, {
      forward: 1,
      right: 0,
      sprint: true,
      jump: false,
      yaw: 0,
    });
    // Already under way in the first step.
    expect(player.feet()[2]).toBeLessThan(-0.015);
    run(player, 2, { forward: 1, sprint: true });
    expect(player.feet()[2]).toBeGreaterThan(-3 + 0.125 + 0.29);
    // Nobody stores a run against a wall.
    expect(player.walk.speed).toBeLessThan(2.5);
    // Along the wall one slides on.
    const along = player.feet()[0];
    run(player, 1, { forward: 1, right: 1, sprint: true });
    expect(player.feet()[0] - along).toBeGreaterThan(2);
    const from = player.feet();
    run(player, 1, {});
    expect(
      Math.hypot(player.feet()[0] - from[0], player.feet()[2] - from[2]),
    ).toBeLessThan(0.6);
    expect(player.walk.speed).toBe(0);
  });

  test('between two steps the picture shows a place between them', () => {
    const player = new PlayerController(R, testWorld([]), [0, 0, 0]);
    run(player, 0.5, { forward: 1 });
    const before = player.feet();
    player.step(DT, {
      forward: 1,
      right: 0,
      sprint: false,
      jump: false,
      yaw: 0,
    });
    const after = player.feet();
    const out: [number, number, number] = [0, 0, 0];
    expect(player.feetAt(0, out)[2]).toBeCloseTo(before[2], 6);
    expect(player.feetAt(1, out)[2]).toBeCloseTo(after[2], 6);
    expect(player.feetAt(0.5, out)[2]).toBeCloseTo(
      (before[2] + after[2]) / 2,
      6,
    );
    player.teleport([5, 0, 5]);
    expect(player.feetAt(0, out)).toEqual([5, 0, 5]);
    const stepper = new FixedStepper(1 / 60, 5);
    stepper.advance(1 / 60 + 1 / 240);
    expect(stepper.share).toBeCloseTo(0.25, 6);
  });
});

// ---- Campus acceptance: walk from Gate-5 to every block entrance ----

const footprints = campus.buildings.map((b) => b.footprint!);
const boundary = campus.boundary.polygon!;
const segDistance = (p: Vec2, a: Vec2, b: Vec2) => {
  const dx = b[0] - a[0],
    dz = b[1] - a[1];
  const t = Math.max(
    0,
    Math.min(
      1,
      ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz),
    ),
  );
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
};
const edgeDistance = (p: Vec2, poly: Vec2[]) =>
  Math.min(
    ...poly.map((a, i) => segDistance(p, a, poly[(i + 1) % poly.length]!)),
  );

/** Grid A* over walkable ground (test-only planner; real navmesh is M9). */
const grids = new Map<
  number,
  { free: Uint8Array; n: number; x0: number; z0: number }
>();
function walkGrid(clearance: number, cell: number) {
  const cached = grids.get(clearance);
  if (cached) return cached;
  const { center, size } = campusBounds(campus);
  const x0 = center[0] - size / 2 - 5,
    z0 = center[1] - size / 2 - 5;
  const n = Math.ceil((size + 10) / cell);
  const at = (i: number, j: number): Vec2 => [x0 + i * cell, z0 + j * cell];
  const free = new Uint8Array(n * n);
  for (let i = 0; i < n; i += 1)
    for (let j = 0; j < n; j += 1) {
      const p = at(i, j);
      free[i * n + j] = Number(
        pointInPolygon(p, boundary) &&
          edgeDistance(p, boundary) > clearance &&
          footprints.every(
            (f) => !pointInPolygon(p, f) && edgeDistance(p, f) > clearance,
          ),
      );
    }
  const grid = { free, n, x0, z0 };
  grids.set(clearance, grid);
  return grid;
}

function planPath(start: Vec2, goal: Vec2, clearance: number): Vec2[] {
  const cell = 0.5;
  const { free, n, x0, z0 } = walkGrid(clearance, cell);
  const at = (i: number, j: number): Vec2 => [x0 + i * cell, z0 + j * cell];
  const index = (p: Vec2) => [
    Math.round((p[0] - x0) / cell),
    Math.round((p[1] - z0) / cell),
  ];
  const [si, sj] = index(start),
    [gi, gj] = index(goal);
  const came = new Int32Array(n * n).fill(-1);
  const cost = new Float64Array(n * n).fill(Infinity);
  const h = (k: number) => Math.hypot(Math.floor(k / n) - gi!, (k % n) - gj!);
  // Binary min-heap of [priority, cell]; stale entries are skipped on pop.
  const heap: [number, number][] = [];
  const push = (item: [number, number]) => {
    heap.push(item);
    for (let i = heap.length - 1; i > 0;) {
      const parent = (i - 1) >> 1;
      if (heap[parent]![0] <= heap[i]![0]) break;
      [heap[parent], heap[i]] = [heap[i]!, heap[parent]!];
      i = parent;
    }
  };
  const pop = () => {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) {
        const l = i * 2 + 1,
          r = l + 1;
        let m = i;
        if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l;
        if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i]!, heap[m]!];
        i = m;
      }
    }
    return top;
  };
  cost[si! * n + sj!] = 0;
  push([h(si! * n + sj!), si! * n + sj!]);
  while (heap.length) {
    const [priority, k] = pop();
    if (priority > cost[k]! + h(k) + 1e-6) continue;
    if (k === gi! * n + gj!) break;
    const i = Math.floor(k / n),
      j = k % n;
    for (let di = -1; di <= 1; di += 1)
      for (let dj = -1; dj <= 1; dj += 1) {
        const ni = i + di,
          nj = j + dj;
        if ((!di && !dj) || ni < 0 || nj < 0 || ni >= n || nj >= n) continue;
        const nk = ni * n + nj;
        if (!free[nk]) continue;
        const c = cost[k]! + Math.hypot(di, dj);
        if (c < cost[nk]!) {
          cost[nk] = c;
          came[nk] = k;
          push([c + h(nk), nk]);
        }
      }
  }
  const path: Vec2[] = [];
  for (let k = gi! * n + gj!; k !== -1; k = came[k]!) {
    path.unshift(at(Math.floor(k / n), k % n));
    if (k === si! * n + sj!) break;
  }
  if (path.length < 2) throw new Error('no path');
  return path.filter((_, i) => i % 4 === 0 || i === path.length - 1);
}

describe(
  'campus: walk from Gate-5 to each block entrance',
  { timeout: 30_000 },
  () => {
    for (const building of campus.buildings) {
      test(`reaches ${building.id} (${building.label}) at sprint speed without passing through anything`, () => {
        const entry = building.entries.find((e) => e.id === 'main')!.position!;
        // Approach point 1.6 m outside the facade.
        const fp = building.footprint!;
        const probe = (d: number): Vec2 => {
          const best = fp
            .map((a, i) => ({ a, b: fp[(i + 1) % fp.length]! }))
            .sort(
              (x, y) =>
                segDistance(entry, x.a, x.b) - segDistance(entry, y.a, y.b),
            )[0]!;
          const len = Math.hypot(best.b[0] - best.a[0], best.b[1] - best.a[1]);
          let nx = (best.b[1] - best.a[1]) / len,
            nz = -(best.b[0] - best.a[0]) / len;
          if (pointInPolygon([entry[0] + nx * 0.1, entry[1] + nz * 0.1], fp)) {
            nx = -nx;
            nz = -nz;
          }
          return [entry[0] + nx * d, entry[1] + nz * d];
        };
        const spawn = gateSpawn(campus);
        const world = createPhysicsWorld(R, staticColliders(campus), {
          groundCenter: campusBounds(campus).center,
          groundHalfSize: campusBounds(campus).size,
        });
        const player = new PlayerController(R, world, [
          spawn.position[0],
          0,
          spawn.position[1],
        ]);
        const path = planPath(spawn.position, probe(1.6), 0.9);
        let waypoint = 0;
        for (let t = 0; t < 240 && waypoint < path.length; t += DT) {
          const [x, , z] = player.feet();
          const target = path[waypoint]!;
          const dx = target[0] - x,
            dz = target[1] - z;
          if (Math.hypot(dx, dz) < 0.5) {
            waypoint += 1;
            continue;
          }
          player.step(DT, {
            forward: 1,
            right: 0,
            sprint: true,
            jump: false,
            yaw: Math.atan2(-dx, -dz),
          });
          const p: Vec2 = [player.feet()[0], player.feet()[2]];
          // Never inside a building or outside the boundary (no tunnelling),
          // and always on the ground rather than falling under it. Rapier settles
          // up to ~7 cm into the ground slab while sprinting; falling through
          // would be metres.
          expect(player.feet()[1]).toBeGreaterThan(-0.1);
          expect(pointInPolygon(p, boundary)).toBe(true);
          for (const f of footprints) expect(pointInPolygon(p, f)).toBe(false);
        }
        const [x, , z] = player.feet();
        expect(Math.hypot(x - entry[0], z - entry[1])).toBeLessThan(2.2);
      });
    }

    test('the boundary wall and closed gates keep the player on campus', () => {
      const spawn = gateSpawn(campus);
      const world = createPhysicsWorld(R, staticColliders(campus), {
        groundCenter: campusBounds(campus).center,
        groundHalfSize: campusBounds(campus).size,
      });
      const player = new PlayerController(R, world, [
        spawn.position[0],
        0,
        spawn.position[1],
      ]);
      // Sprint straight back out through Gate-5 for 5 s.
      run(player, 5, { forward: 1, sprint: true, yaw: spawn.yaw + Math.PI });
      expect(player.feet()[1]).toBeGreaterThan(-0.05);
      expect(
        pointInPolygon([player.feet()[0], player.feet()[2]], boundary),
      ).toBe(true);
    });
  },
);

test('a runner reaches a spot close beside him instead of circling round it', () => {
  for (const side of [0.2, 0.4, 0.8]) {
    const walk = new FreeWalk(1.6, 4.8);
    walk.set(0, -4.8);
    let x = 0,
      z = 0,
      t = 0;
    for (; t < 3 && Math.hypot(side - x, z) > 0.12; t += 1 / 60) {
      const d = Math.hypot(side - x, z);
      walk.step(1 / 60, (side - x) / d, -z / d, 4.8);
      x += walk.vx / 60;
      z += walk.vz / 60;
    }
    expect(t, `${side} m aside`).toBeLessThan(1.5);
  }
});
