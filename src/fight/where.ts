import type { Prayer } from '../systems/prayer-times';
import {
  atJummah,
  congregationTimes,
  prayerTimes,
  PRAYERS,
} from '../systems/prayer-times';
import { RESPECT } from './rules';

// Where and when nobody lifts a hand. One function answers; `Place` is filled in
// by now.ts. Pure.

export interface Place {
  /** The figure of the player. */
  body: 'male' | 'female';
  /** Kind of the room the feet are in; nothing outdoors and in corridors. */
  room: string | undefined;
  /** Metres to the nearest prayer place; 0 inside. */
  prayer: number;
  day: number;
  minutes: number;
  /** Day of the year, for the sun. */
  season?: number | undefined;
  /** Recitation is heard, or the Quran is open. */
  quran: boolean;
  /** A small game, story, film, tutorial, dialogue, menu, phone camera or group photo. */
  busy: boolean;
  /** In a vehicle, or on the way to its door. */
  rides: boolean;
  seated: boolean;
}

/** Classes, exams, the library, the Medical Centre, and where one is alone. */
export const BLOCKED_ROOMS: ReadonlySet<string> = new Set([
  'classroom',
  'lab',
  'auditorium',
  'seminar_hall',
  'library',
  'medical',
  'office',
  'prayer_room',
  'washroom',
]);

/** From the call until so many minutes later. */
const ADHAN = 5;

/** Is a prayer called now, or prayed together on the campus? */
export function atPrayer(minutes: number, season?: number): Prayer | undefined {
  const times = prayerTimes(season);
  const called = PRAYERS.find(
    (p) => minutes >= times[p] && minutes < times[p] + ADHAN,
  );
  if (called) return called;
  const { Zuhr, Asr, Maghrib } = congregationTimes(season);
  return (
    [
      ['dhuhr', Zuhr],
      ['asr', Asr],
      ['maghrib', Maghrib],
    ] as const
  ).find(([, at]) => minutes >= at - ADHAN && minutes < at + ADHAN)?.[0];
}

/** Why there is no fight now: what is said, or '' for nothing. Undefined: it may be. */
export function mayFight(p: Place): string | undefined {
  if (p.body !== 'male' || p.busy || p.rides || p.seated) return '';
  if (p.prayer <= RESPECT) return 'Not here. People pray here.';
  if (atJummah(p.day, p.minutes)) return 'Not now. It is time for Jummah.';
  if (atPrayer(p.minutes, p.season) !== undefined)
    return 'Not now. It is time to pray.';
  if (p.quran) return 'Not now.';
  if (p.room && BLOCKED_ROOMS.has(p.room)) return 'Not in here.';
  return undefined;
}

/** From a point to a polygon on the ground (m); 0 inside. */
export function distanceTo(
  polygon: readonly (readonly [number, number])[],
  x: number,
  z: number,
): number {
  let inside = false,
    least = Infinity;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [ax, az] = polygon[i]!,
      [bx, bz] = polygon[j]!;
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax)
      inside = !inside;
    const dx = bx - ax,
      dz = bz - az;
    const k = Math.min(
      1,
      Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)),
    );
    least = Math.min(least, Math.hypot(x - ax - dx * k, z - az - dz * k));
  }
  return inside ? 0 : least;
}
