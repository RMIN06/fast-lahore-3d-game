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
    horizon: [0.05, 0.062, 0.1],
    middle: [0.02, 0.028, 0.064],
    zenith: [0.0075, 0.0115, 0.035],
    light: [0.5, 0.69, 1],
    strength: 0.8,
    haze: 0.0026,
    exposure: 1.75,
  },
  {
    at: -7,
    horizon: [0.2, 0.125, 0.17],
    middle: [0.095, 0.078, 0.15],
    zenith: [0.036, 0.042, 0.088],
    light: [0.62, 0.66, 0.88],
    strength: 0.5,
    haze: 0.0032,
    exposure: 1.2,
  },
  {
    at: -1,
    horizon: [0.74, 0.41, 0.33],
    middle: [0.42, 0.3, 0.38],
    zenith: [0.13, 0.14, 0.28],
    light: [1, 0.4, 0.2],
    strength: 0,
    haze: 0.0042,
    exposure: 1.12,
  },
  {
    at: 5,
    horizon: [0.95, 0.64, 0.4],
    middle: [0.56, 0.49, 0.5],
    zenith: [0.19, 0.26, 0.44],
    light: [1, 0.5, 0.2],
    strength: 4,
    haze: 0.0047,
    exposure: 1.04,
  },
  {
    at: 15,
    horizon: [0.88, 0.76, 0.6],
    middle: [0.46, 0.54, 0.64],
    zenith: [0.14, 0.26, 0.48],
    light: [1, 0.7, 0.41],
    strength: 5,
    haze: 0.0045,
    exposure: 0.97,
  },
  {
    at: 30,
    horizon: [0.79, 0.8, 0.79],
    middle: [0.38, 0.53, 0.71],
    zenith: [0.1, 0.24, 0.5],
    light: [1, 0.87, 0.67],
    strength: 5.3,
    haze: 0.0042,
    exposure: 0.92,
  },
  {
    at: 58,
    horizon: [0.75, 0.8, 0.83],
    middle: [0.34, 0.51, 0.75],
    zenith: [0.085, 0.22, 0.52],
    light: [1, 0.94, 0.82],
    strength: 5.5,
    haze: 0.0038,
    exposure: 0.88,
  },
];

/** Colour of the mist over the lawns. */
const MORNING: Rgb = [0.86, 0.82, 0.76];

/** Height and north share of the moon's direction. */
const MOON_UP = 0.72,
  MOON_NORTH = -0.8;

/** What `around` is in the middle of the night. */
const NIGHT_AROUND: Rgb = [0.56, 0.6, 0.8];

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
    // Not the way of the real moon, which stands behind the fronts of the campus all night: this one
    // crosses the north, so that brick, arches and faces towards Gate 5 lie in its light.
    const x = -0.85 * sun.direction[0] - 0.22,
      n = Math.hypot(x, MOON_UP, MOON_NORTH);
    direction = [x / n, MOON_UP / n, MOON_NORTH / n];
  }
  // Mornings are pale and misty: the damp of the night still hangs over the lawns.
  const morning =
    minutes < 720 ? smoothstep(-9, 3, el) * (1 - smoothstep(12, 33, el)) : 0;
  return {
    horizon: mixRgb(
      mixRgb(a.horizon, b.horizon, t),
      MORNING,
      0.5 * morning * smoothstep(-3, 9, el),
    ),
    middle: mixRgb(a.middle, b.middle, t),
    zenith: mixRgb(a.zenith, b.zenith, t),
    light: mixRgb(a.light, b.light, t),
    strength: mix(a.strength, b.strength, t),
    direction,
    haze: mix(a.haze, b.haze, t) + 0.0006 * morning,
    exposure: mix(a.exposure, b.exposure, t),
    day: smoothstep(-7, 6, el),
    stars: 1 - smoothstep(-15, -8, el),
    sun: sun.direction,
    glow: smoothstep(-13, -4, el) * (1 - smoothstep(3, 14, el)),
    lamps: 1 - smoothstep(-2, 5, el),
    around: mixRgb([0, 0, 0], NIGHT_AROUND, 1 - smoothstep(-13, -2, el)),
  };
}
