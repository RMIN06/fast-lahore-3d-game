import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { importNavMesh, init } from 'recast-navigation';
import type { NavMeshQuery } from 'recast-navigation';
import { walkMap } from '../../state/npc-store';
import { campusFurniture } from '../../systems/fixtures';
import { furnitureColliders } from '../../systems/furniture-colliders';
import { rng } from '../../systems/npc';
import { loadedCampus } from '../../world/campus';
import { createNpcSim } from '../../world/npc-world';
import type { MiniGameContext, Vec3 } from '../types';
import { ground, pointAlong } from '../world/routes';
import { AttendanceRush } from './attendance';
import { COST, FAR } from './roll';
import {
  CLEAR_END,
  CLEAR_START,
  GAP,
  RUN_OUT,
  clearOf,
  freeAt,
  gapAt,
  planCourse,
} from './rush-course';
import { FALL, FALL_HIT, PRESENT, WINDMILL, fallHop } from './rush-body';
import { campus, layouts, roomContext } from './testing';

// The attendance rush on the real walking map: can everybody get there in
// time, and does nobody get stuck?

let query: NavMeshQuery;
const starts: Vec3[] = [];
const before = {
  query: walkMap.query,
  route: walkMap.route,
  campus: loadedCampus.campus,
};
beforeAll(async () => {
  await init();
  const bytes = readFileSync(
    new URL('../../../public/navmesh/campus.bin', import.meta.url),
  );
  const sim = createNpcSim(
    importNavMesh(new Uint8Array(bytes)).navMesh,
    campus,
  );
  query = sim.query;
  walkMap.query = query;
  walkMap.route = sim.sim.route;
  loadedCampus.campus = campus;
  // Classrooms on every floor, and places outside.
  const rooms = layouts
    .flatMap((l) => l.floors.flatMap((f) => f.rooms))
    .filter((r) => r.kind === 'classroom');
  for (let i = 0; i < rooms.length; i += Math.ceil(rooms.length / 9)) {
    const free = ground(query, rooms[i]!.anchor, 1.5);
    if (free) starts.push(free);
  }
  for (const a of campus.areas) {
    if (!a.polygon || !/gate|lawn|parking|court|cafe|plaza/.test(a.kind))
      continue;
    const n = a.polygon.length;
    const p = a.polygon.reduce(
      (s, q) => [s[0] + q[0] / n, s[1] + q[1] / n] as [number, number],
      [0, 0] as [number, number],
    );
    const g = ground(query, [p[0], 0, p[1]], 6);
    if (g && starts.length < 18) starts.push(g);
  }
  // Islands of the map (a roof, a planted court) are no places to start.
  const to = rooms[0]!.anchor;
  for (let i = starts.length - 1; i >= 0; i -= 1)
    if (!walkMap.route?.(starts[i]!, [...to])) starts.splice(i, 1);
});
afterAll(() => {
  walkMap.query = before.query;
  walkMap.route = before.route;
  loadedCampus.campus = before.campus;
});

const DT = 1 / 30;
interface Skill {
  /** Lets go of Shift on the wet floor. */
  careful: boolean;
  /** Finds the key that keeps the balance. */
  balance: boolean;
  /** Slides through the door. */
  slides: boolean;
  /** Benches on the way that the walking map does not know. */
  benches?: boolean;
}
/** Holds W and Shift and nothing else: the view turns with the arrows. */
function run(start: Vec3, seed: number, skill: Skill) {
  const ctx: MiniGameContext = roomContext('C-1-CS1', seed);
  let feet: Vec3 = [...start],
    yaw = 0;
  ctx.player.feet = () => feet;
  ctx.player.teleport = (to) => (feet = [...to] as Vec3);
  ctx.player.yaw = () => yaw;
  ctx.player.setYaw = (to) => (yaw = to);
  const game = new AttendanceRush(ctx, 'arrows');
  const { input } = ctx;
  const tap = (code: string) => {
    input.down(code);
    input.up(code);
  };
  const benches = skill.benches
    ? [16, 30, 45].map((d) => pointAlong(game.course.path, d).at)
    : [];
  /** The walking player stops at a bench; who is in it may leave it. */
  const barred = (to: readonly number[]) =>
    benches.some((b) => {
      const now = Math.hypot(feet[0] - b[0], feet[2] - b[2]),
        then = Math.hypot(to[0]! - b[0], to[2]! - b[2]);
      return Math.abs(b[1] - feet[1]) < 1 && then < 0.5 && then < now;
    });
  const crowds = game.course.marks.filter((m) => m.kind === 'crowd');
  const met = new Set<unknown>();
  let hold = 0,
    stuck = 0;
  const seen = new Set<string>();
  input.down('KeyW');
  for (let i = 0; i < 30 * 400 && !game.result(); i += 1) {
    const { phase } = game;
    seen.add(phase);
    const goal = game.hud().goal ?? '';
    if (phase === 'end') tap('Digit2');
    if (phase === 'in') tap('Space');
    if (phase === 'slip' && skill.balance && i % 4 === 0) {
      input.up('KeyA');
      input.up('KeyD');
      input.down(goal.includes('press D') ? 'KeyD' : 'KeyA');
    }
    if (phase !== 'slip') {
      input.up('KeyA');
      input.up('KeyD');
    }
    if (phase === 'run') {
      if (skill.slides && goal.includes('Space')) tap('Space');
      for (const c of crowds) {
        const { at } = pointAlong(game.course.path, c.at);
        if (!met.has(c) && Math.hypot(at[0] - feet[0], at[2] - feet[2]) < 0.8) {
          met.add(c);
          hold = COST.crowd;
        }
      }
      hold -= DT;
      const slow = skill.careful && goal.startsWith('Wet');
      const v = hold > 0 ? 0.5 : slow ? game.pace.walk! : game.pace.sprint!;
      const to = ground(
        query,
        [
          feet[0] - Math.sin(yaw) * v * DT,
          feet[1],
          feet[2] - Math.cos(yaw) * v * DT,
        ],
        0.6,
      );
      const moved = to ? Math.hypot(to[0] - feet[0], to[2] - feet[2]) : 0;
      stuck = moved < v * DT * 0.25 && hold <= 0 ? stuck + DT : 0;
      if (stuck > 2.5)
        throw new Error(
          `stuck at ${feet.map((n) => n.toFixed(1))} to ${game.room.id} way ${JSON.stringify(game.path.slice(0, 4))} yaw ${yaw.toFixed(2)} start ${start.map((n) => n.toFixed(1))}`,
        );
      if (to && !barred(to)) feet = to;
    }
    game.update(DT);
  }
  const { present, spare } = game.result()?.score ?? {};
  const { room } = game;
  game.dispose();
  expect(ctx.scene.children.length).toBe(0);
  return { present: present ?? -1, spare: spare ?? 0, seen, room: room.id };
}

describe('on the real campus', () => {
  test('there is always a gap beside people, and water is on flat floors', () => {
    expect(starts.length).toBeGreaterThan(9);
    let crowds = 0,
      wet = 0;
    const clear = clearOf(
      furnitureColliders(
        campusFurniture(campus, layouts).filter((f) => !f.spaceId),
      ),
    );
    for (const [i, from] of starts.entries()) {
      const room = layouts
        .flatMap((l) => l.floors.flatMap((f) => f.rooms))
        .filter((r) => r.kind === 'classroom')[(i * 17) % 40]!;
      const path = walkMap.route?.(from, [...room.anchor]);
      if (!path || path.length < 2) continue;
      const { marks, length } = planCourse(
        path,
        query,
        rng(i + 1),
        undefined,
        clear,
      );
      for (const m of marks) {
        expect(m.at).toBeGreaterThanOrEqual(CLEAR_START);
        expect(m.at).toBeLessThan(length - CLEAR_END);
        const p = pointAlong(path, m.at);
        const free = freeAt(query, p.at, p.yaw);
        if (m.kind === 'crowd') {
          crowds += 1;
          expect(gapAt(free, m.people)).toBeGreaterThanOrEqual(GAP - 0.4);
        } else {
          wet += 1;
          // Who slides over it ends on the floor, not in a bin.
          for (let d = 0; d < m.long + RUN_OUT; d += 0.75)
            expect(clear(pointAlong(path, m.at + d).at, 0.7)).toBe(true);
        }
      }
    }
    console.log({ crowds, wet });
    expect(crowds).toBeGreaterThan(30);
    expect(wet).toBeGreaterThan(5);
  });

  test('a normal runner is in time from everywhere', () => {
    const late: string[] = [];
    let least = Infinity;
    const all: number[] = [];
    for (const [i, from] of starts.entries()) {
      const r = run(from, i + 3, {
        careful: true,
        balance: true,
        slides: true,
      });
      // Space in time: nobody who slides stands before a shut door.
      if (r.seen.has('push')) late.push(`${r.room}: shut`);
      if (r.present !== 1 || r.spare <= 0)
        late.push(
          `${from.map((n) => n.toFixed(0))} → ${r.room}: ${r.present} ${r.spare}`,
        );
      least = Math.min(least, r.spare);
      all.push(r.spare);
    }
    console.log('least spare', least, all.sort((a, b) => a - b).join(' '));
    expect(late).toEqual([]);
  }, 120_000);

  test('who falls on the water and meets a shut door still gets in', () => {
    const seen = new Set<string>();
    const clumsy: number[] = [];
    for (const [i, from] of starts.entries()) {
      const r = run(from, i + 40, {
        careful: false,
        balance: false,
        slides: false,
      });
      for (const s of r.seen) seen.add(s);
      clumsy.push(r.spare);
      expect(`${r.room} ${r.present}`).toBe(`${r.room} 1`);
    }
    console.log('clumsy', clumsy.sort((a, b) => a - b).join(' '));
    expect(seen).toContain('fall');
    expect(seen).toContain('push');
  }, 120_000);

  test('a bench that the map does not know holds nobody for long', () => {
    for (const [i, from] of starts.slice(0, 8).entries()) {
      const r = run(from, i + 80, {
        careful: true,
        balance: true,
        slides: true,
        benches: true,
      });
      expect(`${r.room} ${r.present}`).toBe(`${r.room} 1`);
    }
  }, 120_000);

  test('no way is longer than the register allows', () => {
    for (const [i, from] of starts.entries()) {
      const ctx = roomContext('C-1-CS1', i + 7);
      ctx.player.feet = () => from;
      const game = new AttendanceRush(ctx, 'memory');
      expect(game.course.length).toBeLessThan(FAR + 60);
      game.dispose();
    }
  });
});

test('the motions run forward in time, and the fall leaves the ground once', () => {
  for (const m of [FALL, WINDMILL, PRESENT])
    for (const rows of Object.values(m.tracks))
      for (let i = 1; i < rows.length; i += 1)
        expect(rows[i]![0]!).toBeGreaterThan(rows[i - 1]![0]!);
  expect(fallHop(0)).toBe(0);
  expect(fallHop(FALL_HIT / 2 + 0.05)).toBeGreaterThan(0.15);
  expect(fallHop(FALL_HIT + 0.01)).toBe(0);
});
