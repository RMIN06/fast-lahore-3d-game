import { sunAt } from './time';

/**
 * Colours of the sky, sun and haze through the day, matched to photos of the
 * campus: hazy pale days, golden late afternoons, blue-grey dusk with a warm
 * edge, deep blue nights.
 * Linear RGB, 0..1 (sun light may exceed 1). Pure logic.
 */

export type Rgb = [number, number, number];
export interface SkyLook {
  horizon: Rgb;
  middle: Rgb;
  zenith: Rgb;
  /** Colour and strength of the main light: the sun, or the moon at night. */
  light: Rgb;
  strength: number;
  /** Unit vector towards that light. */
  direction: Rgb;
  /** Haze per metre. */
  haze: number;
  exposure: number;
  /** 1 in daylight, 0 at night. */
  day: number;
  stars: number;
  /** 0..1 brightness of lamps and lit windows. */
  lamps: number;
}

interface Key {
  at: number; // sun height in degrees
  horizon: Rgb;
  middle: Rgb;
  zenith: Rgb;
  light: Rgb;
  strength: number;
  haze: number;
  exposure: number;
}

const KEYS: readonly Key[] = [
  {
    at: -14,
    horizon: [0.035, 0.042, 0.07],
    middle: [0.018, 0.025, 0.055],
    zenith: [0.007, 0.011, 0.032],
    light: [0.55, 0.66, 0.95],
    strength: 0.55,
    haze: 0.003,
    exposure: 1.55,
  },
  {
    at: -6,
    horizon: [0.32, 0.26, 0.26],
    middle: [0.14, 0.165, 0.23],
    zenith: [0.055, 0.08, 0.15],
    light: [0.6, 0.6, 0.85],
    strength: 0.25,
    haze: 0.004,
    exposure: 1.35,
  },
  {
    at: -1,
    horizon: [0.84, 0.52, 0.35],
    middle: [0.44, 0.42, 0.45],
    zenith: [0.17, 0.23, 0.35],
    light: [1, 0.4, 0.2],
    strength: 0,
    haze: 0.0045,
    exposure: 1.2,
  },
  {
    at: 5,
    horizon: [0.97, 0.7, 0.47],
    middle: [0.61, 0.6, 0.61],
    zenith: [0.26, 0.36, 0.52],
    light: [1, 0.6, 0.32],
    strength: 2.6,
    haze: 0.0046,
    exposure: 1.05,
  },
  {
    at: 15,
    horizon: [0.92, 0.79, 0.65],
    middle: [0.64, 0.68, 0.74],
    zenith: [0.28, 0.43, 0.66],
    light: [1, 0.79, 0.57],
    strength: 4.4,
    haze: 0.004,
    exposure: 0.97,
  },
  {
    at: 30,
    horizon: [0.85, 0.81, 0.76],
    middle: [0.6, 0.7, 0.81],
    zenith: [0.25, 0.42, 0.69],
    light: [1, 0.89, 0.74],
    strength: 5.2,
    haze: 0.0036,
    exposure: 0.92,
  },
  {
    at: 58,
    horizon: [0.8, 0.82, 0.83],
    middle: [0.52, 0.66, 0.84],
    zenith: [0.2, 0.38, 0.7],
    light: [1, 0.95, 0.86],
    strength: 5.6,
    haze: 0.003,
    exposure: 0.88,
  },
];

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];

export function skyAt(minutes: number): SkyLook {
  const sun = sunAt(minutes);
  const el = sun.elevationDeg;
  const last = KEYS.length - 1;
  let i = KEYS.findIndex((k) => el < k.at);
  if (i === 0) i = 1;
  if (i < 0) i = last;
  const a = KEYS[i - 1]!,
    b = KEYS[i]!;
  const t = Math.max(0, Math.min(1, (el - a.at) / (b.at - a.at)));
  // The light has no strength at -1 degrees, so sun and moon swap unseen there.
  let direction: Rgb = sun.direction;
  if (el < -1) {
    const [x, y, z] = sun.direction;
    const up = Math.max(0.45, -y),
      n = Math.hypot(x, up, z);
    direction = [-x / n, up / n, -z / n];
  }
  return {
    horizon: mixRgb(a.horizon, b.horizon, t),
    middle: mixRgb(a.middle, b.middle, t),
    zenith: mixRgb(a.zenith, b.zenith, t),
    light: mixRgb(a.light, b.light, t),
    strength: mix(a.strength, b.strength, t),
    direction,
    haze: mix(a.haze, b.haze, t),
    exposure: mix(a.exposure, b.exposure, t),
    day: smoothstep(-7, 6, el),
    stars: 1 - smoothstep(-13, -5, el),
    lamps: 1 - smoothstep(-2, 5, el),
  };
}
