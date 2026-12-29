import type { Activity, NpcDay, Seat, Vec3 } from './npc';

// Friends who stand together outside do not stand still for an hour: now and then
// one of them walks over to another circle for some minutes and comes back. Only on
// Lahore time: on a fast day the way there takes longer than the visit.

/** Friends who stand in a ring at one spot. */
export interface Circle {
  /** Only circles of the same kind (time, place, men or women) visit each other. */
  kind: string;
  middle: Vec3;
  seats: readonly Seat[];
  /** Where a guest can join the ring; undefined where there is no room for one. */
  guest?: Seat | undefined;
}

/** A visit lasts from … to … (minutes); two friends greet again after three. */
const VISIT = [3.4, 5] as const,
  /** So many in the time that friends stand there. */
  VISITS = 4;
/** Time to come, to greet and to talk before the first visit, and after it (minutes). */
const SETTLED = 4;
/** One guest after the other: the last one is well away by then (minutes). */
const BETWEEN = 1.5;
/** Nobody crosses the whole campus for it (m). */
const NEARBY = 45;
/** From leaving a room to standing with the others (minutes). */
const WAY = 3;

interface Member {
  npc: NpcDay;
  stay: Activity;
  home: Circle;
  from: number;
  until: number;
}
interface Visit {
  who: Member;
  host: Circle;
  from: number;
  until: number;
}

const overlaps = (v: Visit, from: number, until: number) =>
  v.from - BETWEEN < until && from < v.until + BETWEEN;

/** Everybody who stands in a circle may visit others; `roll` gives 0..1 by name. */
export function addVisits(
  npcs: readonly NpcDay[],
  circles: readonly Circle[],
  roll: (name: string) => number,
): void {
  const homes = new Map(
    circles.flatMap((c) => c.seats.map((s) => [s.position, c] as const)),
  );
  const members = npcs.flatMap((npc) =>
    npc.activities.flatMap((stay, k): Member[] => {
      const home = homes.get(stay.position);
      // The break is too short: they have to be back in class.
      if (!home || stay.kind === 'break') return [];
      const from = Math.max(stay.from, npc.activities[k - 1]?.until ?? 0) + WAY;
      return [{ npc, stay, home, from, until: stay.until }];
    }),
  );
  const visits: Visit[] = [];
  const away = (m: Member, from: number, until: number) =>
    visits.some((v) => v.who === m && overlaps(v, from, until));
  const turns = Array.from({ length: VISITS }, (_, turn) => turn);
  for (const { who, turn } of turns.flatMap((t) =>
    members.map((m) => ({ who: m, turn: t })),
  )) {
    const name = `visit:${who.npc.id}:${who.stay.from}:${turn}`;
    const long = VISIT[0] + roll(`${name}:long`) * (VISIT[1] - VISIT[0]);
    const room = who.until - who.from - 2 * SETTLED - long;
    if (room <= 0) continue;
    const hosts = circles
      .filter((c) => c !== who.home && c.kind === who.home.kind && c.guest)
      .map((c) => ({
        c,
        d: Math.hypot(
          c.middle[0] - who.home.middle[0],
          c.middle[2] - who.home.middle[2],
        ),
      }))
      .filter(({ d }) => d < NEARBY)
      .sort((a, b) => a.d - b.d);
    // The first moment that suits both circles.
    search: for (let attempt = 0; attempt < 8; attempt += 1) {
      const from = who.from + SETTLED + roll(`${name}:${attempt}`) * room;
      const until = from + long;
      // One at a time: a circle does not fall apart for it.
      if (
        visits.some((v) => v.who.home === who.home && overlaps(v, from, until))
      )
        continue;
      for (const { c: host } of hosts) {
        const there = members.some(
          (m) =>
            m.home === host &&
            m.from <= from &&
            m.until >= until + 1 &&
            !away(m, from, until),
        );
        const taken = visits.some(
          (v) => v.host === host && overlaps(v, from, until),
        );
        if (!there || taken) continue;
        visits.push({ who, host, from, until });
        break search;
      }
    }
  }
  for (const who of members) {
    const { npc, stay } = who;
    const own = visits
      .filter((v) => v.who === who)
      .sort((a, b) => a.from - b.from);
    if (!own.length) continue;
    const parts: Activity[] = [];
    let { from } = stay;
    for (const v of own) {
      parts.push({ ...stay, from, until: v.from });
      parts.push({ ...stay, ...v.host.guest!, from: v.from, until: v.until });
      from = v.until;
    }
    parts.push({ ...stay, from });
    npc.activities = npc.activities.flatMap((a) => (a === stay ? parts : [a]));
  }
}
