export type Hour = 0 | 1 | 2 | 3 | 4;

/** A bird from far away, 40 wide, its middle at 0 0. */
export const BIRD =
  'M0 2C-5 -5 -11 -8 -19 -7C-12 -5 -6 0 -2 5L0 7L2 5C6 0 12 -5 19 -7C11 -8 5 -5 0 2Z';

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
