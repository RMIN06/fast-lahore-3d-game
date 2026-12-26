import type { NavMeshQuery } from 'recast-navigation';
import type { Vec3 } from '../types';
import { pointAlong, wayLength } from '../world/routes';

// What stands and walks in the way of somebody who is late: planned along the
// real way on the walking map, with a free gap beside everybody. Pure logic,
// tested on the real campus.

/** Shoulder room somebody needs who runs past (m). */
export const GAP = 0.95;
/** Nothing stands in the way before and after these (m). */
export const CLEAR_START = 13,
  CLEAR_END = 12;
const LOOK = 3;

export interface Free {
  /** Metres to the wall at the left and at the right of the way. */
  left: number;
  right: number;
}
export interface Walker {
  /** Metres along the way, and beside it (right is positive). */
  at: number;
  lat: number;
  /** Along the way (m/s); negative comes towards the player. */
  speed: number;
}
export type Mark =
  | {
      kind: 'crowd';
      at: number;
      who: 'pair' | 'stream' | 'group' | 'reader';
      /** Where they go to when somebody calls: beside the way (m). */
      aside: number;
      people: Walker[];
    }
  | {
      kind: 'wet';
      at: number;
      long: number;
      lat: number;
      wide: number;
      /** From the middle of it to where a runner cannot come any more (m). */
      edge: number;
    };

export interface Course {
  path: Vec3[];
  length: number;
  marks: Mark[];
}

const xyz = (x: number, y: number, z: number) => ({ x, y, z });
/** Room to both sides of a point of the way; 1.6 m without a walking map. */
export function freeAt(
  query: NavMeshQuery | undefined,
  at: readonly number[],
  yaw: number,
): Free {
  if (!query) return { left: 1.6, right: 1.6 };
  const [x, y, z] = at as Vec3;
  const near = query.findNearestPoly(xyz(x, y, z), {
    halfExtents: { x: 0.5, y: 1, z: 0.5 },
  });
  if (!near.success || !near.nearestRef) return { left: 0, right: 0 };
  // To the right of somebody who looks along the way.
  const rx = Math.cos(yaw),
    rz = -Math.sin(yaw);
  const side = (s: number) => {
    const hit = query.raycast(
      near.nearestRef,
      near.nearestPoint,
      xyz(x + rx * LOOK * s, y, z + rz * LOOK * s),
    );
    return hit.success ? Math.min(1, hit.t) * LOOK : 0;
  };
  return { left: side(-1), right: side(1) };
}

/** Is there room round a point beside these boxes: bins, benches, plants? */
export const clearOf =
  (
    things: readonly {
      center: readonly number[];
      halfExtents: readonly number[];
    }[],
  ) =>
  ([x, y, z]: Vec3, room: number): boolean =>
    !things.some(
      ({ center: c, halfExtents: h }) =>
        Math.abs(c[1]! - h[1]! - y) < 1 &&
        Math.hypot(c[0]! - x, c[2]! - z) < room + Math.max(h[0]!, h[2]!),
    );

const turnBetween = (a: number, b: number) =>
  Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** Flat and straight from a little before `at` to `long` metres behind it. */
export function plainAt(path: readonly Vec3[], at: number, long: number) {
  const first = pointAlong(path, at);
  for (let d = -1.5; d <= long + 1; d += 0.5) {
    const p = pointAlong(path, at + d);
    if (
      turnBetween(p.yaw, first.yaw) > 0.2 ||
      Math.abs(p.at[1] - first.at[1]) > 0.06 + Math.abs(d) * 0.045
    )
      return false;
  }
  return true;
}

export const WET_LONG = 3;
/** Metres one slides on behind the water. */
export const RUN_OUT = 3;
/** Nobody of the crowd walks farther than this from their place (m). */
export const ROAM = 6;
const WHO = ['stream', 'pair', 'reader', 'group'] as const;

export function planCourse(
  path: Vec3[],
  query: NavMeshQuery | undefined,
  random: () => number,
  /** Floors that can be mopped: indoors. */
  indoors: (at: Vec3) => boolean = () => true,
  /** Nothing of the furniture stands within `room` metres of this point. */
  clear: (at: Vec3, room: number) => boolean = () => true,
): Course {
  const length = wayLength(path);
  const marks: Mark[] = [];
  const end = length - CLEAR_END;
  let last = -Infinity,
    n = Math.floor(random() * WHO.length),
    wet = 0;
  // Nobody shall slide into a bin or a plant.
  const open = (at: number) => {
    for (let d = 0; d <= WET_LONG + RUN_OUT; d += 0.75)
      if (!clear(pointAlong(path, at + d).at, 0.8)) return false;
    return true;
  };
  // Water first: there are few places for it.
  for (let at = CLEAR_START + 5; at < end - WET_LONG && wet < 2; at += 1) {
    if (at < last + 34 || !plainAt(path, at, WET_LONG + RUN_OUT)) continue;
    const p = pointAlong(path, at + WET_LONG / 2);
    if (!indoors(p.at)) continue;
    const { left, right } = freeAt(query, p.at, p.yaw);
    const wide = left + right;
    if (wide < 1.3 || !open(at)) continue;
    marks.push({
      kind: 'wet',
      at,
      long: WET_LONG,
      lat: (right - left) / 2,
      wide: Math.min(3.6, wide + 0.5),
      edge: wide / 2,
    });
    last = at;
    wet += 1;
  }
  for (let at = CLEAR_START; at < end; at += 1) {
    if (
      marks.some((m) =>
        m.kind === 'wet'
          ? at > m.at - 9 && at < m.at + m.long + 8
          : Math.abs(m.at - at) < 10,
      ) ||
      !plainAt(path, at, 1.5)
    )
      continue;
    const p = pointAlong(path, at);
    const free = freeAt(query, p.at, p.yaw);
    // They only walk where it is straight and flat, and as wide as here.
    const roam =
      plainAt(path, at - ROAM, ROAM * 2) &&
      [-ROAM, -ROAM / 2, ROAM / 2, ROAM].every((d) => {
        const q = pointAlong(path, at + d);
        const f = freeAt(query, q.at, q.yaw);
        return f.left > free.left - 0.25 && f.right > free.right - 0.25;
      });
    const who = WHO[n % WHO.length]!;
    const crowd = crowdOf(who, at, free, random, roam);
    if (
      !crowd ||
      !crowd.people.every((w) => clear(beside(path, w.at, w.lat).at, 0.35))
    )
      continue;
    marks.push({ kind: 'crowd', at, who, ...crowd });
    n += 1;
    at += 3 + random() * 4;
  }
  marks.sort((a, b) => a.at - b.at);
  return { path, length, marks };
}

/** People with a gap beside them, or nothing when it is too narrow. */
function crowdOf(
  who: (typeof WHO)[number],
  at: number,
  { left, right }: Free,
  random: () => number,
  roam: boolean,
): { people: Walker[]; aside: number } | undefined {
  const wide = left + right;
  // Bodies stand 0.3 m from the walls at least.
  const from = -left + 0.3,
    to = right - 0.3;
  const count = who === 'reader' ? 1 : who === 'group' ? 3 : 2;
  const need = who === 'reader' || who === 'group' ? 0.35 : 0.95;
  if (wide < need + GAP + 0.6) return undefined;
  // They keep to one side; the gap is at the other one.
  const atRight = who === 'group' ? right > left : random() < 0.5;
  const edge = atRight ? to : from,
    into = atRight ? -1 : 1;
  const inner = Math.min(0.5, Math.max(0, wide - need - GAP - 0.6));
  // In a wide hall they stand right in the way, and one runs round them.
  const hall = wide > need + 2 * GAP + 1.8;
  const middle = Math.max(
    from + need,
    Math.min(to - need, atRight ? -0.15 : 0.15),
  );
  const people = Array.from({ length: count }, (_, i): Walker => {
    const step = who === 'group' ? (i === 1 ? 0.35 : 0) : i * 0.62;
    const lat = hall
      ? middle - into * step
      : edge + into * (step + (who === 'group' ? 0 : inner * random()));
    return {
      at: at + (who === 'group' ? (i - 1) * 0.75 : i * (random() * 0.5)),
      lat,
      speed: !roam
        ? 0
        : who === 'stream'
          ? -1.25 - random() * 0.2
          : who === 'pair'
            ? 0.75
            : who === 'reader'
              ? -0.55
              : 0,
    };
  });
  const aside = hall ? Math.max(from, Math.min(to, middle - into * 1.6)) : edge;
  return { people, aside };
}

/** The widest gap beside people at one place of the way (m). */
export function gapAt(free: Free, people: readonly Walker[]): number {
  const edges = [
    -free.left - 0.3,
    ...people.map((p) => p.lat).sort((a, b) => a - b),
    free.right + 0.3,
  ];
  let best = 0;
  for (let i = 1; i < edges.length; i += 1)
    best = Math.max(best, edges[i]! - edges[i - 1]! - 0.6);
  return best;
}

/** A point beside the way. */
export function beside(
  path: readonly Vec3[],
  at: number,
  lat: number,
): { at: Vec3; yaw: number } {
  const p = pointAlong(path, at);
  return {
    at: [
      p.at[0] + Math.cos(p.yaw) * lat,
      p.at[1],
      p.at[2] - Math.sin(p.yaw) * lat,
    ],
    yaw: p.yaw,
  };
}
