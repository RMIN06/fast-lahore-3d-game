import type { Campus } from '../types/campus';

// Game time (GAMEPLAY_SPEC §4): 24 in-game hours = 24 real minutes at ×1,
// i.e. one game minute per real second. Pure logic; no rendering here.

export const MINUTES_PER_DAY = 24 * 60;
export const REAL_SECONDS_PER_GAME_DAY = 24 * 60;
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export type Weekday = (typeof DAYS)[number];
export const SPEEDS = [0.5, 1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];
/** Default start for new players (OPEN_QUESTIONS #20): Monday 08:30. */
export const START = { day: 0, minutes: 8 * 60 + 30 };
/** The very first visit begins between two classes, when students walk past every department. */
export const FIRST_START = { day: 0, minutes: 11 * 60 + 4 };
/** The campus on the globe, and Pakistan's clock (no summer time). */
export const LATITUDE = 31.482,
  LONGITUDE = 74.303,
  UTC_OFFSET = 5 * 60;

export type DayType = 'weekday' | 'saturday' | 'sunday';

/** What the clocks in Lahore show, wherever the player is. */
export function lahoreTime(now: number): {
  day: number;
  minutes: number;
  /** 1 = 1 January. */
  dayOfYear: number;
} {
  const local = now + UTC_OFFSET * 60_000;
  const date = new Date(local);
  const midnight = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
  );
  return {
    day: (date.getUTCDay() + 6) % 7,
    minutes: (local - midnight) / 60_000,
    dayOfYear:
      1 + (midnight - Date.UTC(date.getUTCFullYear(), 0, 1)) / 86_400_000,
  };
}

export class GameClock {
  day = START.day;
  minutes = START.minutes;
  speed: Speed = 1;
  paused = false;
  /** Shows the real time in Lahore instead of a day of 24 minutes. */
  live = false;
  /** The computer's clock; tests set their own. */
  now = () => Date.now();

  /** Real seconds in one game minute. */
  get minuteSeconds(): number {
    return this.live ? 60 : REAL_SECONDS_PER_GAME_DAY / MINUTES_PER_DAY;
  }

  setLive(live: boolean): void {
    this.live = live;
    const real = lahoreTime(this.now());
    season.day = real.dayOfYear;
    if (!live) return;
    this.speed = 1;
    this.day = real.day;
    this.minutes = real.minutes;
  }

  /** Advance by real elapsed seconds. */
  advance(realSeconds: number): void {
    if (this.paused || realSeconds <= 0) return;
    if (this.live) {
      this.setLive(true);
      return;
    }
    this.minutes +=
      realSeconds * this.speed * (MINUTES_PER_DAY / REAL_SECONDS_PER_GAME_DAY);
    while (this.minutes >= MINUTES_PER_DAY) {
      this.minutes -= MINUTES_PER_DAY;
      this.day = (this.day + 1) % 7;
    }
  }

  setTime(minutes: number): void {
    if (!Number.isFinite(minutes)) throw new Error('Invalid time');
    this.live = false; // a chosen time is never the real one
    this.minutes =
      ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  }

  setDay(day: number): void {
    if (!Number.isInteger(day) || day < 0 || day > 6)
      throw new Error('Day must be 0 (Mon) to 6 (Sun)');
    this.live = false;
    this.day = day;
  }

  setSpeed(speed: Speed): void {
    this.speed = speed;
  }

  get weekday(): Weekday {
    return DAYS[this.day]!;
  }

  get dayType(): DayType {
    return this.day === 5 ? 'saturday' : this.day === 6 ? 'sunday' : 'weekday';
  }

  /** "Mon 08:30" */
  label(): string {
    return `${this.weekday} ${formatTime(this.minutes)}`;
  }
}

export const formatTime = (minutes: number): string => {
  const whole = Math.floor(minutes);
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
};

/** "HH:MM" (24 hour) to minutes after midnight. */
export function parseTime(text: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(text);
  if (!match) throw new Error('Expected HH:MM (24 hour)');
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Gate schedule from campus data. Gates with an `opens` rule are open only in
 * that window (e.g. the Masjid-side gate on Friday for Jummah); gates without
 * one stay closed because no off-campus areas exist (PRD §2).
 */
export function isGateOpen(
  gate: Campus['gates'][number],
  day: number,
  minutes: number,
): boolean {
  const rule = gate.opens;
  if (!rule) return false;
  if (rule.days && !rule.days.includes(DAYS[day]!)) return false;
  const from = rule.fromTime ? parseTime(rule.fromTime) : 0;
  const to = rule.toTime ? parseTime(rule.toTime) : MINUTES_PER_DAY;
  return minutes >= from && minutes < to;
}

/** So long before and after its hours the guard still lets people through a gate (minutes). */
const HELD = 10;
/** People this close walk through it (m). */
const AT_GATE = 4;

/** The guard holds a gate for somebody who comes a little early or late. */
export function isGateHeld(
  gate: Campus['gates'][number],
  day: number,
  minutes: number,
  people: readonly (readonly [number, number, number])[],
): boolean {
  const near =
    isGateOpen(gate, day, minutes + HELD) ||
    isGateOpen(gate, day, minutes - HELD);
  if (!near || !gate.position) return false;
  const [gx, gz] = gate.position;
  return people.some(([x, , z]) => Math.hypot(x - gx, z - gz) < AT_GATE);
}

export interface SunState {
  elevationDeg: number;
  /** Compass bearing, degrees clockwise from north. */
  azimuthDeg: number;
  /** Unit vector toward the sun: +X east, +Y up, +Z south. */
  direction: [number, number, number];
}

/** The date the sun follows, as a day of the year. Spring until the game reads the real one. */
export const season = { day: 80 };

const RAD = Math.PI / 180;
/** Upper edge of the sun on the horizon, bent light included. */
const RISING = -0.833;

/** Tilt of the sun (radians) and its highest moment (minutes after midnight in Lahore): Spencer's series. */
export function solarDay(day: number): { tilt: number; noon: number } {
  const g = (2 * Math.PI * (day - 0.5)) / 365;
  const c = (n: number) => Math.cos(n * g),
    s = (n: number) => Math.sin(n * g);
  const equation =
    229.18 *
    (0.000075 +
      0.001868 * c(1) -
      0.032077 * s(1) -
      0.014615 * c(2) -
      0.040849 * s(2));
  return {
    tilt:
      0.006918 -
      0.399912 * c(1) +
      0.070257 * s(1) -
      0.006758 * c(2) +
      0.000907 * s(2) -
      0.002697 * c(3) +
      0.00148 * s(3),
    noon: 12 * 60 - equation - 4 * (LONGITUDE - UTC_OFFSET / 4),
  };
}

/** Sunrise and sunset in Lahore, minutes after midnight. */
export function sunTimes(day = season.day): { rise: number; set: number } {
  const { tilt, noon } = solarDay(day);
  const phi = LATITUDE * RAD;
  const half =
    Math.acos(
      (Math.sin(RISING * RAD) - Math.sin(phi) * Math.sin(tilt)) /
        (Math.cos(phi) * Math.cos(tilt)),
    ) / RAD;
  return { rise: noon - half * 4, set: noon + half * 4 };
}

/**
 * Where the sun really stands over the campus.
 *
 * @example
 * sunAt(12 * 60, 359).elevationDeg; // about 35: a low sun at Christmas
 */
export function sunAt(minutes: number, day = season.day): SunState {
  const { tilt, noon } = solarDay(day);
  const phi = LATITUDE * RAD,
    hour = ((minutes - noon) / 4) * RAD;
  // East, up and south parts of the unit vector towards the sun.
  const direction: SunState['direction'] = [
    -Math.cos(tilt) * Math.sin(hour),
    Math.sin(phi) * Math.sin(tilt) +
      Math.cos(phi) * Math.cos(tilt) * Math.cos(hour),
    Math.sin(phi) * Math.cos(tilt) * Math.cos(hour) -
      Math.cos(phi) * Math.sin(tilt),
  ];
  return {
    elevationDeg: Math.asin(direction[1]) / RAD,
    azimuthDeg: (Math.atan2(direction[0], -direction[2]) / RAD + 360) % 360,
    direction,
  };
}
