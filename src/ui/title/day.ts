import type { Hour } from './HomeSky';

// One day passes while the campus loads: 6:00 at the start, 20:00 when the doors open.
const FROM = 6 * 60,
  TO = 20 * 60;

/** The clock in the sky, in steps of five minutes. */
export const minutesAt = (share: number): number =>
  Math.round((FROM + (TO - FROM) * Math.min(1, Math.max(0, share))) / 5) * 5;

/** Which light it is: dawn, morning, noon, evening or night. */
export const hourAt = (minutes: number): Hour =>
  minutes < 410
    ? 0
    : minutes < 600
      ? 1
      : minutes < 960
        ? 2
        : minutes < 1095
          ? 3
          : 4;
