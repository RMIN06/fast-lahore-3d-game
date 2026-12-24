import {
  DAYS,
  LATITUDE,
  LONGITUDE,
  MINUTES_PER_DAY,
  season,
  solarDay,
} from './time';

// Prayer times and the qibla for the campus, worked out from the sun as the
// timetables do it: University of Islamic Sciences, Karachi (the sun 18 degrees
// below the horizon for Fajr and Isha), Hanafi Asr. Pure logic, no connection
// needed; the test compares it with published times. The prayer app and the
// students who pray (npc-prayer.ts) both take their times from here.

export const METHOD = 'University of Islamic Sciences, Karachi';
export const MADHAB = 'Hanafi';

export const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const;
export type Prayer = (typeof PRAYERS)[number];
export const PRAYER_NAME: Record<Prayer, string> = {
  fajr: 'Fajr',
  dhuhr: 'Zuhr',
  asr: 'Asr',
  maghrib: 'Maghrib',
  isha: 'Isha',
};
/** When each prayer begins and when the sun rises: whole minutes after midnight. */
export type PrayerTimes = Record<Prayer | 'sunrise', number>;

const RAD = Math.PI / 180;
const TWILIGHT = -18;
/** Upper edge of the sun on the horizon, bent light included. */
const HORIZON = -0.833;
/** Hanafi: a shadow as long as the thing twice over, on top of the one at noon. */
const SHADOWS = 2;
/** The sun must have passed its highest point (as in the Karachi timetables). */
const AFTER_NOON = 1;

/**
 * Times for a day of the year (1 = 1 January).
 *
 * @example
 * formatTime(prayerTimes(358).fajr); // "05:32" on 24 December
 */
export function prayerTimes(day = season.day): PrayerTimes {
  const { noon } = solarDay(day);
  const phi = LATITUDE * RAD;
  /** Minutes from noon until the sun stands `height` degrees high; the tilt is taken at about that hour. */
  const until = (height: (tilt: number) => number, side: -1 | 1) => {
    let minutes = side * 6 * 60;
    for (let i = 0; i < 2; i += 1) {
      const { tilt } = solarDay(day + (noon + minutes) / MINUTES_PER_DAY - 0.5);
      const cos =
        (Math.sin(height(tilt) * RAD) - Math.sin(phi) * Math.sin(tilt)) /
        (Math.cos(phi) * Math.cos(tilt));
      minutes = (side * 4 * Math.acos(cos)) / RAD;
    }
    return noon + minutes;
  };
  const at = (height: number) => () => height;
  const shadow = (tilt: number) =>
    Math.atan(1 / (SHADOWS + Math.tan(Math.abs(phi - tilt)))) / RAD;
  return {
    fajr: Math.round(until(at(TWILIGHT), -1)),
    sunrise: Math.round(until(at(HORIZON), -1)),
    dhuhr: Math.round(noon) + AFTER_NOON,
    asr: Math.round(until(shadow, 1)),
    maghrib: Math.round(until(at(HORIZON), 1)),
    isha: Math.round(until(at(TWILIGHT), 1)),
  };
}

/**
 * When people on the campus pray together, a while after the prayer's time has
 * begun. Placeholders (OPEN_QUESTIONS #46): the real ones hang on a board
 * nobody has photographed.
 */
export function congregationTimes(day = season.day) {
  const { asr, maghrib } = prayerTimes(day);
  return { Zuhr: 13 * 60 + 3, Asr: asr + 8, Maghrib: maghrib + 4 };
}
/** So long after the sun has set nobody misses Maghrib for something else (minutes). */
export const AFTER_MAGHRIB = 25;
/** A scene in the evening begins at this hour, or after Maghrib when that is just then. */
export function clearOfMaghrib(minutes: number, day = season.day): number {
  const { maghrib } = prayerTimes(day);
  return minutes > maghrib - 5 && minutes < maghrib + AFTER_MAGHRIB
    ? maghrib + AFTER_MAGHRIB
    : minutes;
}

/** Jummah in the Masjid, as the student map says. */
export const JUMMAH_BEGINS = 13 * 60 + 10;
/** Fridays while the gate to the Masjid is open: nobody is invited to anything else then. */
export const atJummah = (day: number, minutes: number): boolean =>
  DAYS[day] === 'Fri' && minutes >= 12 * 60 + 45 && minutes < 14 * 60;

/** When this prayer is prayed together on the campus; nothing for Fajr and Isha. */
export function togetherAt(
  prayer: Prayer,
  friday: boolean,
  day = season.day,
): number | undefined {
  if (prayer === 'dhuhr' && friday) return JUMMAH_BEGINS;
  const times: Partial<Record<string, number>> = congregationTimes(day);
  return times[PRAYER_NAME[prayer]];
}

export interface NextPrayer {
  prayer: Prayer;
  /** Minutes after midnight, of the next day when `tomorrow`. */
  at: number;
  /** Whole minutes until then. */
  wait: number;
  tomorrow: boolean;
}

/** The prayer that begins next at this time of day. */
export function nextPrayer(minutes: number, day = season.day): NextPrayer {
  const times = prayerTimes(day);
  const prayer = PRAYERS.find((p) => times[p] > minutes);
  if (prayer)
    return {
      prayer,
      at: times[prayer],
      wait: Math.ceil(times[prayer] - minutes),
      tomorrow: false,
    };
  const at = prayerTimes(day + 1).fajr;
  return {
    prayer: 'fajr',
    at,
    wait: Math.ceil(at + MINUTES_PER_DAY - minutes),
    tomorrow: true,
  };
}

/** The prayer whose time it is now; none between sunrise and noon. */
export function prayerNow(
  minutes: number,
  day = season.day,
): Prayer | undefined {
  const times = prayerTimes(day);
  if (minutes < times.fajr) return 'isha';
  if (minutes >= times.sunrise && minutes < times.dhuhr) return undefined;
  return [...PRAYERS].reverse().find((p) => times[p] <= minutes);
}

/** A longer step than this (minutes) is a change of the clock, not time passing. */
const JUMP = 5;

/** The prayer that began between two looks at the clock, if one did. */
export function prayerBegan(
  from: number,
  to: number,
  day = season.day,
): Prayer | undefined {
  if (to <= from || to - from > JUMP) return undefined;
  const times = prayerTimes(day);
  return PRAYERS.find((p) => from < times[p] && to >= times[p]);
}

/** "in 1 h 05 min" */
export const waitText = (minutes: number): string => {
  const h = Math.floor(minutes / 60),
    m = minutes % 60;
  return h ? `in ${h} h ${String(m).padStart(2, '0')} min` : `in ${m} min`;
};

/** The Kaaba in Makkah. */
const KAABA = { latitude: 21.4225, longitude: 39.8262 };

/** Compass bearing of the qibla: degrees clockwise from true north, along the shortest way. */
export function qiblaBearing(
  latitude = LATITUDE,
  longitude = LONGITUDE,
): number {
  const a = latitude * RAD,
    b = KAABA.latitude * RAD,
    d = (KAABA.longitude - longitude) * RAD;
  return (
    (Math.atan2(
      Math.sin(d),
      Math.cos(a) * Math.tan(b) - Math.sin(a) * Math.cos(d),
    ) /
      RAD +
      360) %
    360
  );
}
