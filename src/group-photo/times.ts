import {
  JUMMAH_BEGINS,
  prayerTimes,
  togetherAt,
} from '../systems/prayer-times';
import { parseTime, season, sunAt } from '../systems/time';
import { SLOTS } from '../systems/timetable';
import { groupPhoto } from './data';

// When the friends meet: in daylight, off class hours, and not when people pray.

/** Friday prayer with its sermon and the way back (minutes). */
const JUMMAH_MINUTES = 50;
const FRIDAY = 4;

/** Do their classes keep them away? They share some free periods; the weekend has no classes. */
export function inClass(day: number, minutes: number): boolean {
  if (day > FRIDAY) return false;
  const { beforeClass, afterClass, free } = groupPhoto().times;
  return SLOTS.some(
    (s, i) =>
      !free[day]!.includes(i) &&
      minutes > s.from - beforeClass &&
      minutes < s.to + afterClass,
  );
}

/** Is it the time of a prayer, or just before one? */
export function atPrayer(
  day: number,
  minutes: number,
  date = season.day,
): boolean {
  const { beforePrayer, afterPrayer } = groupPhoto().times;
  if (
    day === FRIDAY &&
    minutes > JUMMAH_BEGINS - 20 &&
    minutes < JUMMAH_BEGINS + JUMMAH_MINUTES
  )
    return true;
  const times = prayerTimes(date);
  return (['dhuhr', 'asr', 'maghrib'] as const).some((p) =>
    [times[p], togetherAt(p, day === FRIDAY, date)].some(
      (at) =>
        at !== undefined &&
        minutes > at - beforePrayer &&
        minutes < at + afterPrayer,
    ),
  );
}

export const inDaylight = (minutes: number, date = season.day): boolean =>
  sunAt(minutes, date).elevationDeg >= groupPhoto().times.sunAbove;

/** Are the friends in the garden now? */
export function photoTime(
  day: number,
  minutes: number,
  date = season.day,
): boolean {
  const { earliest, latest } = groupPhoto().times;
  return (
    minutes >= parseTime(earliest) &&
    minutes <= parseTime(latest) &&
    inDaylight(minutes, date) &&
    !inClass(day, minutes) &&
    !atPrayer(day, minutes, date)
  );
}
