import { campusFixtures } from './fixtures';
import type { Fixture } from './fixtures';
import type { InteriorLayout } from './interior';
import { CAFE } from './npc-cafe';
import type { Activity, NpcDay, NpcWorldInfo, Seat, Vec3 } from './npc';
import { hash, rng, WALK_SPEED } from './npc';
import { pointInPolygon } from './campus-geometry';
import { congregationTimes } from './prayer-times';
import { DAYS } from './time';
import type { Vec2 } from '../types/campus';

// Who prays where during the day: a few people who are near leave what they are
// doing, stand side by side on the mats, and go on with their day afterwards.
// Pure and seeded like the rest of the plan. The times come from prayer-times.ts,
// like those of the prayer app.

/** One of the campus' prayer places: its first row, from one end to the other. */
export interface PrayerPlace {
  id: string;
  body: 'male' | 'female';
  row: Seat[];
  spaceId?: string;
  /** Under the open sky. */
  open: boolean;
}

/**
 * Where the feet stand, seen from the point a mat is placed by (m): the toes on its
 * edge, so that the forehead, 1.07 to 1.23 m ahead, comes down at the other end. Near
 * enough for sitsHere: the player does not get a taken mat.
 */
const FEET = 0.26;
/** The mats under the tree are placed by their middle. */
const FEET_TREE = 0.43;
const TREE = 'prayer-tree';
/** Mats in one row are this level with each other (m). */
const SAME_ROW = 0.3;
/** People in one place, and how many it needs to be worth it. */
const FEWEST = 3,
  MOST = 8,
  /** The girls' rows are short, and only three figures of women pray. */
  MOST_WOMEN = 5;

const step = ({ position: [x, y, z], yaw }: Seat, ahead: number): Vec3 => [
  x - Math.sin(yaw) * ahead,
  y,
  z - Math.cos(yaw) * ahead,
];
const along = ({ position: [x, , z], yaw }: Seat): Vec2 => [
  -x * Math.sin(yaw) - z * Math.cos(yaw),
  x * Math.cos(yaw) - z * Math.sin(yaw),
];

/** Where someone who prays on this mat stands. */
export const feetOnMat = (mat: Seat & { areaId?: string }): Vec3 =>
  step(mat, -(mat.areaId === TREE ? FEET_TREE : FEET));

/** Whose place a mat is in. One that is not marked for women is used by men here (a guess for the one in F-1). */
export function matFor(
  mat: Pick<Fixture, 'id' | 'label' | 'spaceId'>,
  layouts: readonly InteriorLayout[],
): 'male' | 'female' {
  const room = layouts
    .flatMap((l) => l.floors.flatMap((f) => f.rooms))
    .find((r) => r.spaceId === mat.spaceId);
  return /girls/i.test(`${mat.id} ${room?.name ?? ''} ${mat.label}`)
    ? 'female'
    : 'male';
}

/**
 * The prayer places with a row of mats that `usable` says yes to. The Masjid is
 * not one of them: the gate on its way only opens for Jummah.
 */
export function prayerPlaces(
  { campus, layouts }: Pick<NpcWorldInfo, 'campus' | 'layouts'>,
  usable: (feet: Vec3) => boolean,
): PrayerPlace[] {
  const groups = new Map<string, ReturnType<typeof campusFixtures>>();
  for (const f of campusFixtures(campus, layouts)) {
    if (f.kind !== 'prayer' || f.areaId === 'masjid') continue;
    const id = f.id.slice(0, f.id.lastIndexOf(':'));
    groups.set(id, [...(groups.get(id) ?? []), f]);
  }
  return [...groups].flatMap(([id, mats]) => {
    const [first] = mats;
    const open = first!.areaId === TREE;
    const body = matFor(first!, layouts);
    const front = Math.max(...mats.map((m) => along(m)[0]));
    const row = mats
      .filter((m) => front - along(m)[0] < SAME_ROW)
      .sort((a, b) => along(a)[1] - along(b)[1])
      .map((m): Seat => ({
        position: feetOnMat(m),
        yaw: m.yaw,
      }))
      .filter((m) => usable(m.position));
    return row.length < FEWEST
      ? []
      : [
          {
            id,
            body,
            row,
            open,
            ...(first!.spaceId ? { spaceId: first!.spaceId } : {}),
          },
        ];
  });
}

interface Congregation {
  name: string;
  begins: number;
  ends: number;
  place: PrayerPlace;
  wanted: number;
}

/** The activity that is on at this time; -1 before the first. */
const indexAt = (all: readonly Activity[], minutes: number) => {
  let k = all.length - 1;
  while (k >= 0 && all[k]!.from >= minutes) k -= 1;
  return k;
};

/** Going on with an activity in its own room. */
const stay = (a: Activity): NonNullable<Activity['dry']> => ({
  position: a.position,
  spaceId: a.spaceId ?? '',
  sit: a.sit ?? false,
  ...(a.yaw === undefined ? {} : { yaw: a.yaw }),
});

/** What a plan looks like with a prayer in it; nothing if it does not fit. */
function withPrayer(
  info: NpcWorldInfo,
  npc: NpcDay,
  { name, begins, ends, place }: Congregation,
  mat: Seat,
  early: number,
): Activity[] | undefined {
  const real = (info.minute ?? 1) > 10;
  const walk = (a: Vec3, b: Vec3) =>
    info.travel?.(a, b) ??
    (Math.hypot(a[0] - b[0], a[2] - b[2]) * 1.4) /
      WALK_SPEED /
      (info.minute ?? 1);
  const all = npc.activities;
  const k = indexAt(all, begins);
  const now = all[k],
    next = all[k + 1];
  if (!now || !next || now.kind === 'leave' || now.kind === 'prayer')
    return undefined;
  const there = walk(now.position, mat.position);
  let from = begins - early;
  if (now.kind === 'class') {
    // Nobody walks out of a class.
    from = Math.max(from, now.until + there);
    if (from > begins + 1) return undefined;
  }
  const leave = from - there;
  if (now.kind !== 'class' && leave - now.from < 12) return undefined;
  const prayer: Activity = {
    kind: 'prayer',
    label: `${name} prayer`,
    ...mat,
    from,
    until: ends,
    prayer: { begins, ends },
    ...(place.spaceId ? { spaceId: place.spaceId } : {}),
    // Rain: stay where there is a roof.
    ...(place.open ? { dry: now.dry ?? stay(now) } : {}),
  };
  const back = walk(mat.position, now.position),
    onward = walk(mat.position, next.position);
  if (![there, back, onward].every(Number.isFinite)) return undefined;
  const before = { ...now, until: Math.min(now.until, leave) };
  const returns = now.kind !== 'class' && now.until - (ends + back) > 12;
  // Who was served before does not get in line again.
  const after: Activity[] = returns
    ? [{ ...now, queue: undefined, from: ends + back }]
    : [];
  let then = next;
  if (!returns) {
    if (next.kind === 'class') {
      if (ends + onward + (real ? 6 : 38) > next.from) return undefined;
    } else if (next.kind === 'prayer') return undefined;
    else if (next.kind !== 'leave') {
      then = { ...next, from: Math.max(next.from, ends + onward) };
      if (then.until - then.from < 15) return undefined;
      // A tea that is planned for this lunch has to come after it.
      const later = all[k + 2];
      if (later && later.kind === next.kind && later.from < then.from + 10)
        return undefined;
    } else {
      const off = Math.max(next.from, ends);
      then = { ...next, from: off, until: off };
    }
  }
  return [
    ...all.slice(0, k),
    before,
    prayer,
    ...after,
    then,
    ...all.slice(k + 2),
  ];
}

/** Give some people of today's plan a prayer at Zuhr, Asr and Maghrib. */
export function addPrayers(
  info: NpcWorldInfo,
  day: number,
  npcs: NpcDay[],
  places: readonly PrayerPlace[],
): void {
  if (!places.length) return;
  const real = (info.minute ?? 1) > 10;
  for (const [name, start] of Object.entries(congregationTimes())) {
    const dice = rng(hash(`${name}:${day}`));
    // On Fridays the men's congregation at noon is Jummah.
    const jummah = name === 'Zuhr' && DAYS[day] === 'Fri';
    const groups = places.map(
      (place): Congregation & { row: Seat[]; who: [NpcDay, Activity[]][] } => {
        const begins = start + dice() * (real ? 8 : 3);
        const most = Math.min(
          place.row.length,
          place.body === 'female' ? MOST_WOMEN : MOST,
        );
        const wanted =
          jummah && place.body === 'male'
            ? 0
            : FEWEST + Math.floor(dice() * (most - FEWEST + 1));
        // Side by side, in the middle of the row.
        const at = Math.floor((place.row.length - wanted) / 2);
        return {
          name,
          begins,
          ends: begins + (!real ? 35 : name === 'Zuhr' ? 18 : 12),
          place,
          wanted,
          row: place.row.slice(at, at + wanted),
          who: [],
        };
      },
    );
    // The nearest people go; nobody gets up from lunch in the full cafe for it.
    const pairs = groups
      .filter((group) => group.wanted > 0)
      .flatMap((group) =>
        npcs
          .filter((n) => n.body === group.place.body)
          .filter((n) => n.archetype === 'student' || n.archetype === 'faculty')
          // Who goes to Jummah does not pray Zuhr as well.
          .filter(
            (n) =>
              name !== 'Zuhr' || !n.activities.some((a) => a.kind === 'prayer'),
          )
          .flatMap((npc) => {
            const now = npc.activities[indexAt(npc.activities, group.begins)];
            if (!now || now.kind === 'leave') return [];
            if (now.kind === 'lunch' && now.spaceId === CAFE) return [];
            const mat = group.row[0]!.position;
            const far =
              Math.hypot(now.position[0] - mat[0], now.position[2] - mat[2]) +
              6 * Math.abs(now.position[1] - mat[1]);
            const chance = rng(hash(`${name}:${npc.id}:${day}`))();
            return [{ group, npc, far: far + chance * (real ? 60 : 10) }];
          }),
      )
      .sort((a, b) => a.far - b.far);
    const busy = new Set<NpcDay>();
    for (const { group, npc } of pairs) {
      if (busy.has(npc) || group.who.length >= group.wanted) continue;
      const mat = group.row[group.who.length]!;
      const early = rng(hash(`early:${name}:${npc.id}:${day}`))() * 2;
      const activities = withPrayer(info, npc, group, mat, early);
      if (!activities) continue;
      busy.add(npc);
      group.who.push([npc, activities]);
    }
    for (const { who } of groups)
      if (who.length >= FEWEST)
        for (const [npc, activities] of who) npc.activities = activities;
  }
}

/** Rows in the Masjid: this far apart, side by side and behind each other (m). */
const SHOULDERS = 0.8,
  ROWS = 1.4,
  /** and this far from its walls. */
  WALLS = 0.6;
/** Qibla from Lahore is roughly west, like the mats of fixtures.ts. */
const WEST = Math.PI / 2;

/** Places in the Masjid for Jummah, the first row first and each from its middle. */
export function jummahRows(
  polygon: Vec2[],
  near: (at: Vec3) => boolean,
): Seat[] {
  const xs = polygon.map((p) => p[0]),
    zs = polygon.map((p) => p[1]);
  const fits = (x: number, z: number) =>
    [
      [-WALLS - 0.8, 0],
      [WALLS, 0],
      [0, WALLS],
      [0, -WALLS],
    ].every(([dx, dz]) => pointInPolygon([x + dx!, z + dz!], polygon));
  const out: Seat[] = [];
  for (let x = Math.min(...xs); x < Math.max(...xs); x += ROWS) {
    const row: Seat[] = [];
    for (let z = Math.min(...zs); z < Math.max(...zs); z += SHOULDERS)
      if (fits(x, z) && near([x, 0, z]))
        row.push({ position: [x, 0, z], yaw: WEST });
    if (row.length < FEWEST) continue;
    const middle = (row[0]!.position[2] + row.at(-1)!.position[2]) / 2;
    row.sort(
      (a, b) =>
        Math.abs(a.position[2] - middle) - Math.abs(b.position[2] - middle),
    );
    out.push(...row);
  }
  return out;
}
