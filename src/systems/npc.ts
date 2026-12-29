import keepers from '../../data/details/keepers.json';
import drawn from '../../data/details/seats.json';
import type { Campus, Vec2 } from '../types/campus';
import { centroid } from './geometry-utils';
import { gateSpawn, inwardOf, pointInPolygon } from './campus-geometry';
import type { InteriorLayout, RoomLayout } from './interior';
import { toWorld } from './interior';
import { addVisits } from './npc-friends';
import type { Circle } from './npc-friends';
import { addPrayers, jummahRows } from './npc-prayer';
import type { PrayerPlace } from './npc-prayer';
import {
  CHANGE_OVER_REAL,
  Chairs,
  CLASS_SIZE,
  dealt,
  SMALL_CLASS,
} from './npc-rooms';
import type { StudyRoom } from './npc-rooms';
import { addStaff } from './npc-staff';
import { JUMMAH_BEGINS } from './prayer-times';
import { atOnce } from './slices';
import { DAYS, parseTime } from './time';

// M9 NPC population and daily plans (GAMEPLAY_SPEC §8). Pure and seeded:
// the same day always produces the same plans.

/** Shopkeepers who stand somewhere else than in the middle of their stall. */
const KEEPERS: Record<string, { person: string; at?: number[] } | undefined> =
  keepers.keepers;

export type Archetype =
  | 'student'
  | 'faculty'
  | 'guard'
  | 'cafe_staff'
  | 'librarian'
  | 'medical'
  | 'shopkeeper'
  | 'gardener'
  | 'cleaner';

export type Vec3 = [number, number, number];

/** Walking speed (m/s). One game minute is one real second at ×1, so this is
 * also metres per game minute: 200 m across campus takes about 2.5 game hours,
 * and plans have to allow for the walk. */
export const WALK_SPEED = 1.3;

/** A place to go and when to leave it (game minutes after midnight). */
export interface Activity {
  kind:
    | 'arrive'
    | 'class'
    | 'break'
    | 'lunch'
    | 'evening'
    | 'library'
    | 'work'
    | 'prayer'
    | 'leave';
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
  /** Looks this way (three.js yaw), exactly at `position`: a real chair, or a post behind a counter. */
  yaw?: number;
  /** Room id when inside a block (for checks and labels). */
  spaceId?: string;
  /** A prayer that all in the row begin and end together (game minutes). */
  prayer?: { begins: number; ends: number };
  /** Where to be instead when it rains, for places under the open sky. */
  dry?: { position: Vec3; spaceId: string; sit: boolean; yaw?: number };
  /** Where a teacher stands in the room now. */
  post?: 'lectern' | 'board' | 'front';
  /** What stands before the chair. */
  desk?: Desk;
  /** When the lesson really begins: `from` is the time somebody means to be there. */
  bell?: number;
  /** What they have in the hand for their work. */
  tool?: 'broom' | 'can';
}

/** A desk of a classroom, a chair with a small plate to write on, a computer, a reading table. */
export type Desk = 'desk' | 'tablet' | 'pc' | 'table';

/** A place to sit or stand at, and the way one looks there. */
export interface Seat {
  position: Vec3;
  yaw: number;
  desk?: Desk;
}

/** What stands in the F-Block cafe, as far as guests and staff need to know. */
export interface CafeRoom {
  /** Chairs that can be reached and left again, by table. */
  tables: Seat[][];
  /** Middle of the counter; it looks at the guests. */
  counter: Seat;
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
  /** Is this spot paved (path, terrace, court)? Known only with a navmesh. */
  paved?: (at: Vec3) => boolean;
  /** Real seconds in one game minute: 1 on a fast day, 60 on Lahore time. */
  minute?: number;
  /** The furniture of the cafe; without it guests sit anywhere in the room. */
  cafe?: CafeRoom | undefined;
  /** Desks, computers and lecterns; without them people sit anywhere in a room. */
  rooms?:
    | {
        of: ReadonlyMap<string, StudyRoom>;
        /** Can one walk to this place in the room and back? */
        usable: (spaceId: string, place: Vec3) => boolean;
      }
    | undefined;
  /** Mats people can pray on; without them only Jummah is prayed. */
  prayerPlaces?: readonly PrayerPlace[] | undefined;
  /** Does somebody who stands here stand in a door? */
  inDoor?: ((at: Vec3) => boolean) | undefined;
}

const walkMinutes = (info: NpcWorldInfo, a: Vec3, b: Vec3) =>
  info.travel?.(a, b) ??
  (Math.hypot(a[0] - b[0], a[2] - b[2]) * 1.4 + Math.abs(a[1] - b[1]) * 4) /
    WALK_SPEED /
    (info.minute ?? 1);
/** On Lahore time nobody needs hours to cross the campus: plans get tighter. */
const realTime = (info: NpcWorldInfo) => (info.minute ?? 1) > 10;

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
/** Slack for crowds and for the size of a room or lawn, on a fast day and on Lahore time. */
const WALK_SLACK = 35,
  WALK_SLACK_REAL = 5;
/** Share of the students not going to Jummah who have lunch in the F-Block cafe, on a fast
 * day and on Lahore time. */
const CAFE_SHARE = 0.44,
  CAFE_SHARE_REAL = 0.55;
/** On a fast day a step takes a minute, so a line for all would never end: this share
 * queues, the others go straight to the table (their friends bring the food). */
const LINE_SHARE = 0.5;
/** After a class some stay on their chair until it is time to go (min), after the last one perhaps till night. */
const STAYS = 60,
  NIGHT = 24 * 60;
/** Its rush (placeholder times, OPEN_QUESTIONS #46): guests come one after the other, and
 * those without a class at 14:00 leave one after the other. */
const RUSH = {
  from: 12 * 60,
  full: 12 * 60 + 50,
  thins: 14 * 60 + 5,
  over: 14 * 60 + 50,
};
/** Share of guests with a class soon after lunch, on a fast day and on Lahore time. */
const CLASS_AFTER = 0.3,
  CLASS_AFTER_REAL = 0.5;
/** Shortest lunch that is worth the way (minutes). */
const SHORT_LUNCH = 40;
/** Share of guests who fetch a tea later on (on a fast day the way to the counter is long),
 * and how long before and after it they sit. */
const TEA_SHARE = 0.4,
  TEA_SHARE_REAL = 0.7,
  TEA_AFTER = 20,
  TEA_BEFORE = 25;
/** Friends at one cafe table; 0 keeps a table free. */
const COMPANY = [4, 3, 4, 2, 3, 4, 0, 4, 3, 2] as const;
/** The best tables are this far in front of the counter, on the side of the doors (m) ... */
const TABLES_AHEAD = 7,
  /** ... and one this much further away can be as popular as a near one. */
  TABLE_TASTE = 5;
/** Chairs kept for the evening, so that nobody sits down on somebody. */
const EVENING_CHAIRS = 30;
/** Friends who stand outside: groups of this many, … */
const CIRCLES = [2, 3, 2, 4, 3, 2],
  /** … a hand's reach from each other (m). */
  FRIENDS_APART = 0.95,
  /** Floor behind each of them (m). */
  BEHIND_FRIENDS = 0.35;
/** Staff stand this far behind the middle of the counter, and this far apart (m). */
const BEHIND_COUNTER = 0.85,
  ALONG_COUNTER = 1.5;
/** Share of students who meet friends after class, if that lasts this long (minutes). */
const EVENING_SHARE = 0.75,
  EVENING_MIN = 20,
  LATEST_LEAVE = 5.5 * 60; // after 16:00
/** Day of the week: Friday. Before Jummah nobody lingers with friends. */
const FRIDAY = 4;
/** Between two classes on Lahore time friends meet outside: they come one after the other
 * from the first time on, and are back in class at the second (minutes). */
const BREAKS = [
    { from: 9 * 60 + 42, spread: 10, until: 10 * 60 + 4, share: 0.6 },
    { from: 11 * 60 + 15, spread: 9, until: 11 * 60 + 34, share: 0.8 },
  ] as const,
  /** Whoever begins at 10:00 comes this much earlier, first and last (minutes). */
  BEFORE_CLASS = [11, 22] as const,
  BEFORE_CLASS_SHARE = 0.85,
  /** Nobody goes out for less than this (minutes, with the way back into the class). */
  SHORTEST_BREAK = 8;
const JUMMAH = {
  from: 12 * 60 + 52,
  latest: 13 * 60 + 15,
  until: 13 * 60 + 40,
  /** The prayer itself on Lahore time; before it people sit and listen. */
  begins: JUMMAH_BEGINS,
  ends: 13 * 60 + 22,
};
/** They come one after the other within this time, and stay this long at least (minutes). */
const JUMMAH_ARRIVE = 12,
  JUMMAH_LEAVE = 8,
  JUMMAH_LEAST = 10;
/** Nobody is at a gate with opening hours sooner than this after it opens, or later than that before it closes. */
const GATE_OPENED = 3,
  GATE_CLOSES = 7,
  /** On a fast day, where the crowd at the gate alone takes some minutes. */
  GATE_CLOSES_FAST = 11;
/** Spots tried per cafe terrace or lawn, and paved ones that are enough. */
const OUTDOOR_SPOTS = 160,
  ENOUGH_SPOTS = 12;
/** Early risers walk in after this (the campus is quiet at night). */
const EARLIEST_SPAWN = 3 * 60 + 10;
/** Distance between people who share a room, a lawn or a counter (m). */
const ELBOW_ROOM = 0.8;
/** About this share of the students has a class in the afternoon. */
const AFTERNOON_SHARE = 0.65;
/** In a class people sit about this far from the board (m), and friends near each other:
 * a whole desk is as popular (m) as its two chairs together. */
const GOOD_VIEW = 4.2,
  DESK_TASTE = 2.4,
  CHAIR_TASTE = 0.9;
/** A teacher stays at the lectern, the board or before the class for this long (minutes). */
const POST_REAL = [0.8, 2.2] as const,
  POST_FAST = [9, 16] as const;
/** On Lahore time the classes change rooms between these: the end of one lesson, the bell of the next. */
const CHANGES = [
  { end: 9 * 60 + 50, bell: 10 * 60 },
  { end: 11 * 60 + 20, bell: 11 * 60 + 30 },
] as const;
/** The bells, to know who is late. */
const BELLS = [8 * 60 + 30, 10 * 60, 11 * 60 + 30, 14 * 60, 15 * 60 + 30];
/** Length of a lesson (minutes); whoever is in it for less than this stays in the old room. */
const LESSON_LONG = 80,
  WORTH_IT = 22;
/** They leave the room one after the other within this time, and mean to be there so long after `EARLY_REAL` before the bell. */
const LEAVES = 3.5,
  COMES = [0.4, 4.4] as const;
/** This share comes at the last moment, and has to run for it. */
const LATE_SHARE = 0.14,
  LATE = [5.1, 6] as const;
/** On Lahore time a teacher begins this long after the students (minutes) and ends before lunch. */
const TEACHER_AFTER = 2,
  LESSON = 80;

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

/** Which chairs of the cafe are for whom: groups of friends at lunch, the evening, and rain. */
function seatingPlan(cafe: CafeRoom | undefined, day: number) {
  const dice = rng(hash(`tables:${day}`));
  const plan = {
    lunch: [] as Seat[],
    evening: [] as Seat[],
    rain: [] as Seat[],
  };
  const spare: Seat[] = [];
  const { position, yaw } = cafe?.counter ?? { position: [0, 0, 0], yaw: 0 };
  const cx = position[0]! - Math.sin(yaw) * TABLES_AHEAD,
    cz = position[2]! - Math.cos(yaw) * TABLES_AHEAD;
  const tables = (cafe?.tables ?? [])
    .map((chairs) => {
      const [x, , z] = chairs[0]?.position ?? [Infinity, 0, 0];
      return { chairs, far: Math.hypot(x - cx, z - cz) + dice() * TABLE_TASTE };
    })
    .sort((a, b) => a.far - b.far);
  for (const { chairs } of tables) {
    const size = pick(dice, COMPANY);
    const order = chairs
      .map((chair) => ({ chair, at: dice() }))
      .sort((a, b) => a.at - b.at)
      .map((x) => x.chair);
    plan.lunch.push(...order.slice(0, size));
    spare.push(...order.slice(size));
  }
  plan.evening = spare.slice(0, EVENING_CHAIRS);
  plan.rain = spare.slice(EVENING_CHAIRS);
  return plan;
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

/** Outdoor places for lunch: the same points of a terrace or lawn every day. */
const outdoorSpots = (area: { label: string; polygon: Vec2[] }): Vec3[] => {
  const draw = rng(hash(`lunch:${area.label}`));
  return Array.from({ length: OUTDOOR_SPOTS }, () =>
    pointInArea(area.polygon, draw),
  );
};
const outdoorPlaces = (campus: Campus, kind: string) =>
  campus.areas.flatMap((a) =>
    a.kind === kind && a.polygon
      ? [{ label: a.label, polygon: a.polygon }]
      : [],
  );

/** Every point `planDay` may ask about for an outdoor lunch, to look at beforehand. */
export const lunchSpots = (
  campus: Campus,
  kinds: readonly string[] = ['cafe', 'lawn'],
): Vec3[] =>
  kinds.flatMap((kind) => outdoorPlaces(campus, kind).flatMap(outdoorSpots));

/** Places to eat in order of preference: the cafe with its counter, other
 * cafes in the campus data, then a packed lunch on a lawn. */
function lunchPlaces(info: NpcWorldInfo): LunchPlace[] {
  const cafe = roomById(info, 'F-G-CAFE');
  const outside = (kind: string) => outdoorPlaces(info.campus, kind);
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
      const gate = entryGates(info.campus)[0]?.position;
      let spots = outdoorSpots(a).filter(
        // There and back: from a gap between two hedges nobody gets out again.
        (p) =>
          !gate ||
          (Number.isFinite(walkMinutes(info, gate, p)) &&
            Number.isFinite(walkMinutes(info, p, gate))),
      );
      // Stand on the paths and terraces, not in the grass between the plants.
      const paved = spots.filter((p) => info.paved?.(p));
      if (paved.length >= ENOUGH_SPOTS) spots = paved;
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

/** Distance on the ground; another floor counts as a detour. */
const far = (a: Vec3, b: Vec3) =>
  Math.hypot(a[0] - b[0], a[2] - b[2]) + 6 * Math.abs(a[1] - b[1]);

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

type Place = { layout: InteriorLayout; room: RoomLayout };

/** What the dice say about one student before lunch is arranged. */
interface Student {
  i: number;
  r: () => number;
  gate: Vec3;
  start: number;
  first: Place;
  second: Place;
  male: boolean;
  prays: boolean;
  studies: boolean;
  lunchWish: number;
  /** Rooms of the lessons at 8:30, 10:00 and 11:30, on Lahore time. */
  hours?: Place[];
  /** Another lesson after the one in the afternoon. */
  third?: Place;
}

/** A student who has lunch in the F-Block cafe, and how the day fits around that. */
interface Guest {
  gate: Vec3;
  first: Place;
  second: Place;
  /** End of the first class; then in the cafe from .. until. */
  leave: number;
  from: number;
  until: number;
  /** Gets up for a tea at this time. */
  tea?: number;
  /** Start of what follows; nothing for a free afternoon. */
  next?: number;
  studies: boolean;
  chair?: Seat | undefined;
  /** Fetches the food, so stands in the line first. */
  queues: boolean;
}

/**
 * Who has lunch in the F-Block cafe today: a fixed share, so that it is as full
 * every day. On a fast day the walk from the other blocks would take until the
 * afternoon, so guests have their classes in the cafe's own block then, whatever
 * they study (a guess, like all rooms of the timetable).
 */
function chooseGuests(
  info: NpcWorldInfo,
  day: number,
  students: Student[],
  cafe: Place,
): Student[] {
  const real = realTime(info);
  const eager = (s: Student) =>
    (!real && s.first.layout !== cafe.layout ? 1 : 0) +
    hash(`cafe:${s.i}:${day}`) / 2 ** 32;
  const free = students.filter((s) => !s.prays);
  const count = free.length * (real ? CAFE_SHARE_REAL : CAFE_SHARE);
  return free.sort((a, b) => eager(a) - eager(b)).slice(0, Math.round(count));
}

/** How their day fits around the lunch. */
function cafeGuests(
  info: NpcWorldInfo,
  day: number,
  chosen: Student[],
  { cafe, library }: { cafe: Place; library: Place | undefined },
  chairs: Seat[],
): Map<number, Guest> {
  const real = realTime(info),
    slack = real ? WALK_SLACK_REAL : WALK_SLACK,
    table = cafe.room.anchor;
  const guests = chosen.map((s): [number, Guest] => {
    const dice = rng(hash(`guest:${s.i}:${day}`));
    const { first, second } = s;
    let { gate } = s;
    if (!real) {
      // Not through a gate from which nobody would be there in time.
      const inTime = entryGates(info.campus).filter(
        (g) =>
          walkMinutes(info, g.position, first.room.anchor) + WALK_SLACK <
          s.start - EARLIEST_SPAWN,
      );
      if (inTime.length && !inTime.some((g) => far(g.position, gate) < 1))
        gate = pick(dice, inTime).position;
    }
    const walk = walkMinutes(info, first.room.anchor, table);
    const leave = Math.max(
      s.start + MIN_CLASS,
      between(dice, RUSH.from, RUSH.full) - walk,
    );
    const from = leave + walk;
    let until = between(dice, RUSH.thins, RUSH.over),
      next: number | undefined,
      studies = s.studies;
    // Some have to be in class again soon, if there is time to eat before it.
    const soon = AFTERNOON_STARTS[real ? 0 : 1],
      off =
        soon -
        walkMinutes(info, table, second.room.anchor) -
        slack -
        between(dice, 0, 10);
    if (
      dice() < (real ? CLASS_AFTER_REAL : CLASS_AFTER) &&
      off - from > SHORT_LUNCH
    ) {
      until = off;
      next = soon;
      studies = false;
    } else if (studies && library)
      next = until + walkMinutes(info, table, library.room.anchor);
    else if (real) next = AFTERNOON_STARTS[1];
    const tea = between(dice, from + TEA_AFTER, until - TEA_BEFORE);
    return [
      s.i,
      {
        gate,
        first,
        second,
        leave,
        from,
        until,
        ...(dice() < (real ? TEA_SHARE_REAL : TEA_SHARE) &&
        until - from > TEA_AFTER + TEA_BEFORE
          ? { tea }
          : {}),
        ...(next === undefined ? {} : { next }),
        studies,
        queues: real || dice() < LINE_SHARE,
      },
    ];
  });
  // Who comes at the same time sits at the same table, the best tables first.
  guests
    .map(([, guest]) => guest)
    .sort((a, b) => a.from - b.from)
    .forEach((guest) => {
      guest.chair = chairs.shift();
    });
  return new Map(guests);
}

/**
 * Who has which class where: students of a department who begin at the same time sit
 * in one room, about CLASS_SIZE of them, so that some rooms are full of life and
 * others are empty. Sets `first` and `second` of every student.
 */
function formClasses(
  info: NpcWorldInfo,
  day: number,
  students: readonly Student[],
  roomsFor: (student: Student) => { key: string; rooms: Place[] },
): void {
  for (const half of ['first', 'second'] as const) {
    const share = half === 'first' ? 1 : AFTERNOON_SHARE;
    const groups = new Map<string, { rooms: Place[]; who: Student[] }>();
    const add = (key: string, rooms: Place[], who: Student[]) => {
      const group = groups.get(key) ?? { rooms, who: [] };
      group.who.push(...who);
      groups.set(key, group);
    };
    for (const s of students) {
      const { key, rooms } = roomsFor(s);
      add(half === 'first' ? `${key}|${s.start}` : key, rooms, [s]);
    }
    // A few who begin at another time join the bigger class of their department.
    for (const [key, group] of [...groups]) {
      const [name] = key.split('|');
      const other = [...groups].find(
        ([k, g]) =>
          k !== key &&
          k.split('|')[0] === name &&
          g.who.length >= group.who.length,
      );
      if (group.who.length >= SMALL_CLASS || !other) continue;
      other[1].who.push(...group.who);
      groups.delete(key);
    }
    const used = new Set<string>();
    const later = [new Set<string>(), new Set<string>()];
    for (const [key, { rooms, who }] of groups) {
      const taste = (p: Place) =>
        hash(`class:${key}:${half}:${day}:${p.room.spaceId}`);
      const order = [...rooms].sort((a, b) => taste(a) - taste(b));
      const count = Math.round((who.length * share) / CLASS_SIZE);
      for (const group of dealt(who, count)) {
        // Room for all of them, and a chair or two for a player who comes along.
        const need = Math.ceil(group.length * share) + 2;
        const fits = (p: Place) =>
          !info.rooms ||
          (info.rooms.of.get(p.room.spaceId)?.seats.length ?? 0) >= need;
        const room =
          order.find((p) => !used.has(p.room.spaceId) && fits(p)) ??
          order.find(fits) ??
          order[0]!;
        used.add(room.room.spaceId);
        /** Where they go next: a room of the same department nobody else has then. */
        const next = (now: Place, taken: Set<string>): Place => {
          const other =
            order.find(
              (p) =>
                p.room !== now.room &&
                p.room !== room.room &&
                !taken.has(p.room.spaceId) &&
                !(half === 'first' && used.has(p.room.spaceId)) &&
                fits(p),
            ) ?? now;
          taken.add(other.room.spaceId);
          return other;
        };
        for (const s of group) s[half] = room;
        if (!realTime(info)) continue;
        if (half === 'second') {
          const third = next(room, later[0]!);
          for (const s of group) s.third = third;
          continue;
        }
        // Whoever begins at 10:00 starts where the others go then.
        const begins = Math.min(...group.map((s) => s.start));
        const ten = begins >= CHANGES[0].bell ? room : next(room, later[0]!),
          noon = next(ten, later[1]!);
        for (const s of group) {
          s.hours = [room, ten, noon];
          if (s.start >= CHANGES[0].bell) s.first = ten;
        }
      }
    }
  }
}

/** Where the staff stand: behind the counter, side by side, looking at the guests. */
function behindCounter({ position, yaw }: Seat, colleague: number): Vec3 {
  const [x, y, z] = position;
  const ahead: Vec2 = [-Math.sin(yaw), -Math.cos(yaw)];
  const along = (colleague - 0.5) * ALONG_COUNTER;
  return [
    x - ahead[0] * BEHIND_COUNTER - ahead[1] * along,
    y,
    z - ahead[1] * BEHIND_COUNTER + ahead[0] * along,
  ];
}

/** Every NPC's plan for one day (weekday from M5's clock). */
export const planDay = (info: NpcWorldInfo, day: number): NpcDay[] =>
  atOnce(planDaySteps(info, day));

/** The same in small steps, for `inSlices`: a pause after every person. */
export function* planDaySteps(
  info: NpcWorldInfo,
  day: number,
): Generator<undefined, NpcDay[]> {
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
  // The gate on the way to the Masjid is open for a while only. On a fast day the
  // steps behind it take half an hour, so people pray at the near end then.
  const masjidGate = campus.gates.find((g) => g.opens && g.position);
  const opens = parseTime(masjidGate?.opens?.fromTime ?? '00:00') + GATE_OPENED,
    closes =
      parseTime(masjidGate?.opens?.toTime ?? '24:00') -
      (realTime(info) ? GATE_CLOSES : GATE_CLOSES_FAST);
  const behindGate = ([x, , z]: Vec3) => {
    const [gx, gz] = masjidGate?.position ?? [x, z];
    return (Math.hypot(x - gx, z - gz) * 1.1) / WALK_SPEED / (info.minute ?? 1);
  };
  const farthest = (closes - opens - JUMMAH_LEAST) / 2;
  // Rows towards the qibla, filled from the front; who finds none stands behind them.
  // On a fast day the prayer takes seconds: nobody has the time to walk round those
  // who already stand in a row, so people stand loosely then.
  const rows =
    masjid && realTime(info)
      ? jummahRows(masjid, (p) => behindGate(p) <= farthest)
      : [];
  // Everybody is there from the last arrival until the first has to go; see the end.
  const together = { begins: 0, ends: 0 };
  let deepest = 0;
  const jummah = (who: string, r: () => number): Activity => {
    const place = rows.shift() ?? {
      position: free(() => {
        let p = pointInArea(masjid!, r);
        for (let n = 0; n < 40 && behindGate(p) > farthest; n += 1)
          p = pointInArea(masjid!, r);
        return p;
      }, 60),
      yaw: Math.PI / 2,
    };
    const steps = behindGate(place.position);
    deepest = Math.max(deepest, steps);
    const dice = rng(hash(`jummah:${who}:${day}`));
    const from = Math.max(JUMMAH.from, opens + steps),
      last = Math.min(JUMMAH.until, closes - steps);
    const spread = Math.min(JUMMAH_ARRIVE, last - from - JUMMAH_LEAST);
    // They get up one after the other, or the gate is a crowd.
    const until = realTime(info)
      ? Math.min(last, JUMMAH.ends + dice() * JUMMAH_LEAVE)
      : last;
    return {
      kind: 'prayer',
      label: 'Jummah',
      ...place,
      from: from + dice() * Math.max(0, spread),
      until,
      prayer: together,
    };
  };
  const npcs: NpcDay[] = [];
  /** The circles of friends outside. */
  const rings: Circle[] = [];
  const finish = () => {
    together.begins = Math.max(
      realTime(info) ? JUMMAH.begins : JUMMAH.from,
      opens + deepest,
    );
    together.ends = Math.min(
      realTime(info) ? JUMMAH.ends : JUMMAH.until,
      closes - deepest,
    );
    if (realTime(info))
      addVisits(npcs, rings, (name) => rng(hash(`${name}:${day}`))());
    return addPrayers(info, day, npcs, info.prayerPlaces ?? []);
  };
  // Nobody stands or sits inside someone else: redraw a spot that is taken.
  const taken: Vec3[] = [];
  const free = (draw: () => Vec3, attempts = 12): Vec3 => {
    let p = draw();
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const q = p;
      const clash =
        taken.some(
          (t) =>
            Math.abs(t[1] - q[1]) < 1 &&
            Math.hypot(t[0] - q[0], t[2] - q[2]) < ELBOW_ROOM,
        ) || info.inDoor?.(q);
      if (!clash) break;
      p = draw();
    }
    taken.push(p);
    return p;
  };

  /** Guard on his round, gardeners, cleaners: last, so that nobody else's day changes. */
  const staffOf = () =>
    addStaff(info, day, npcs, {
      walk: (from, to) => walkMinutes(info, from, to),
      roll: (name) => rng(hash(`${name}:${day}`))(),
      taken: (at) =>
        Boolean(info.inDoor?.(at)) ||
        taken.some(
          (t) =>
            Math.abs(t[1] - at[1]) < 1 &&
            Math.hypot(t[0] - at[0], t[2] - at[2]) < ELBOW_ROOM,
        ),
      lawns: outdoorPlaces(campus, 'lawn')
        .flatMap(outdoorSpots)
        .filter((_, k) => k % 5 === 0)
        .filter(
          (p) =>
            Number.isFinite(walkMinutes(info, fallbackGate, p)) &&
            Number.isFinite(walkMinutes(info, p, fallbackGate)),
        ),
      real: realTime(info),
      gate: gates[0]?.position ?? fallbackGate,
    });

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
    [
      'shopkeeper',
      'shopkeeper-bookshop',
      'F-G-BOOKSHOP',
      8 * 60,
      20 * 60,
      DAYS[day] !== 'Sun',
    ],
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
    const counter = spaceId === cafe?.room.spaceId && info.cafe?.counter;
    const desk: Vec3 = counter
      ? behindCounter(counter, colleagues)
      : [x - du * aside, y, z - dv * aside];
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
          ...(counter ? { yaw: counter.yaw } : {}),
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
    yield;
  }
  for (const area of campus.areas.filter(
    (a) => a.kind === 'shop' && a.polygon,
  )) {
    if (DAYS[day] === 'Sun') continue;
    const r = rng(hash(`shop-${area.id}:${day}`));
    // The middle of a stall is behind its counter; a closed kiosk has its keeper at the door.
    const at = KEEPERS[`shopkeeper-${area.id}`]?.at;
    const counter: Vec3 = at
      ? [at[0]!, 0, at[1]!]
      : [...centroidXZ(area.polygon!)];
    // Looks over the counter at the customers.
    const yaw = drawn.spots.find(
      (s) => s.kind === 'counter' && s.area === area.id,
    )?.yaw;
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
          ...(yaw === undefined ? {} : { yaw }),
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
    yield;
  }

  const departments = campus.departments;
  const lessons = (buildingIds: string[]) =>
    roomsOf(info, buildingIds, ['classroom', 'lab']);
  const students: Student[] = [];
  for (let i = 0; i < studentsFor(day, STUDENT_POOL); i += 1) {
    const r = rng(hash(`student-${i}:${day}`));
    const department = departments[i % departments.length]!;
    const classes = lessons(department.buildingIds);
    if (!classes.length) continue;
    const gate = pick(
      r,
      gates.length ? gates : [{ id: 'G5', position: fallbackGate }],
    ).position;
    const start = MORNING_STARTS[r() < FIRST_SLOT_SHARE ? 0 : 1];
    const first = pick(r, classes);
    const second = pick(r, classes);
    const male = r() < 0.6;
    const prays = friday && male && masjidPoint !== undefined && r() < 0.7;
    const studies = library !== undefined && r() < 0.35;
    students.push({
      i,
      r,
      gate,
      start,
      first,
      second,
      male,
      prays,
      studies,
      lunchWish: LUNCH_FROM + between(r, 0, 30),
    });
    yield;
  }
  // On a fast day the guests of the cafe have their classes in its block.
  const chosen = cafe ? chooseGuests(info, day, students, cafe) : [];
  const near = cafe ? lessons([cafe.layout.buildingId]) : [];
  formClasses(info, day, students, (s) => {
    if (!realTime(info) && near.length && chosen.includes(s))
      return { key: 'cafe', rooms: near };
    const { id, buildingIds } = departments[s.i % departments.length]!;
    return { key: id, rooms: lessons(buildingIds) };
  });
  const desks =
    info.rooms &&
    new Chairs(
      (spaceId) => info.rooms!.of.get(spaceId)?.seats ?? [],
      info.rooms.usable,
      realTime(info) ? CHANGE_OVER_REAL : undefined,
    );
  /** A chair at a desk or computer of a room, near the others and with a view of the board. */
  const deskIn = (
    { spaceId }: { spaceId: string },
    who: string,
    from: number,
    until: number,
  ): Seat | undefined => {
    const lectern = info.rooms?.of.get(spaceId)?.lectern?.position;
    const like = (what: string) => hash(`${what}:${spaceId}:${day}`) / 2 ** 32;
    return desks?.take(spaceId, from, until, ({ position: [x, y, z] }) => {
      const own = like(`${who}:${x.toFixed(2)}:${z.toFixed(2)}`);
      if (!lectern) return own;
      return (
        Math.abs(far([x, y, z], lectern) - GOOD_VIEW) +
        like(`${Math.round(x / 1.3)}:${Math.round(z / 1.3)}`) * DESK_TASTE +
        own * CHAIR_TASTE
      );
    });
  };

  // Faculty: offices in F, teach where the students are, leave in the evening.
  const classes = new Map<
    string,
    { place: Place; from: number; size: number; hours: Place[] | undefined }
  >();
  for (const { first, start, hours } of students) {
    const known = classes.get(first.room.spaceId);
    classes.set(first.room.spaceId, {
      place: first,
      from: Math.min(start, known?.from ?? Infinity),
      size: (known?.size ?? 0) + 1,
      hours,
    });
    yield;
  }
  const office = roomById(info, 'F-1-FACULTYOFFICES')?.room.anchor;
  // On a fast day the way to the other blocks takes hours: the near classes first.
  const lessonsToday = [...classes.values()]
    .map((c) => ({
      ...c,
      order:
        realTime(info) || !office
          ? -c.size
          : walkMinutes(info, office, c.place.room.anchor),
    }))
    .sort((a, b) => a.order - b.order);
  /** A lesson: now at the lectern, now at the board, now before the class. */
  const lesson = (
    { room, layout }: Place,
    who: string,
    from: number,
    until: number,
    anywhere: () => Vec3,
    before?: string,
  ): Activity[] => {
    const { spaceId } = room;
    const label = `Teach in ${room.code ?? room.name}`;
    const study = info.rooms?.of.get(spaceId);
    const dice = rng(hash(`lesson:${who}:${from}:${day}`));
    const posts = [
      // The instructor of the lab task stands at the lectern of a lab.
      ...(room.kind === 'classroom' && study?.lectern
        ? [{ ...study.lectern, post: 'lectern' as const }]
        : []),
      ...(study?.board ?? []).map((b) => ({ ...b, post: 'board' as const })),
      ...(study?.front ? [{ ...study.front, post: 'front' as const }] : []),
    ].filter(({ position: [x, , z], position }) => {
      const walls = footprintOf(info, layout);
      return (
        (!walls || pointInPolygon([x, z], walls)) &&
        info.rooms!.usable(spaceId, position)
      );
    });
    if (!posts.length)
      return [
        { kind: 'class', label, position: anywhere(), from, until, spaceId },
      ];
    // On a fast Friday one sets off for Jummah in the middle of the lesson.
    if (friday && !realTime(info)) posts.length = 1;
    const out: Activity[] = [];
    const [least, most] = realTime(info) ? POST_REAL : POST_FAST;
    let at = from,
      last = before;
    while (at < until) {
      const other = posts.filter((p) => p.post !== last);
      const { post, position, yaw } = pick(dice, other.length ? other : posts);
      let end = at + between(dice, least, most);
      if (until - end < least || posts.length === 1) end = until;
      out.push({
        kind: 'class',
        label,
        position,
        yaw,
        post,
        from: at,
        until: end,
        spaceId,
      });
      at = end;
      last = post;
    }
    return out;
  };
  const staffRooms = roomsOf(info, ['F'], ['office']).filter((p) =>
    p.room.spaceId.startsWith('F-1-FACULTY'),
  );
  for (let i = 0; i < (weekday ? FACULTY : 0); i += 1) {
    const r = rng(hash(`faculty-${i}:${day}`));
    const offices = staffRooms[i % staffRooms.length];
    if (!offices) break;
    const spare = pick(r, roomsOf(info, ['C', 'D', 'B', 'F'], ['classroom']));
    const {
      place,
      from: begins = 0,
      hours,
    } = lessonsToday[i] ?? { place: spare };
    // On Lahore time every second one teaches the first class of the morning, and the
    // others the class that has the last lesson before lunch.
    const early = realTime(info) && i % 2 === 0 && lessonsToday[i];
    const teach = early ? place : (hours?.[2] ?? place);
    const [, change] = CHANGES;
    const teaches = early
      ? begins + TEACHER_AFTER
      : hours
        ? change.bell + TEACHER_AFTER
        : 11 * 60;
    const comes = between(r, 7 * 60 + 30, 9 * 60);
    const arrive = early ? Math.min(comes, teaches - 30) : comes;
    const activities: Activity[] = [
      {
        kind: 'work',
        label: offices.room.name,
        position: free(() => spotIn(info, offices, r)),
        from: arrive,
        until: early ? Math.max(arrive, teaches - 10) : arrive + 120,
        spaceId: offices.room.spaceId,
      },
      ...lesson(
        teach,
        `faculty-${i}`,
        teaches,
        early ? teaches + LESSON : 12 * 60 + 30,
        () => free(() => spotIn(info, teach, r)),
      ),
    ];
    // The same teacher goes on with them in the next room.
    const next = early && begins < CHANGES[0].end && hours?.[1];
    if (next)
      activities.push(
        ...lesson(
          next,
          `faculty-${i}`,
          teaches + LESSON,
          change.end,
          () => free(() => spotIn(info, next, r)),
          activities.at(-1)!.post,
        ),
      );
    // The same person every day, and only men go to Jummah here.
    const body = rng(hash(`body:faculty-${i}`))() < 0.6 ? 'male' : 'female';
    if (friday && masjidPoint && r() < 0.8 && body === 'male')
      activities.push(jummah(`faculty-${i}`, r));
    activities.push(
      {
        kind: 'work',
        label: offices.room.name,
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
      body,
      spawn: gate,
      spawnAt: spawnFor(info, gate, offices.room.anchor, arrive, 10),
      activities,
    });
    yield;
  }

  // Students: gate → their block → class → lunch → class/library → leave.
  // Every step allows for the walk: they set off from the gate in time, and
  // eat at the first place that still gets them to the afternoon on time.
  // Many stay on after class, so the evening is quiet but never empty.
  const real = realTime(info),
    slack = real ? WALK_SLACK_REAL : WALK_SLACK;
  const hangouts = [
    ...places,
    ...(library
      ? [
          {
            label: 'Library',
            spot: (r: () => number) => spotIn(info, library, r),
            sit: true,
            spaceId: library.room.spaceId as string | undefined,
          },
        ]
      : []),
  ];
  // Rooms where anyone may wait for the rain to stop.
  const refuges = roomsOf(
    info,
    info.layouts.map((l) => l.buildingId),
    ['cafe', 'common_room', 'recreation', 'library'],
  );
  const chairs = seatingPlan(info.cafe, day);
  const dryTaken: Vec3[] = [];
  /** A place in one of the two nearest of them. Its own dice, so the plan for a dry day stays as it is. */
  const dryFor = (
    who: string,
    at: Vec3,
    male: boolean,
    from: number,
    until: number,
  ): Pick<Activity, 'dry'> => {
    const dice = rng(hash(`rain:${who}:${day}`));
    const near = refuges
      .filter((p) => !male || !/girls/i.test(p.room.name))
      .sort((a, b) => far(a.room.anchor, at) - far(b.room.anchor, at))
      .slice(0, 2);
    if (!near.length) return {};
    const place = pick(dice, near);
    const chair = place.room === cafe?.room && chairs.rain.shift();
    if (chair)
      return { dry: { ...chair, spaceId: place.room.spaceId, sit: true } };
    const desk = deskIn(place.room, `rain:${who}`, from, until);
    if (desk)
      return { dry: { ...desk, spaceId: place.room.spaceId, sit: true } };
    let position = spotIn(info, place, dice);
    for (let n = 0; n < 12; n += 1) {
      const p = position;
      if (!dryTaken.some((t) => far(t, p) < ELBOW_ROOM)) break;
      position = spotIn(info, place, dice);
    }
    dryTaken.push(position);
    return {
      dry: {
        position,
        spaceId: place.room.spaceId,
        sit: place.room.kind !== 'recreation',
      },
    };
  };
  if (!cafe) {
    yield* staffOf();
    yield* finish();
    return npcs;
  }
  const guests = cafeGuests(info, day, chosen, { cafe, library }, chairs.lunch);
  /** Places left in the circles of friends outside, by where and who. */
  const circles = new Map<string, Seat[]>();
  /** Stand with friends, looking at each other, instead of alone at this spot. */
  const withFriends = (spot: Vec3, circle: string): Seat | undefined => {
    const open = circles.get(circle) ?? [];
    circles.set(circle, open);
    // Nobody needs the spot itself, but for the circle round it.
    const alone = taken.indexOf(spot);
    if (!open.length) {
      const dice = rng(hash(`${circle}:${spot.join()}:${day}`));
      const many = pick(dice, CIRCLES);
      const radius = FRIENDS_APART / 2 / Math.sin(Math.PI / many);
      const paved = info.paved?.(spot);
      const metres = (a: Vec3, b: Vec3) =>
        walkMinutes(info, a, b) * WALK_SPEED * (info.minute ?? 1);
      const step = (yaw: number, far: number): Vec3 => [
        spot[0] + Math.sin(yaw) * far,
        spot[1],
        spot[2] + Math.cos(yaw) * far,
      ];
      const isFree = (p: Vec3) =>
        !info.inDoor?.(p) &&
        taken.every(
          (t) =>
            t === spot ||
            Math.abs(t[1] - p[1]) >= 1 ||
            Math.hypot(t[0] - p[0], t[2] - p[2]) >= ELBOW_ROOM,
        );
      for (let attempt = 0; attempt < 4 && !open.length; attempt += 1) {
        const turn = dice() * 2 * Math.PI;
        const yaws = Array.from(
          { length: many },
          (_, k) => turn + (k * 2 * Math.PI) / many,
        );
        // Floor in every direction, and a little more of it behind each back:
        // a way that ends sooner has come to an edge, a longer one goes round it.
        const room = (yaw: number, r = radius) => {
          const at = step(yaw, r);
          const behind = step(yaw, r + BEHIND_FRIENDS);
          const way = metres(spot, behind) / (r + BEHIND_FRIENDS);
          return (
            way > 0.97 &&
            way < 1.5 &&
            metres(behind, spot) < 2 &&
            (!info.paved || info.paved(at) === paved) &&
            isFree(at)
          );
        };
        if (!yaws.every((yaw) => room(yaw))) continue;
        const seats = yaws.map((yaw) => ({
          position: step(yaw, radius),
          yaw,
        }));
        open.push(...seats);
        // A guest stands between two of them, a hand's reach from both.
        const out =
          radius * Math.cos(Math.PI / many) + FRIENDS_APART * Math.sqrt(0.75);
        const between = yaws
          .map((yaw) => yaw + Math.PI / many)
          .find((yaw) => room(yaw, out));
        rings.push({
          kind: circle,
          middle: spot,
          seats,
          guest:
            between === undefined
              ? undefined
              : { position: step(between, out), yaw: between },
        });
      }
      if (!open.length) return undefined;
      taken.push(...open.map((seat) => seat.position));
      const { guest } = rings.at(-1)!;
      if (guest) taken.push(guest.position);
    }
    taken.splice(alone, 1);
    return open.shift();
  };
  /** A chair in the cafe, a place among friends outside, or a free spot. */
  const settle = (
    place: Pick<LunchPlace, 'spot' | 'spaceId' | 'sit'> & { label: string },
    list: Seat[],
    r: () => number,
    male: boolean,
    alone = false,
  ): Pick<Activity, 'position' | 'yaw'> => {
    const chair = place.spaceId === cafe.room.spaceId && list.shift();
    if (chair) return chair;
    const position = free(() => place.spot(r), friday ? 60 : 12);
    if (alone || place.sit || place.spaceId) return { position };
    // Lunch and evening have circles of their own.
    const when = list === chairs.lunch ? 'lunch' : 'evening';
    return (
      withFriends(position, `${when}:${place.label}:${male}`) ?? { position }
    );
  };
  /** When somebody means to be in class: most of them in time, a few run for it. */
  const comesAt = (who: string, bell: number) => {
    const dice = rng(hash(`comes:${who}:${bell}:${day}`));
    const [least, most] = dice() < LATE_SHARE ? LATE : COMES;
    return { bell, from: bell + between(dice, least, most) };
  };
  /** Whoever comes late has talked for too long in the old room. */
  const isLate = (from: number, bell: number) => from > bell + COMES[1] + 0.3;
  /** A chair at a desk; in a full room a spot of one's own as before. */
  const sitDown = (
    place: Place,
    who: string,
    from: number,
    until: number,
    r: () => number,
  ): Pick<Activity, 'position' | 'yaw'> =>
    deskIn(place.room, who, from, until) ?? {
      position: free(() => spotIn(info, place, r)),
    };

  /**
   * Before the class at 10:00 and in the breaks friends meet outside. They keep their
   * seats and are in class on time; everybody else's plan stays as it is.
   */
  const meetInBreaks = () => {
    // A break is short: the two places nearest to the classes.
    const way = (p: LunchPlace) =>
      students.reduce((sum, s) => sum + far(p.at, s.first.room.anchor), 0);
    const near = places
      .filter((p) => !p.sit && !p.spaceId)
      .sort((a, b) => way(a) - way(b))
      .slice(0, 2);
    for (const npc of near.length ? npcs : []) {
      const [first] = npc.activities;
      if (npc.archetype !== 'student' || first?.kind !== 'class') continue;
      const dice = rng(hash(`break:${npc.id}:${day}`));
      const friends = (time: string, from: number, until: number) => {
        const place = pick(dice, near);
        const circle = `${time}:${place.label}:${npc.body}`;
        // Not far from the middle of the place, where the others are.
        const spots = Array.from({ length: 14 }, () => place.spot(dice)).sort(
          (a, b) => far(a, place.at) - far(b, place.at),
        );
        let seat: Seat | undefined;
        for (const spot of spots) {
          taken.push(spot);
          seat = withFriends(spot, circle);
          if (seat) break;
          taken.splice(taken.indexOf(spot), 1);
        }
        return (
          seat && {
            kind: 'break' as const,
            label: 'With friends',
            ...seat,
            from,
            until,
            ...dryFor(
              `${time}-${npc.id}`,
              seat.position,
              npc.body === 'male',
              from,
              until,
            ),
          }
        );
      };
      if (first.from === MORNING_STARTS[1] && dice() < BEFORE_CLASS_SHARE) {
        const from = first.from - between(dice, ...BEFORE_CLASS);
        const meeting = friends(`${BREAKS[0].until}`, from, first.from);
        if (meeting) {
          npc.spawnAt = spawnFor(info, npc.spawn, meeting.position, from, 0);
          npc.activities.unshift(meeting);
        }
      }
      for (const { from, spread, until, share } of BREAKS) {
        const out = from + dice() * spread;
        const k = npc.activities.findIndex(
          (a) =>
            a.kind === 'class' &&
            a.from + MIN_CLASS <= out &&
            a.until >= until + 5,
        );
        // Before Jummah nobody lingers.
        if (k < 0 || dice() > share || (day === FRIDAY && from > 11 * 60))
          continue;
        const lesson = npc.activities[k]!;
        // Not worth the way there and back.
        const way = Math.max(
          ...near.map((p) => walkMinutes(info, lesson.position, p.at)),
        );
        if (until - out - 2 * way < SHORTEST_BREAK) continue;
        const meeting = friends(`${until}`, out, until);
        if (meeting)
          npc.activities.splice(k, 1, { ...lesson, until: out }, meeting, {
            ...lesson,
            from: until,
          });
      }
    }
  };

  /**
   * Between two lessons the whole class goes to another room: streams through the
   * halls and doors. Whoever finds no chair there keeps the old one.
   */
  const changeRooms = () => {
    const byId = new Map(students.map((s) => [`student-${s.i}`, s]));
    for (const npc of npcs) {
      const hours = byId.get(npc.id)?.hours;
      if (!hours) continue;
      const chairs = new Map<number, Seat | undefined>();
      const dice = rng(hash(`change:${npc.id}:${day}`));
      npc.activities = npc.activities.flatMap((lesson): Activity[] => {
        if (lesson.kind !== 'class' || lesson.from >= LUNCH_FROM)
          return [lesson];
        const parts: Activity[] = [];
        let rest = lesson;
        for (const { end, bell } of CHANGES) {
          if (rest.from > end - WORTH_IT || rest.until < bell + WORTH_IT)
            continue;
          const { from, ...comes } = comesAt(npc.id, bell);
          parts.push({
            ...rest,
            until: isLate(from, bell) ? bell : end + dice() * LEAVES,
          });
          rest = { ...rest, ...comes, from };
        }
        return [...parts, rest].map((part): Activity => {
          const hour = CHANGES.filter((c) => part.from > c.bell - 5).length;
          const place = hours[hour]!;
          const bell =
            part.bell ?? BELLS.filter((b) => b <= part.from + 1).at(-1);
          const timed = bell === undefined ? part : { ...part, bell };
          if (place === hours[0]) return timed;
          if (!chairs.has(hour)) {
            const change = CHANGES[hour];
            // Who sits on until the bell needs the chair until then.
            const sitsOn =
              change && isLate(comesAt(npc.id, change.bell).from, change.bell);
            chairs.set(
              hour,
              deskIn(
                place.room,
                npc.id,
                CHANGES[hour - 1]!.bell,
                change
                  ? sitsOn
                    ? change.bell
                    : change.end
                  : lesson.until + STAYS,
              ),
            );
          }
          const chair = chairs.get(hour);
          if (!chair) return timed;
          return {
            ...timed,
            ...chair,
            label: `Class in ${place.room.code ?? place.room.name}`,
            spaceId: place.room.spaceId,
          };
        });
      });
    }
  };

  for (const student of students) {
    const { i, r, start, male, prays, lunchWish } = student;
    const guest = guests.get(i);
    const { gate, first, second } = guest ?? student;
    let leave: number,
      /** What follows on lunch, and from when; nothing for someone with a free afternoon. */
      next: number | undefined,
      studies = student.studies;
    const meals: Activity[] = [];
    const prayer = prays ? jummah(`student-${i}`, r) : undefined;
    // Steps take too long on a fast day to eat first and be at the gate in time.
    const eatsAfter = !real && prayer !== undefined;
    if (guest) {
      ({ leave, next, studies } = guest);
      const { chair, from, until, tea } = guest;
      const meal = {
        kind: 'lunch' as const,
        ...(chair ?? { position: free(() => spotIn(info, cafe, r)) }),
        sit: true,
        spaceId: cafe.room.spaceId,
      };
      const queue = 'cafe' as const;
      meals.push({
        ...meal,
        ...(guest.queues ? { queue } : {}),
        label: 'Lunch at the cafe',
        from,
        until: tea ?? until,
      });
      if (tea)
        meals.push({
          ...meal,
          queue,
          label: 'Tea at the cafe',
          from: tea,
          until,
        });
    } else if (eatsAfter) {
      const away = (place: LunchPlace) =>
        walkMinutes(info, prayer.position, place.at);
      const [place] = places
        .filter((p) => !p.queue)
        .sort((a, b) => away(a) - away(b));
      if (!place) continue;
      leave = Math.max(start + MIN_CLASS, lunchWish);
      const from = prayer.until + away(place),
        ready = from + place.stay + slack;
      // Class again if there is time for it, else a free afternoon.
      const [, late] = AFTERNOON_STARTS;
      if (ready + walkMinutes(info, place.at, second.room.anchor) < late)
        next = late;
      studies = false;
      const position = free(() => place.spot(r), friday ? 60 : 12);
      const until = from + between(r, 25, 60);
      meals.push({
        kind: 'lunch',
        label: place.label,
        position,
        from,
        until,
        sit: place.sit,
        ...dryFor(`lunch-${i}`, position, male, from, until),
      });
    } else {
      const afternoon = studies && library ? library : second;
      // First place (then slot) without a late arrival; else the least late.
      let best: { place: LunchPlace; leave: number; next: number } | undefined;
      let bestLate = Infinity;
      // Every place is near enough on Lahore time, so taste decides there. The
      // guests of the cafe are chosen above; only who prays may still drop in.
      const taste = real ? r() : 0;
      const open = prays ? places : places.filter((p) => !p.queue);
      const wished =
        !real || (prays && taste < CAFE_SHARE_REAL)
          ? open
          : [...open].sort(
              (p, q) => hash(`${i}${p.label}`) - hash(`${i}${q.label}`),
            );
      for (const place of wished) {
        const walk = walkMinutes(info, first.room.anchor, place.at);
        const off = Math.min(
          real ? lunchWish : LUNCH_FROM,
          Math.max(start + MIN_CLASS, lunchWish - walk),
        );
        const lunchAt = off + walk;
        let ready = lunchAt + place.stay;
        let from = place.at;
        let late = Math.max(0, lunchAt - LUNCH_LATEST);
        if (prays && masjidPoint) {
          ready += walkMinutes(info, from, masjidPoint);
          late += Math.max(0, ready - JUMMAH.latest);
          ready = Math.max(ready, JUMMAH.latest) + 15;
          from = masjidPoint;
        }
        ready += walkMinutes(info, from, afternoon.room.anchor) + slack;
        for (const slot of AFTERNOON_STARTS) {
          const total = late + Math.max(0, ready - slot);
          if (!best || total < bestLate) {
            best = { place, leave: off, next: slot };
            bestLate = total;
          }
        }
        if (bestLate === 0) break;
      }
      if (!best) continue;
      ({ leave, next } = best);
      const { place } = best;
      const lunch: Activity = {
        kind: 'lunch',
        label: place.label,
        ...settle(place, chairs.lunch, r, male, day === FRIDAY),
        from: LUNCH_FROM,
        until: LUNCH_LATEST + between(r, 10, 40),
        sit: place.sit,
        ...(place.queue ? { queue: place.queue } : {}),
        ...(place.spaceId ? { spaceId: place.spaceId } : {}),
      };
      if (!place.spaceId)
        Object.assign(
          lunch,
          dryFor(`lunch-${i}`, lunch.position, male, lunch.from, lunch.until),
        );
      meals.push(lunch);
    }
    const activities: Activity[] = [
      {
        kind: 'class',
        label: `Class in ${first.room.code ?? first.room.name}`,
        // Who has time before lunch stays in the room.
        ...sitDown(first, `student-${i}`, start, leave + STAYS, r),
        from: start,
        until: leave,
        sit: true,
        spaceId: first.room.spaceId,
      },
      ...(prayer && eatsAfter ? [prayer] : []),
      ...meals,
      ...(prayer && !eatsAfter ? [prayer] : []),
    ];
    let until = meals.at(-1)!.until;
    if (next !== undefined) {
      const stays = between(r, 60, 120);
      until = next + stays;
      // Lessons end together: the whole class is on its feet.
      const bell = real && !studies && next === AFTERNOON_STARTS[0];
      if (real && !studies)
        until = next + LESSON_LONG + ((stays - 60) / 60) * LEAVES;
      const again = bell && stays > 85 ? student.third : undefined;
      // Whoever finds the library full goes to class.
      const chair =
        studies && library
          ? deskIn(library.room, `student-${i}`, next, NIGHT)
          : undefined;
      if (chair && library)
        activities.push({
          kind: 'library',
          label: 'Library',
          ...chair,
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
          ...sitDown(second, `student-${i}`, next, again ? until : NIGHT, r),
          from: next,
          until,
          sit: true,
          spaceId: second.room.spaceId,
          ...(real ? { bell: next } : {}),
        });
      if (again) {
        const from = AFTERNOON_STARTS[1];
        until = from + LESSON_LONG + ((stays - 85) / 35) * LEAVES;
        const chair = deskIn(again.room, `student-${i}`, from, NIGHT);
        if (chair)
          activities.push({
            kind: 'class',
            label: `Class in ${again.room.code ?? again.room.name}`,
            ...chair,
            ...comesAt(`student-${i}`, from),
            until,
            sit: true,
            spaceId: again.room.spaceId,
          });
      }
    }
    const leaveAt = Math.max(until, 16 * 60 + between(r, 0, LATEST_LEAVE));
    const evening = r() < EVENING_SHARE && pick(r, hangouts);
    if (evening && leaveAt - until > EVENING_MIN) {
      const spot =
        library && evening.spaceId === library.room.spaceId
          ? sitDown(library, `evening-${i}`, until, NIGHT, r)
          : settle(evening, chairs.evening, r, male);
      activities.push({
        kind: 'evening',
        label: evening.label,
        ...spot,
        from: until,
        until: leaveAt,
        sit: evening.sit,
        ...(evening.spaceId
          ? { spaceId: evening.spaceId }
          : dryFor(`evening-${i}`, spot.position, male, until, leaveAt)),
      });
    }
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
      spawn: gate,
      spawnAt: spawnFor(
        info,
        gate,
        first.room.anchor,
        start,
        real
          ? rng(hash(`up-late:${i}:${day}`))() < LATE_SHARE
            ? between(r, 0, 1.6) - 1.2
            : between(r, 3, 18)
          : between(r, 25, 40),
      ),
      activities,
    });
    yield;
  }
  if (real) {
    meetInBreaks();
    yield;
    changeRooms();
    yield;
  }
  yield* staffOf();
  yield* finish();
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
