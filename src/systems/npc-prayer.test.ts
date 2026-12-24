import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import { importNavMesh, init } from 'recast-navigation';
import type { NavMesh } from 'recast-navigation';
import campusJson from '../../data/campus.json';
import { loadCampus } from '../world/campus-loader';
import { interiorLayouts } from '../world/interiors';
import { createNpcSim } from '../world/npc-world';
import { pointInPolygon } from './campus-geometry';
import { campusFixtures } from './fixtures';
import { sitsHere } from './interaction';
import { planDay } from './npc';
import type { Activity, NpcDay, Vec3 } from './npc';
import { jummahRows, prayerPlaces } from './npc-prayer';
import { congregationTimes } from './prayer-times';
import { season, sunTimes } from './time';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const info = { campus, layouts: interiorLayouts(campus) };
const places = prayerPlaces(info, () => true);
const today = season.day;

afterEach(() => {
  season.day = today;
});

const gap = (a: Vec3, b: Vec3) =>
  Math.abs(a[1] - b[1]) > 1 ? Infinity : Math.hypot(a[0] - b[0], a[2] - b[2]);

/** Who prays when and where during the day, Jummah left out. */
const prayers = (npcs: readonly NpcDay[]) =>
  npcs.flatMap((npc) =>
    npc.activities
      .filter((a) => a.prayer && a.label !== 'Jummah')
      .map((a) => ({ npc, a, prayer: a.prayer! })),
  );
type Praying = ReturnType<typeof prayers>[number];
const rows = (all: Praying[]) => {
  const groups = new Map<string, Praying[]>();
  for (const p of all) {
    const place = places.find((q) =>
      q.row.some((s) => gap(s.position, p.a.position) < 0.01),
    );
    const key = `${p.a.label} ${place?.id}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  return groups;
};

describe('the prayer places', () => {
  test('each has a first row of mats that belong to one body, side by side', () => {
    expect(places.length).toBeGreaterThanOrEqual(5);
    expect(new Set(places.map((p) => p.body)).size).toBe(2);
    expect(places.filter((p) => p.open).map((p) => p.id)).toEqual([
      'prayer:prayer-tree',
    ]);
    for (const { id, body, row } of places) {
      expect(/girls/i.test(id), id).toBe(body === 'female');
      expect(row.length, id).toBeGreaterThanOrEqual(3);
      row.slice(1).forEach((s, i) => {
        expect(s.yaw).toBe(row[i]!.yaw);
        const apart = gap(s.position, row[i]!.position);
        expect(apart, id).toBeGreaterThan(0.6);
        expect(apart, id).toBeLessThan(1.7);
      });
    }
  });

  test('the player does not sit down on a mat somebody prays on', () => {
    const mats = campusFixtures(campus, info.layouts).filter(
      (f) => f.kind === 'prayer',
    );
    for (const { id, row } of places)
      for (const { position } of row)
        expect(
          mats.some((m) => sitsHere(m, [position])),
          id,
        ).toBe(true);
  });

  test('mats without a way to them are left out', () => {
    expect(prayerPlaces(info, () => false)).toEqual([]);
  });
});

test('the hours follow the sun all year', () => {
  for (let day = 1; day <= 365; day += 13) {
    const { Zuhr, Asr, Maghrib } = congregationTimes(day);
    const { set } = sunTimes(day);
    expect(Zuhr).toBeGreaterThanOrEqual(13 * 60);
    expect(Zuhr).toBeLessThan(13 * 60 + 40);
    expect(Asr).toBeGreaterThan(Zuhr + 90);
    expect(Asr).toBeLessThan(set - 45);
    expect(Maghrib - set).toBeGreaterThan(0);
    expect(Maghrib - set).toBeLessThan(10);
  }
});

describe('a day with prayers', () => {
  const check = (npcs: NpcDay[], day: number, minute: number) => {
    const when = `day ${day}, ${minute} s a minute`;
    const all = prayers(npcs);
    for (const [key, group] of rows(all)) {
      const place = places.find((p) => key.endsWith(p.id))!;
      expect(place, key).toBeDefined();
      expect(group.length, `${key} ${when}`).toBeGreaterThanOrEqual(3);
      expect(group.length, `${key} ${when}`).toBeLessThanOrEqual(8);
      // All begin and end together and face the way of the mats, each on an own one.
      for (const { npc, a, prayer } of group) {
        expect(npc.body, key).toBe(place.body);
        expect(prayer).toEqual(group[0]!.prayer);
        expect(prayer.ends - prayer.begins).toBeGreaterThan(10);
        expect(a.yaw).toBe(place.row[0]!.yaw);
        expect(a.until).toBe(prayer.ends);
        expect(a.from).toBeLessThanOrEqual(prayer.begins + 1);
      }
      expect(new Set(group.map((p) => String(p.a.position))).size).toBe(
        group.length,
      );
    }
    for (const { activities, id } of npcs) {
      // A prayer does not overlap what is before and after it, nobody has one
      // twice, and Jummah comes instead of Zuhr.
      const daily = (a: Activity) => a.prayer && a.label !== 'Jummah';
      activities.slice(1).forEach((a, i) => {
        if (!daily(a) && !daily(activities[i]!)) return;
        expect(
          a.from,
          `${id} ${when}: ${a.label} after ${activities[i]!.label}`,
        ).toBeGreaterThanOrEqual(activities[i]!.until - 0.001);
      });
      const names = activities.filter((a) => a.prayer).map((a) => a.label);
      expect(new Set(names).size).toBe(names.length);
      if (names.includes('Jummah')) expect(names).not.toContain('Zuhr prayer');
    }
    return all;
  };

  test('three to eight people pray at a place, on time, and no plan breaks', () => {
    const seen = new Set<string>();
    for (const minute of [1, 60])
      for (let day = 0; day < 7; day += 1) {
        const npcs = planDay({ ...info, minute, prayerPlaces: places }, day);
        const all = check(npcs, day, minute);
        all.forEach(({ a }) => seen.add(a.label));
        if (day < 5) expect(all.length).toBeGreaterThanOrEqual(6);
      }
    expect([...seen].sort()).toEqual([
      'Asr prayer',
      'Maghrib prayer',
      'Zuhr prayer',
    ]);
  });

  test('nobody misses a class, and people without a prayer do what they always do', () => {
    for (const minute of [1, 60])
      for (let day = 0; day < 5; day += 1) {
        const without = planDay({ ...info, minute }, day);
        const npcs = planDay({ ...info, minute, prayerPlaces: places }, day);
        expect(npcs.map((n) => n.id)).toEqual(without.map((n) => n.id));
        const classes = (n: NpcDay): Activity[] =>
          n.activities.filter((a) => a.kind === 'class');
        npcs.forEach((n, i) => {
          expect(classes(n)).toEqual(classes(without[i]!));
          if (!prayers([n]).length) expect(n).toEqual(without[i]);
          expect(n.activities.at(-1)!.kind).toBe(
            without[i]!.activities.at(-1)!.kind,
          );
        });
      }
  });

  test('the same day is always the same, another one is not', () => {
    const who = (day: number) =>
      prayers(planDay({ ...info, minute: 60, prayerPlaces: places }, day)).map(
        (p) => `${p.npc.id} ${p.a.label} ${p.a.from}`,
      );
    expect(who(1)).toEqual(who(1));
    expect(who(1)).not.toEqual(who(2));
  });

  test('in June as well', () => {
    season.day = 172;
    for (const minute of [1, 60])
      check(planDay({ ...info, minute, prayerPlaces: places }, 1), 1, minute);
  });
});

describe('Jummah', () => {
  const masjid = campus.areas.find((a) => a.kind === 'masjid')!.polygon!;

  test('people stand in rows inside the Masjid', () => {
    const all = jummahRows(masjid, () => true);
    expect(all.length).toBeGreaterThan(60);
    let closest = Infinity;
    all.forEach((a, i) => {
      expect(pointInPolygon([a.position[0], a.position[2]], masjid)).toBe(true);
      for (let k = 0; k < i; k += 1)
        closest = Math.min(closest, gap(a.position, all[k]!.position));
    });
    expect(closest).toBeGreaterThan(0.79);
  });

  test('men go there, and pray no Zuhr in congregation on campus that day', () => {
    for (const minute of [1, 60]) {
      const npcs = planDay({ ...info, minute, prayerPlaces: places }, 4);
      for (const n of npcs)
        for (const a of n.activities) {
          if (a.label === 'Jummah') expect(n.body, n.id).toBe('male');
          if (a.label === 'Zuhr prayer') expect(n.body, n.id).toBe('female');
        }
    }
  });

  test('it takes as long as a prayer does, not the whole time the gate is open', () => {
    const [jummah] = planDay({ ...info, minute: 60 }, 4).flatMap((n) =>
      n.activities.filter((a) => a.label === 'Jummah'),
    );
    const { begins, ends } = jummah!.prayer!;
    expect(ends - begins).toBeLessThanOrEqual(15);
  });

  test('all pray at the same time, each in an own place, while the gate is open', () => {
    for (const minute of [1, 60]) {
      const goers = planDay({ ...info, minute }, 4).flatMap((n) =>
        n.activities.filter((a) => a.label === 'Jummah'),
      );
      expect(goers.length).toBeGreaterThan(30);
      const { begins, ends } = goers[0]!.prayer!;
      expect(begins).toBeGreaterThanOrEqual(12 * 60 + 45);
      expect(ends).toBeLessThanOrEqual(14 * 60);
      // Minutes. On a fast day these are seconds: they may only stand together.
      expect(ends - begins).toBeGreaterThanOrEqual(10);
      goers.forEach((a, i) => {
        expect(a.prayer).toEqual({ begins, ends });
        expect(a.until).toBeGreaterThanOrEqual(ends - 0.001);
        goers.slice(0, i).forEach((b) => {
          expect(gap(a.position, b.position)).toBeGreaterThan(0.6);
        });
      });
    }
  });
});

describe('in the running game', () => {
  let navMesh: NavMesh;
  beforeAll(async () => {
    await init();
    // The navmesh the game ships; npc.test.ts checks that it is up to date.
    const bytes = readFileSync(
      new URL('../../public/navmesh/campus.bin', import.meta.url),
    );
    navMesh = importNavMesh(new Uint8Array(bytes)).navMesh;
  });
  const far: Vec3 = [-300, 0, -300];

  test(
    'everybody reaches the mat, prays there and goes on in time',
    { timeout: 180_000 },
    () => {
      for (const minute of [1, 60]) {
        const { sim, crowd } = createNpcSim(navMesh, campus);
        sim.setMinute(minute);
        sim.setDay(1);
        const plan = prayers(sim.npcs.map((n) => n.day));
        expect(plan.length).toBeGreaterThanOrEqual(6);
        const { Zuhr } = congregationTimes();
        const zuhr = plan.filter((p) => p.a.label === 'Zuhr prayer');
        expect(zuhr.length).toBeGreaterThanOrEqual(3);
        const step = minute === 1 ? 0.1 : 0.5;
        const on = new Map<string, number>();
        const end = Math.max(...zuhr.map((p) => p.prayer.ends));
        for (
          let minutes = Zuhr - (minute === 1 ? 60 : 12);
          minutes < end + (minute === 1 ? 45 : 8);
          minutes += step / minute
        ) {
          sim.update(step, { day: 1, minutes }, far);
          for (const npc of sim.npcs) {
            const prayer = sim.praying(npc);
            if (!prayer) continue;
            const { a } = zuhr.find((p) => p.npc.id === npc.day.id)!;
            expect(gap(npc.position, a.position)).toBeLessThan(0.15);
            if (!on.has(npc.day.id)) on.set(npc.day.id, minutes);
          }
        }
        for (const { npc, prayer } of zuhr) {
          expect(on.get(npc.id), npc.id).toBeDefined();
          // Hardly anybody comes in the middle of it.
          expect(on.get(npc.id)!).toBeLessThan(
            prayer.begins + (minute === 1 ? 12 : 3),
          );
        }
        expect(sim.npcs.filter((n) => sim.praying(n))).toEqual([]);
        expect(sim.stats.pathFailures).toBe(0);
        expect(sim.stats.stuck).toBe(0);
        crowd.destroy();
      }
    },
  );

  test(
    'a player beside the row sees them stand on their mats, facing the same way',
    { timeout: 120_000 },
    () => {
      const { sim, crowd } = createNpcSim(navMesh, campus);
      sim.setMinute(60);
      sim.setDay(1);
      const zuhr = prayers(sim.npcs.map((n) => n.day)).filter(
        (p) => p.a.label === 'Zuhr prayer',
      );
      for (const group of rows(zuhr).values()) {
        const { begins } = group[0]!.prayer;
        const [x, y, z] = group[0]!.a.position;
        for (let k = 0; k < 400; k += 1)
          sim.update(0.1, { day: 1, minutes: begins + 4 + k / 600 }, [
            x + 3,
            y,
            z + 3,
          ]);
        for (const { npc, a } of group) {
          const state = sim.npcs.find((n) => n.day.id === npc.id)!;
          expect(sim.praying(state), npc.id).toBeDefined();
          expect(gap(state.position, a.position), npc.id).toBeLessThan(0.15);
          const turn = Math.abs(state.heading - a.yaw!) % (2 * Math.PI);
          expect(Math.min(turn, 2 * Math.PI - turn), npc.id).toBeLessThan(0.1);
        }
      }
      crowd.destroy();
    },
  );

  test(
    'a mat the player stands on is left to them',
    { timeout: 120_000 },
    () => {
      for (const minute of [1, 60]) {
        const { sim, crowd } = createNpcSim(navMesh, campus);
        sim.setMinute(minute);
        sim.setDay(1);
        const zuhr = prayers(sim.npcs.map((n) => n.day)).filter(
          (p) => p.a.label === 'Zuhr prayer',
        );
        const [group] = [...rows(zuhr).values()];
        const { begins, ends } = group![0]!.prayer;
        const mine = group![1]!;
        const step = minute === 1 ? 0.1 : 0.25;
        const praying = new Set<string>();
        for (
          let minutes = begins - (minute === 1 ? 60 : 10);
          minutes < ends + 1;
          minutes += step / minute
        ) {
          sim.update(step, { day: 1, minutes }, mine.a.position);
          for (const npc of sim.npcs)
            if (sim.praying(npc)) praying.add(npc.day.id);
          const other = sim.npcs.find((n) => n.day.id === mine.npc.id)!;
          expect(sim.praying(other), `${minutes}`).toBeUndefined();
        }
        // The others come all the same.
        for (const { npc } of group!)
          expect(praying.has(npc.id), npc.id).toBe(npc.id !== mine.npc.id);
        crowd.destroy();
      }
    },
  );

  test(
    'who sheltered from the rain does not walk out for the end of a prayer',
    { timeout: 60_000 },
    () => {
      const { sim, crowd } = createNpcSim(navMesh, campus);
      sim.setMinute(60);
      let found = 0;
      for (let day = 0; day < 5 && !found; day += 1) {
        sim.setRain(false);
        sim.setDay(day);
        const wet = prayers(sim.npcs.map((n) => n.day)).filter((p) => p.a.dry);
        if (!wet.length) continue;
        found += 1;
        const { begins, ends } = wet[0]!.prayer;
        const label = wet[0]!.a.label;
        const group = wet.filter((p) => p.a.label === label);
        const state = (p: Praying) =>
          sim.npcs.find((n) => n.day.id === p.npc.id)!;
        const doing = (p: Praying) => {
          const n = state(p);
          return n.day.activities[n.index]?.label;
        };
        sim.setRain(true);
        sim.update(0.1, { day, minutes: begins + 3 }, far);
        sim.update(0.1, { day, minutes: ends - 2 }, far);
        sim.setRain(false);
        for (const p of group) expect(doing(p), p.npc.id).not.toBe(label);
        // In time for it they do go out.
        sim.day = -1;
        sim.setRain(true);
        sim.update(0.1, { day, minutes: begins - 9 }, far);
        sim.setRain(false);
        const on = new Set<string>();
        for (
          let minutes = begins - 9;
          minutes < begins + 4;
          minutes += 1 / 120
        ) {
          sim.update(0.5, { day, minutes }, far);
          for (const p of group) if (sim.praying(state(p))) on.add(p.npc.id);
        }
        expect(on.size).toBe(group.length);
      }
      expect(found).toBe(1);
      crowd.destroy();
    },
  );

  test(
    'rain sends people under the tree back under a roof',
    { timeout: 60_000 },
    () => {
      const { sim, crowd } = createNpcSim(navMesh, campus);
      sim.setMinute(60);
      let found = 0;
      for (let day = 0; day < 5; day += 1) {
        sim.setDay(day);
        for (const { npc, prayer, a } of prayers(sim.npcs.map((n) => n.day))) {
          if (!a.dry) continue;
          found += 1;
          const state = () => sim.npcs.find((n) => n.day.id === npc.id)!;
          sim.setRain(false);
          sim.day = -1;
          sim.update(0.1, { day, minutes: prayer.begins + 3 }, far);
          expect(sim.praying(state())).toEqual(prayer);
          sim.setRain(true);
          expect(sim.praying(state())).toBeUndefined();
          sim.setRain(false);
          if (found % 4 === 0) break;
        }
      }
      expect(found).toBeGreaterThan(0);
      crowd.destroy();
    },
  );
});
