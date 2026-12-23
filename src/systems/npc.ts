import type { Campus, Vec2 } from '../types/campus';
import { centroid } from './geometry-utils';
import { gateSpawn, inwardOf, pointInPolygon } from './campus-geometry';
import type { InteriorLayout, RoomLayout } from './interior';
import { toWorld } from './interior';
import { DAYS } from './time';

// M9 NPC population and daily plans (GAMEPLAY_SPEC §8). Pure and seeded:
// the same day always produces the same plans.

export type Archetype =
  | 'student'
  | 'faculty'
  | 'guard'
  | 'cafe_staff'
  | 'librarian'
  | 'medical'
  | 'shopkeeper';

export type Vec3 = [number, number, number];

/** Walking speed (m/s). One game minute is one real second at ×1, so this is
 * also metres per game minute: 200 m across campus takes about 2.5 game hours,
 * and plans have to allow for the walk. */
export const WALK_SPEED = 1.3;

/** A place to go and when to leave it (game minutes after midnight). */
export interface Activity {
  kind: 'arrive' | 'class' | 'lunch' | 'library' | 'work' | 'prayer' | 'leave';
  label: string;
  position: Vec3;
  /** Earliest start (game minutes). */
  from: number;
  /** Leave for the next activity at or after this time. */
  until: number;
  /** Queue at a counter before dwelling (cafe, library desk). */
  queue?: 'cafe' | 'library';
  /** Sit while dwelling (classes, meals). */
  sit?: boolean;
  /** Room id when inside a block (for checks and labels). */
  spaceId?: string;
}

export interface NpcDay {
  id: string;
  archetype: Archetype;
  body: 'male' | 'female';
  /** Where the NPC appears (just inside a gate) and when. */
  spawn: Vec3;
  spawnAt: number;
  activities: Activity[];
}

/** Small deterministic PRNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(r: () => number, list: readonly T[]): T =>
  list[Math.floor(r() * list.length)]!;
const between = (r: () => number, a: number, b: number) => a + r() * (b - a);

/**
 * Random point inside a room (inset from walls), at floor level. Room
 * rectangles can run past an irregular footprint, so with a footprint the
 * point (and a 1 m margin around it) must also be inside the building.
 */
export function pointInRoom(
  layout: InteriorLayout,
  room: RoomLayout,
  r: () => number,
  footprint?: Vec2[],
): Vec3 {
  const inset = 1;
  const inside = (x: number, z: number) =>
    !footprint ||
    [
      [0, 0],
      [inset, 0],
      [-inset, 0],
      [0, inset],
      [0, -inset],
    ].every(([dx, dz]) => pointInPolygon([x + dx!, z + dz!], footprint));
  let p: Vec2 = [room.anchor[0], room.anchor[2]];
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const u = between(
      r,
      room.rect.u0 + inset,
      Math.max(room.rect.u0 + inset, room.rect.u1 - inset),
    );
    const v = between(
      r,
      room.rect.v0 + inset,
      Math.max(room.rect.v0 + inset, room.rect.v1 - inset),
    );
    const q = toWorld(layout.frame, u, v);
    if (inside(q[0], q[1])) {
      p = q;
      break;
    }
  }
  return [p[0], room.anchor[1], p[1]];
}

export interface NpcWorldInfo {
  campus: Campus;
  layouts: InteriorLayout[];
  /** Walk between two places in game minutes (the simulation measures the
   * navmesh path); without it, a straight line plus an allowance for detours. */
  travel?: (from: Vec3, to: Vec3) => number;
}

const walkMinutes = (info: NpcWorldInfo, a: Vec3, b: Vec3) =>
  info.travel?.(a, b) ??
  (Math.hypot(a[0] - b[0], a[2] - b[2]) * 1.4 + Math.abs(a[1] - b[1]) * 4) /
    WALK_SPEED;

// The student day (placeholder times, OPEN_QUESTIONS #46). Class starts are
// the morning and afternoon slots of the generated timetable (timetable.ts).
const MORNING_STARTS = [8 * 60 + 30, 10 * 60] as const;
const AFTERNOON_STARTS = [14 * 60, 15 * 60 + 30] as const;
/** Share of students whose day begins with the first slot. */
const FIRST_SLOT_SHARE = 0.65;
const LUNCH_FROM = 12 * 60;
const LUNCH_LATEST = 13 * 60 + 20;
/** Nobody leaves the first class sooner than this. */
const MIN_CLASS = 50;
/** Slack for crowds and for the size of a room or lawn. */
const WALK_SLACK = 35;
const JUMMAH = {
  from: 12 * 60 + 50,
  latest: 13 * 60 + 15,
  until: 13 * 60 + 40,
};
/** Early risers walk in after this (the campus is quiet at night). */
/** Spots tried per cafe terrace or lawn. */
const OUTDOOR_SPOTS = 60;
const EARLIEST_SPAWN = 3 * 60 + 10;
/** Distance between people who share a room, a lawn or a counter (m). */
const ELBOW_ROOM = 0.8;

/** Set off from the gate in time to be at `to` by `from`. */
const spawnFor = (
  info: NpcWorldInfo,
  gate: Vec3,
  to: Vec3,
  from: number,
  early: number,
) => Math.max(EARLIEST_SPAWN, from - walkMinutes(info, gate, to) - early);

interface LunchPlace {
  label: string;
  /** Where the walk is measured to. */
  at: Vec3;
  spot: (r: () => number) => Vec3;
  /** Shortest useful visit (game minutes), including any queue. */
  stay: number;
  queue?: 'cafe';
  sit: boolean;
  spaceId?: string;
}

/** Random point inside an outdoor area. */
function pointInArea(polygon: Vec2[], r: () => number): Vec3 {
  const xs = polygon.map((p) => p[0]),
    zs = polygon.map((p) => p[1]);
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const x = between(r, Math.min(...xs), Math.max(...xs)),
      z = between(r, Math.min(...zs), Math.max(...zs));
    if (pointInPolygon([x, z], polygon)) return [x, 0, z];
  }
  return centroidXZ(polygon);
}

/** Places to eat in order of preference: the cafe with its counter, other
 * cafes in the campus data, then a packed lunch on a lawn. */
function lunchPlaces(info: NpcWorldInfo): LunchPlace[] {
  const cafe = roomById(info, 'F-G-CAFE');
  const outside = (kind: string) =>
    info.campus.areas.flatMap((a) =>
      a.kind === kind && a.polygon
        ? [{ label: a.label, polygon: a.polygon }]
        : [],
    );
  return [
    ...(cafe
      ? [
          {
            label: 'Lunch at the cafe',
            at: cafe.room.anchor as Vec3,
            spot: (r: () => number) => spotIn(info, cafe, r),
            stay: 30,
            queue: 'cafe' as const,
            sit: true,
            spaceId: cafe.room.spaceId,
          },
        ]
      : []),
    ...[...outside('cafe'), ...outside('lawn')].flatMap((a) => {
      // Fixed spots that can be walked to: trees, hedges and walls cut off
      // parts of an outdoor area.
      const draw = rng(hash(`lunch:${a.label}`));
      const gate = entryGates(info.campus)[0]?.position;
      const spots = Array.from({ length: OUTDOOR_SPOTS }, () =>
        pointInArea(a.polygon, draw),
      ).filter((p) => !gate || Number.isFinite(walkMinutes(info, gate, p)));
      const middle = centroidXZ(a.polygon);
      const at = [...spots].sort(
        (p, q) =>
          Math.hypot(p[0] - middle[0], p[2] - middle[2]) -
          Math.hypot(q[0] - middle[0], q[2] - middle[2]),
      )[0];
      return at
        ? [
            {
              label: `Lunch: ${a.label}`,
              at,
              spot: (r: () => number) => pick(r, spots),
              stay: 15,
              sit: false,
            },
          ]
        : [];
    }),
  ];
}

const roomsOf = (info: NpcWorldInfo, buildingIds: string[], kinds: string[]) =>
  info.layouts
    .filter((l) => buildingIds.includes(l.buildingId))
    .flatMap((l) =>
      l.floors.flatMap((f) =>
        f.rooms
          .filter((r) => kinds.includes(r.kind))
          .map((room) => ({ layout: l, room })),
      ),
    );
const footprintOf = (info: NpcWorldInfo, layout: InteriorLayout) =>
  info.campus.buildings.find((b) => b.id === layout.buildingId)?.footprint ??
  undefined;
const spotIn = (
  info: NpcWorldInfo,
  place: { layout: InteriorLayout; room: RoomLayout },
  r: () => number,
) => pointInRoom(place.layout, place.room, r, footprintOf(info, place.layout));
const roomById = (info: NpcWorldInfo, id: string) =>
  info.layouts
    .flatMap((l) =>
      l.floors.flatMap((f) => f.rooms.map((room) => ({ layout: l, room }))),
    )
    .find((x) => x.room.spaceId === id);

/** Points just inside each gate students can use (all but the Jummah gate). */
export function entryGates(campus: Campus): { id: string; position: Vec3 }[] {
  return campus.gates
    .filter((g) => g.position && g.heading !== undefined && !g.opens)
    .map((g) => {
      const [ix, iz] = inwardOf(g.heading!);
      return {
        id: g.id,
        position: [g.position![0] + ix * 4, 0, g.position![1] + iz * 4] as Vec3,
      };
    });
}

/** Students on campus that day (0 on Sundays, fewer on Saturdays). */
export const studentsFor = (day: number, pool: number) =>
  DAYS[day] === 'Sun'
    ? Math.round(pool * 0.05)
    : DAYS[day] === 'Sat'
      ? Math.round(pool * 0.3)
      : pool;

export const STUDENT_POOL = 110;
export const FACULTY = 8;

/** Every NPC's plan for one day (weekday from M5's clock). */
export function planDay(info: NpcWorldInfo, day: number): NpcDay[] {
  const { campus } = info;
  const gates = entryGates(campus);
  const origin = gateSpawn(campus);
  const fallbackGate: Vec3 = [origin.position[0], 0, origin.position[1]];
  const places = lunchPlaces(info);
  const leaveGate = (r: () => number) =>
    gates.length ? pick(r, gates).position : fallbackGate;
  const weekday = day <= 4;
  const friday = DAYS[day] === 'Fri';
  const cafe = roomById(info, 'F-G-CAFE');
  const library = roomById(info, 'E-G-LIBRARY');
  const masjid = campus.areas.find((a) => a.kind === 'masjid')?.polygon;
  const masjidPoint: Vec3 | undefined = masjid
    ? [...centroidXZ(masjid)]
    : undefined;
  const npcs: NpcDay[] = [];
  // Nobody stands or sits inside someone else: redraw a spot that is taken.
  const taken: Vec3[] = [];
  const free = (draw: () => Vec3): Vec3 => {
    let p = draw();
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const q = p;
      const clash = taken.some(
        (t) =>
          Math.abs(t[1] - q[1]) < 1 &&
          Math.hypot(t[0] - q[0], t[2] - q[2]) < ELBOW_ROOM,
      );
      if (!clash) break;
      p = draw();
    }
    taken.push(p);
    return p;
  };

  // Guards: one inside each gate, around the clock.
  campus.gates.forEach((g, i) => {
    if (!g.position || g.heading === undefined) return;
    const [ix, iz] = inwardOf(g.heading);
    const post: Vec3 = [
      g.position[0] + ix * 3 + iz * 3,
      0,
      g.position[1] + iz * 3 - ix * 3,
    ];
    npcs.push({
      id: `guard-${g.id}`,
      archetype: 'guard',
      body: i % 3 === 2 ? 'female' : 'male',
      spawn: post,
      spawnAt: 0,
      activities: [
        {
          kind: 'work',
          label: `${g.label} post`,
          position: post,
          from: 0,
          until: 24 * 60,
        },
      ],
    });
  });

  // Staff at fixed workplaces (opening hours are placeholders, OPEN_QUESTIONS #46).
  const staff: [
    Archetype,
    string,
    string | undefined,
    number,
    number,
    boolean,
  ][] = [
    [
      'cafe_staff',
      'cafe-1',
      cafe?.room.spaceId,
      7 * 60 + 30,
      21 * 60,
      day !== 6,
    ],
    ['cafe_staff', 'cafe-2', cafe?.room.spaceId, 8 * 60, 18 * 60, weekday],
    [
      'librarian',
      'library-1',
      library?.room.spaceId,
      8 * 60,
      20 * 60,
      day !== 6,
    ],
    ['medical', 'medical-1', 'C-G-MEDICAL', 8 * 60, 17 * 60, weekday],
  ];
  const atDesk = new Map<string, number>();
  for (const [archetype, id, spaceId, from, until, on] of staff) {
    if (!on || !spaceId) continue;
    const place = roomById(info, spaceId);
    if (!place) continue;
    const r = rng(hash(`${id}:${day}`));
    // Colleagues stand side by side along the counter, away from its queue
    // (which starts on the other side, see counters() in npc-world.ts).
    const colleagues = atDesk.get(spaceId) ?? 0;
    atDesk.set(spaceId, colleagues + 1);
    const [du, dv] = place.layout.frame.u;
    const [x, y, z] = place.room.anchor;
    const aside = colleagues * ELBOW_ROOM;
    const desk: Vec3 = [x - du * aside, y, z - dv * aside];
    taken.push(desk);
    const gate = leaveGate(r);
    npcs.push({
      id,
      archetype,
      body: r() < 0.5 ? 'male' : 'female',
      spawn: gate,
      spawnAt: spawnFor(info, gate, place.room.anchor, from, 5),
      activities: [
        {
          kind: 'work',
          label: place.room.name,
          position: desk,
          from,
          until,
          spaceId,
        },
        {
          kind: 'leave',
          label: 'Leave',
          position: leaveGate(r),
          from: until,
          until: until,
        },
      ],
    });
  }
  for (const area of campus.areas.filter(
    (a) => a.kind === 'shop' && a.polygon,
  )) {
    if (DAYS[day] === 'Sun') continue;
    const r = rng(hash(`shop-${area.id}:${day}`));
    const counter: Vec3 = [...centroidXZ(area.polygon!)];
    // A street-side shop (outside the wall) closes up rather than walking in.
    const street = campus.boundary.polygon
      ? !pointInPolygon([counter[0], counter[2]], campus.boundary.polygon)
      : false;
    npcs.push({
      id: `shopkeeper-${area.id}`,
      archetype: 'shopkeeper',
      body: 'male',
      spawn: counter,
      spawnAt: 8 * 60,
      activities: [
        {
          kind: 'work',
          label: area.label,
          position: counter,
          from: 8 * 60,
          until: 20 * 60,
        },
        ...(street
          ? []
          : [
              {
                kind: 'leave' as const,
                label: 'Leave',
                position: leaveGate(r),
                from: 20 * 60,
                until: 20 * 60,
              },
            ]),
      ],
    });
  }

  // Faculty: offices in F, teach one class, leave in the evening.
  const offices = roomById(info, 'F-1-FACULTYOFFICES');
  for (let i = 0; i < (weekday ? FACULTY : 0); i += 1) {
    const r = rng(hash(`faculty-${i}:${day}`));
    if (!offices) break;
    const teach = pick(r, roomsOf(info, ['C', 'D', 'B', 'F'], ['classroom']));
    const arrive = between(r, 7 * 60 + 30, 9 * 60);
    const activities: Activity[] = [
      {
        kind: 'work',
        label: 'Faculty Offices',
        position: free(() => spotIn(info, offices, r)),
        from: arrive,
        until: arrive + 120,
        spaceId: offices.room.spaceId,
      },
      {
        kind: 'class',
        label: `Teach in ${teach.room.code ?? teach.room.name}`,
        position: free(() => spotIn(info, teach, r)),
        from: 11 * 60,
        until: 12 * 60 + 30,
        spaceId: teach.room.spaceId,
      },
    ];
    if (friday && masjidPoint && r() < 0.8)
      activities.push({
        kind: 'prayer',
        label: 'Jummah',
        position: free(() => pointInArea(masjid!, r)),
        from: 12 * 60 + 50,
        until: 13 * 60 + 40,
      });
    activities.push(
      {
        kind: 'work',
        label: 'Faculty Offices',
        position: free(() => spotIn(info, offices, r)),
        from: 14 * 60,
        until: between(r, 16 * 60, 17 * 60 + 30),
        spaceId: offices.room.spaceId,
      },
      {
        kind: 'leave',
        label: 'Leave',
        position: leaveGate(r),
        from: 17 * 60,
        until: 17 * 60,
      },
    );
    const gate = leaveGate(r);
    npcs.push({
      id: `faculty-${i}`,
      archetype: 'faculty',
      body: r() < 0.6 ? 'male' : 'female',
      spawn: gate,
      spawnAt: spawnFor(info, gate, offices.room.anchor, arrive, 10),
      activities,
    });
  }

  // Students: gate → their block → class → lunch → class/library → leave.
  // Every step allows for the walk: they set off from the gate in time, and
  // eat at the first place that still gets them to the afternoon on time.
  const departments = campus.departments;
  for (let i = 0; i < studentsFor(day, STUDENT_POOL); i += 1) {
    const r = rng(hash(`student-${i}:${day}`));
    const department = departments[i % departments.length]!;
    const classes = roomsOf(info, department.buildingIds, ['classroom', 'lab']);
    if (!classes.length || !cafe) continue;
    const gate = pick(
      r,
      gates.length ? gates : [{ id: 'G5', position: fallbackGate }],
    );
    const start = MORNING_STARTS[r() < FIRST_SLOT_SHARE ? 0 : 1];
    const first = pick(r, classes);
    const second = pick(r, classes);
    const male = r() < 0.6;
    const prays = friday && male && masjidPoint !== undefined && r() < 0.7;
    const studies = library !== undefined && r() < 0.35;
    const afternoon = studies ? library : second;
    const lunchWish = LUNCH_FROM + between(r, 0, 30);

    // First place (then slot) without a late arrival; else the least late.
    let best: { place: LunchPlace; leave: number; next: number } | undefined;
    let bestLate = Infinity;
    for (const place of places) {
      const walk = walkMinutes(info, first.room.anchor, place.at);
      const leave = Math.min(
        LUNCH_FROM,
        Math.max(start + MIN_CLASS, lunchWish - walk),
      );
      const lunchAt = leave + walk;
      let ready = lunchAt + place.stay;
      let from = place.at;
      let late = Math.max(0, lunchAt - LUNCH_LATEST);
      if (prays) {
        ready += walkMinutes(info, from, masjidPoint);
        late += Math.max(0, ready - JUMMAH.latest);
        ready = Math.max(ready, JUMMAH.latest) + 15;
        from = masjidPoint;
      }
      ready += walkMinutes(info, from, afternoon.room.anchor) + WALK_SLACK;
      for (const next of AFTERNOON_STARTS) {
        const total = late + Math.max(0, ready - next);
        if (!best || total < bestLate) {
          best = { place, leave, next };
          bestLate = total;
        }
      }
      if (bestLate === 0) break;
    }
    if (!best) continue;
    const { place, leave, next } = best;
    const activities: Activity[] = [
      {
        kind: 'class',
        label: `Class in ${first.room.code ?? first.room.name}`,
        position: free(() => spotIn(info, first, r)),
        from: start,
        until: leave,
        sit: true,
        spaceId: first.room.spaceId,
      },
      {
        kind: 'lunch',
        label: place.label,
        position: free(() => place.spot(r)),
        from: LUNCH_FROM,
        until: LUNCH_LATEST + between(r, 10, 40),
        sit: place.sit,
        ...(place.queue ? { queue: place.queue } : {}),
        ...(place.spaceId ? { spaceId: place.spaceId } : {}),
      },
    ];
    if (prays)
      activities.push({
        kind: 'prayer',
        label: 'Jummah',
        position: free(() => pointInArea(masjid!, r)),
        from: JUMMAH.from,
        until: JUMMAH.until,
      });
    const until = next + between(r, 60, 120);
    if (studies)
      activities.push({
        kind: 'library',
        label: 'Library',
        position: free(() => spotIn(info, library, r)),
        from: next,
        until,
        queue: 'library',
        sit: true,
        spaceId: library.room.spaceId,
      });
    else
      activities.push({
        kind: 'class',
        label: `Class in ${second.room.code ?? second.room.name}`,
        position: free(() => spotIn(info, second, r)),
        from: next,
        until,
        sit: true,
        spaceId: second.room.spaceId,
      });
    const leaveAt = Math.max(until, 16 * 60 + between(r, 0, 240));
    activities.push({
      kind: 'leave',
      label: 'Leave',
      position: leaveGate(r),
      from: leaveAt,
      until: leaveAt,
    });
    npcs.push({
      id: `student-${i}`,
      archetype: 'student',
      body: male ? 'male' : 'female',
      spawn: gate.position,
      spawnAt: spawnFor(
        info,
        gate.position,
        first.room.anchor,
        start,
        between(r, 25, 40),
      ),
      activities,
    });
  }
  return npcs;
}

const centroidXZ = (polygon: Vec2[]): Vec3 => {
  const [x, z] = centroid(polygon);
  return [x, 0, z];
};

/** Stable 32-bit string hash for seeding. */
export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1)
    h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
