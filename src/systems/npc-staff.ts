import { inwardOf, pointInPolygon } from './campus-geometry';
import type { InteriorLayout, RoomLayout } from './interior';
import { hasDoorLeaf, toWorld } from './interior';
import type { Activity, NpcDay, NpcWorldInfo, Vec3 } from './npc';

// The people who keep the campus going: a guard who walks his round day and night,
// two gardeners on the lawns and two cleaners in the halls. Invented people; their
// hours are placeholders (docs/OPEN_QUESTIONS.md #46). Where they go comes from the
// gates, lawns and halls of the campus data.

export interface StaffTools {
  /** Minutes on foot between two places; Infinity where there is no way. */
  walk: (from: Vec3, to: Vec3) => number;
  /** 0..1 by name, the same every time on the same day. */
  roll: (name: string) => number;
  /** Is somebody standing here all day already? */
  taken: (at: Vec3) => boolean;
  /** Points of the lawns that can be walked to. */
  lawns: readonly Vec3[];
  /** On Lahore time: stays are as long as real ones. */
  real: boolean;
  /** Where they come from and go home to. */
  gate: Vec3;
}

type Stop = Pick<Activity, 'position'> &
  Partial<Pick<Activity, 'yaw' | 'spaceId'>>;

/** Inside a gate, away from the guard who stands there (m). */
const INSIDE_GATE = 9;
/** A stop of the round lasts so long (minutes), on Lahore time and on a fast day. */
const LOOKS = [0.5, 1.4] as const,
  LOOKS_FAST = [4, 9] as const;
/** One lawn bed, and one piece of a hall. */
const BED = [2.5, 6] as const,
  SWEEP = [1.2, 2.6] as const,
  WORK_FAST = [14, 26] as const;
/** So far from the doors one sweeps (m), and between two doors of one hall at most so far. */
const OFF_THE_WALL = 1.7,
  NEXT_DOOR = 14;
/** Gardeners go to the nearest of the next beds, not across the campus every time. */
const BEDS = 9;

const metres = (a: Vec3, b: Vec3) =>
  Math.hypot(a[0] - b[0], a[2] - b[2]) + 6 * Math.abs(a[1] - b[1]);

/** The nearest first, from one to the next, each with a way there and back. */
function chain(
  from: Vec3,
  stops: readonly Stop[],
  walk: StaffTools['walk'],
): Stop[] {
  const left = [...stops];
  const out: Stop[] = [];
  let at = from;
  while (left.length) {
    left.sort((a, b) => metres(a.position, at) - metres(b.position, at));
    const next = left.shift()!;
    if (
      !Number.isFinite(walk(at, next.position)) ||
      !Number.isFinite(walk(next.position, at))
    )
      continue;
    out.push(next);
    at = next.position;
  }
  return out;
}

/** From stop to stop, again and again, from one hour to another. */
function round(
  label: string,
  tool: Activity['tool'],
  stops: readonly Stop[],
  from: number,
  until: number,
  stay: (stop: number) => number,
  walk: StaffTools['walk'],
): Activity[] {
  const out: Activity[] = [];
  let at = from;
  for (let k = 0; at < until && stops.length; k += 1) {
    const stop = stops[k % stops.length]!;
    const end = Math.min(until, at + stay(k));
    out.push({
      kind: 'work',
      label,
      ...stop,
      ...(tool ? { tool } : {}),
      from: at,
      until: end,
    });
    const next = stops[(k + 1) % stops.length]!;
    at = end + walk(stop.position, next.position);
  }
  return out;
}

/** Pieces of the halls of one floor: between two doors on the same side, off the wall. */
function hallStops(
  layout: InteriorLayout,
  rooms: readonly RoomLayout[],
): Stop[] {
  const doors = rooms.filter((r) => hasDoorLeaf(r) && r.kind !== 'stairs');
  const out: Stop[] = [];
  for (const [i, a] of doors.entries())
    for (const b of doors.slice(i + 1)) {
      const { doorFacing: f } = a;
      if (f.u * b.doorFacing.u + f.v * b.doorFacing.v < 0.9) continue;
      const du = b.door.u - a.door.u,
        dv = b.door.v - a.door.v;
      // The same wall, and far enough apart that neither door is in the way.
      if (Math.abs(du * f.u + dv * f.v) > 0.5) continue;
      const d = Math.hypot(du, dv);
      if (d < 3 || d > NEXT_DOOR) continue;
      const [x, z] = toWorld(
        layout.frame,
        a.door.u + du / 2 + f.u * OFF_THE_WALL,
        a.door.v + dv / 2 + f.v * OFF_THE_WALL,
      );
      const [alongX, alongZ] = toWorld(
        layout.frame,
        a.door.u + f.u * OFF_THE_WALL,
        a.door.v + f.v * OFF_THE_WALL,
      );
      out.push({
        position: [x, a.anchor[1], z],
        // Along the hall.
        yaw: Math.atan2(-(alongX - x), -(alongZ - z)),
      });
      break;
    }
  return out;
}

/** Adds the guard on his round, the gardeners and the cleaners to the people of a day. */
export function* addStaff(
  info: NpcWorldInfo,
  day: number,
  npcs: NpcDay[],
  tools: StaffTools,
): Generator<undefined, void> {
  const { campus, layouts } = info;
  const { walk, roll, real, gate } = tools;
  const lasting =
    (
      name: string,
      real_: readonly [number, number],
      fast: readonly [number, number] = WORK_FAST,
    ) =>
    (k: number) => {
      const [least, most] = real ? real_ : fast;
      return least + roll(`${name}:${k}`) * (most - least);
    };
  const free = (s: Stop) => !tools.taken(s.position);

  // The round: past every gate and across every lawn, all day and all night.
  const posts = campus.gates.flatMap((g): Stop[] => {
    if (!g.position || g.heading === undefined) return [];
    const [ix, iz] = inwardOf(g.heading);
    return [
      {
        position: [
          g.position[0] + ix * INSIDE_GATE - iz * 2,
          0,
          g.position[1] + iz * INSIDE_GATE + ix * 2,
        ],
      },
    ];
  });
  const lawns = campus.areas.flatMap((a): Stop[] => {
    const inside =
      a.kind === 'lawn' && a.polygon
        ? tools.lawns.find((p) => pointInPolygon([p[0], p[2]], a.polygon!))
        : undefined;
    return inside ? [{ position: inside }] : [];
  });
  const stops = chain(gate, [...posts, ...lawns].filter(free), walk);
  yield;
  if (stops.length > 1)
    npcs.push({
      id: 'guard-round',
      archetype: 'guard',
      body: 'male',
      spawn: stops[0]!.position,
      spawnAt: 0,
      activities: round(
        'On the round',
        undefined,
        stops,
        0,
        24 * 60,
        lasting('round', LOOKS, LOOKS_FAST),
        walk,
      ),
    });
  yield;
  // Nobody gardens or sweeps on a Sunday.
  if (day === 6) return;

  const worker = (
    id: string,
    archetype: 'gardener' | 'cleaner',
    label: string,
    places: readonly Stop[],
    from: number,
    until: number,
    stay: (k: number) => number,
  ) => {
    const [first] = places;
    if (!first) return;
    const activities = round(
      label,
      archetype === 'gardener' ? 'can' : 'broom',
      places,
      from,
      until,
      stay,
      walk,
    );
    activities.push({
      kind: 'leave',
      label: 'Leave',
      position: gate,
      from: until,
      until,
    });
    npcs.push({
      id,
      archetype,
      body: 'male',
      spawn: gate,
      spawnAt: Math.max(0, from - walk(gate, first.position) - 2),
      activities,
    });
  };

  // Gardeners: one bed after the other, in the cool hours.
  const beds = [...tools.lawns].map((position, i) => ({
    position,
    order: roll(`bed:${i}`),
  }));
  beds.sort((a, b) => a.order - b.order);
  for (const [i, [from, until]] of (
    [
      [6 * 60 + 40, 11 * 60 + 15],
      [15 * 60 + 10, 18 * 60],
    ] as const
  ).entries()) {
    const mine = beds
      .slice(i * BEDS, (i + 1) * BEDS)
      .map(({ position }, k): Stop => ({
        position,
        yaw: roll(`bed-yaw:${i}:${k}`) * 2 * Math.PI,
      }))
      .filter(free);
    worker(
      `gardener-${i}`,
      'gardener',
      'Waters the plants',
      chain(gate, mine, walk),
      from,
      until,
      lasting(`garden-${i}`, BED),
    );
    yield;
  }

  // Cleaners: the halls while everybody sits in class, and again when the rooms are empty.
  const halls = layouts
    .map((layout) => ({
      layout,
      stops: layout.floors.flatMap((f) => hallStops(layout, f.rooms)),
    }))
    .filter((h) => h.stops.length)
    .sort((a, b) => b.stops.length - a.stops.length);
  for (const [i, [from, until]] of (
    [
      [7 * 60 + 30, 15 * 60],
      [15 * 60 + 30, 21 * 60 + 15],
    ] as const
  ).entries()) {
    const own = halls
      .filter((_, k) => k % 2 === i)
      .flatMap((h) => h.stops)
      .filter(free);
    worker(
      `cleaner-${i}`,
      'cleaner',
      'Sweeps the hall',
      chain(gate, own, walk),
      from,
      until,
      lasting(`clean-${i}`, SWEEP),
    );
    yield;
  }
}
