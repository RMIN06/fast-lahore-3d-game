import { skyAt } from '../systems/sky';
import type { Rgb } from '../systems/sky';
import { MINUTES_PER_DAY, sunAt, sunTimes } from '../systems/time';

// The little sky in the clock window: the same colours as the sky outside.

const channel = (v: number) => {
  const c = Math.max(0, Math.min(1, v));
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.round(s * 255);
};
/** Linear light (0..1) to a CSS colour. */
export const cssColor = (rgb: Rgb): string =>
  `rgb(${rgb.map(channel).join(' ')})`;

export interface SkyPicture {
  horizon: string;
  middle: string;
  zenith: string;
  /** Sun by day, moon by night: 0..1 from left (east) to right, 0..1 upwards. */
  disc: { x: number; y: number; moon: boolean };
  lamps: number;
  stars: number;
}

export function skyPicture(minutes: number): SkyPicture {
  const look = skyAt(minutes);
  const sun = sunAt(minutes);
  const moon = sun.elevationDeg < 0;
  // East (rising) is on the left; the moon crosses while the sun is away.
  const { rise, set } = sunTimes();
  const along = moon
    ? ((minutes - set + MINUTES_PER_DAY) % MINUTES_PER_DAY) /
      (rise - set + MINUTES_PER_DAY)
    : (minutes - rise) / (set - rise);
  return {
    horizon: cssColor(look.horizon),
    middle: cssColor(look.middle),
    zenith: cssColor(look.zenith),
    disc: {
      x: Math.max(0, Math.min(1, along)),
      y: Math.min(1, Math.abs(sun.elevationDeg) / 45),
      moon,
    },
    lamps: look.lamps,
    stars: look.stars,
  };
}
