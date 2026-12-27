import { expect, test } from 'vitest';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';
import { congregationTimes, prayerTimes } from '../systems/prayer-times';
import { prayerGrounds, toPrayer } from './now';
import { RESPECT } from './rules';
import { atPrayer, BLOCKED_ROOMS, distanceTo, mayFight } from './where';
import type { Place } from './where';

const SEASON = 361;
const open: Place = {
  body: 'male',
  room: undefined,
  prayer: 80,
  day: 0,
  minutes: 11 * 60,
  season: SEASON,
  quran: false,
  busy: false,
  rides: false,
  seated: false,
};
const not = (change: Partial<Place>) => mayFight({ ...open, ...change });

test('on the open campus in the morning', () => {
  expect(mayFight(open)).toBeUndefined();
  expect(not({ room: 'cafe' })).toBeUndefined();
});

test('every line of the rule', () => {
  expect(not({ body: 'female' })).toBe('');
  expect(not({ busy: true })).toBe('');
  expect(not({ rides: true })).toBe('');
  expect(not({ seated: true })).toBe('');
  expect(not({ quran: true })).toBeTruthy();
  expect(not({ prayer: 0 })).toBeTruthy();
  expect(not({ prayer: RESPECT })).toBeTruthy();
  expect(not({ prayer: RESPECT + 0.1 })).toBeUndefined();
  for (const room of BLOCKED_ROOMS) expect(not({ room }), room).toBeTruthy();
  for (const room of ['classroom', 'lab', 'library', 'medical', 'prayer_room'])
    expect(BLOCKED_ROOMS.has(room), room).toBe(true);
});

test('Jummah, the call to prayer and the prayer together', () => {
  expect(not({ day: 4, minutes: 13 * 60 + 10 })).toBeTruthy();
  expect(not({ day: 3, minutes: 13 * 60 + 30 })).toBeUndefined();
  const times = prayerTimes(SEASON);
  for (const p of ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const) {
    expect(atPrayer(times[p], SEASON), p).toBe(p);
    expect(not({ minutes: times[p] + 2 }), p).toBeTruthy();
  }
  for (const at of Object.values(congregationTimes(SEASON)))
    expect(not({ minutes: at })).toBeTruthy();
});

test('at every prayer place of the campus, and 15 m around it', () => {
  const { campus } = loadedCampus;
  const rooms = interiorLayouts(campus).flatMap((l) =>
    l.floors.flatMap((f) => f.rooms.filter((r) => r.kind === 'prayer_room')),
  );
  const areas = campus.areas.filter((a) =>
    ['prayer', 'masjid'].includes(a.kind),
  );
  expect(rooms.length).toBeGreaterThan(0);
  expect(areas.length).toBeGreaterThan(1);
  expect(prayerGrounds()).toHaveLength(rooms.length + areas.length);
  for (const g of prayerGrounds()) {
    const x = g.reduce((s, p) => s + p[0], 0) / g.length,
      z = g.reduce((s, p) => s + p[1], 0) / g.length;
    expect(not({ prayer: toPrayer(x, z) })).toBeTruthy();
    for (const [px, pz] of g) {
      const d = Math.hypot(px - x, pz - z);
      const out = (m: number) =>
        toPrayer(px + ((px - x) / d) * m, pz + ((pz - z) / d) * m);
      expect(not({ prayer: out(14.5) })).toBeTruthy();
    }
  }
});

test('the distance to a place', () => {
  const box = [
    [0, 0],
    [10, 0],
    [10, 4],
    [0, 4],
  ] as const;
  expect(distanceTo(box, 5, 2)).toBe(0);
  expect(distanceTo(box, 5, 7)).toBeCloseTo(3);
  expect(distanceTo(box, 13, 8)).toBeCloseTo(5);
});
