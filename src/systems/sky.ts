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
  /** The sun itself, also below the horizon, and how strongly it colours the sky around it (0..1). */
  sun: Rgb;
  glow: number;
  /** 0..1 brightness of lamps and lit windows. */
  lamps: number;
  /**
   * Light from all sides on a clear night, thrown back by haze, walls and the city: without it
   * everything that turns away from moon and lamps is black, and faces cannot be read.
   */
  around: Rgb;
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
    horizon: [0.05, 0.06, 0.1],
    middle: [0.023, 0.031, 0.068],
    zenith: [0.009, 0.013, 0.038],
    light: [0.62, 0.72, 0.95],
    strength: 1.5,
    haze: 0.003,
    exposure: 1.5,
  },
  {
    at: -7,
    horizon: [0.15, 0.125, 0.18],
    middle: [0.078, 0.082, 0.145],
    zenith: [0.036, 0.042, 0.088],
    light: [0.62, 0.66, 0.88],
    strength: 0.5,
    haze: 0.0032,
    exposure: 1.2,
  },
  {
    at: -1,
    horizon: [0.52, 0.42, 0.44],
    middle: [0.27, 0.29, 0.42],
    zenith: [0.1, 0.135, 0.27],
    light: [1, 0.4, 0.2],
    strength: 0,
    haze: 0.0038,
    exposure: 1.08,
  },
  {
    at: 5,
    horizon: [0.84, 0.66, 0.47],
    middle: [0.46, 0.49, 0.58],
    zenith: [0.15, 0.24, 0.46],
    light: [1, 0.56, 0.25],
    strength: 3.4,
    haze: 0.004,
    exposure: 1,
  },
  {
    at: 15,
    horizon: [0.77, 0.74, 0.68],
    middle: [0.35, 0.5, 0.72],
    zenith: [0.105, 0.235, 0.52],
    light: [1, 0.76, 0.5],
    strength: 5,
    haze: 0.0034,
    exposure: 0.95,
  },
  {
    at: 30,
    horizon: [0.68, 0.76, 0.82],
    middle: [0.27, 0.46, 0.75],
    zenith: [0.068, 0.2, 0.52],
    light: [1, 0.89, 0.72],
    strength: 5.8,
    haze: 0.0025,
    exposure: 0.92,
  },
  {
    at: 58,
    horizon: [0.66, 0.77, 0.86],
    middle: [0.25, 0.45, 0.78],
    zenith: [0.06, 0.19, 0.53],
    light: [1, 0.95, 0.85],
    strength: 6,
    haze: 0.0023,
    exposure: 0.88,
  },
];

/** What `around` is in the middle of the night. */
const NIGHT_AROUND: Rgb = [0.36, 0.35, 0.39];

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
    stars: 1 - smoothstep(-15, -8, el),
    sun: sun.direction,
    glow: smoothstep(-13, -4, el) * (1 - smoothstep(3, 14, el)),
    lamps: 1 - smoothstep(-2, 5, el),
    around: mixRgb([0, 0, 0], NIGHT_AROUND, 1 - smoothstep(-13, -2, el)),
  };
}
