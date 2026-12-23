import { z } from 'zod';
import type { Rgb, SkyLook } from './sky';
import { season, sunAt } from './time';

/**
 * Weather over the campus: what the service reports (api/weather.ts) turned
 * into what the game draws, and what clouds, fog and rain do to the sky and the
 * light. Pure logic.
 */
export interface Weather {
  /** Share of the sky under cloud, 0..1. */
  cloud: number;
  /** 0 white heaps .. 1 dark rain clouds. */
  dark: number;
  /** How far one can see, in metres. */
  sight: number;
  /** 0 dry .. 1 pouring. */
  rain: number;
  thunder: boolean;
  /** Wind in m/s, blowing towards the east and the south. */
  wind: readonly [number, number];
  /** Mist lying on the ground under an open sky: 0 none .. 1 a winter dawn. */
  mist: number;
}

export interface WeatherReport extends Weather {
  /** "Fog", "Light rain", ... */
  name: string;
  /** Degrees Celsius. */
  temperature: number;
  /** When it was measured, ms since 1970. */
  at: number;
}

/** A fine day with some heap clouds, as in most photos of the campus. */
export const FAIR: Weather = {
  cloud: 0.38,
  dark: 0,
  sight: 20000,
  rain: 0,
  thunder: false,
  wind: [2.9, 1.1],
  mist: 0,
};

/** The weather a player can pick for the fast day. */
export const WEATHERS = {
  fair: { ...FAIR, name: 'Fine' },
  cloudy: { ...FAIR, cloud: 1, dark: 0.3, name: 'Cloudy' },
  fog: {
    ...FAIR,
    cloud: 0.8,
    dark: 0.1,
    sight: 115,
    wind: [0.5, 0.2],
    name: 'Fog',
  },
  rain: {
    ...FAIR,
    cloud: 1,
    dark: 0.75,
    sight: 2200,
    rain: 0.6,
    wind: [3.4, 1.6],
    name: 'Rain',
  },
  storm: {
    ...FAIR,
    cloud: 1,
    dark: 1,
    sight: 1100,
    rain: 1,
    thunder: true,
    wind: [6.5, 3],
    name: 'Thunderstorm',
  },
} as const satisfies Record<string, Weather & { name: string }>;
export type WeatherName = keyof typeof WEATHERS;

const Current = z.object({
  time: z.number(),
  temperature_2m: z.number(),
  weather_code: z.number(),
  cloud_cover: z.number(),
  visibility: z.number().nullish(),
  precipitation: z.number().nullish(),
  wind_speed_10m: z.number(),
  wind_direction_10m: z.number(),
});

/** WMO code: name, darkness of the clouds, rain. */
const CODES: Record<number, readonly [string, number, number]> = {
  0: ['Clear sky', 0, 0],
  1: ['Mostly clear', 0, 0],
  2: ['Partly cloudy', 0.05, 0],
  3: ['Cloudy', 0.3, 0],
  45: ['Fog', 0.1, 0],
  48: ['Freezing fog', 0.1, 0],
  51: ['Light drizzle', 0.45, 0.12],
  53: ['Drizzle', 0.5, 0.2],
  55: ['Heavy drizzle', 0.55, 0.3],
  61: ['Light rain', 0.6, 0.35],
  63: ['Rain', 0.75, 0.6],
  65: ['Heavy rain', 0.9, 1],
  80: ['Light showers', 0.5, 0.4],
  81: ['Showers', 0.7, 0.7],
  82: ['Heavy showers', 0.95, 1],
  95: ['Thunderstorm', 0.95, 0.75],
  96: ['Thunderstorm with hail', 1, 0.9],
  97: ['Heavy thunderstorm', 1, 1],
  99: ['Thunderstorm with hail', 1, 1],
};
const isFog = (code: number) => code === 45 || code === 48;
/** In thicker fog than this nobody would find the way. */
const LEAST_SIGHT = 95;
/** By definition one sees less than a kilometre in fog. */
const FOG_SIGHT = 320;
/** Older news than this is no longer "now". */
const STALE_MS = 3 * 3600_000;

const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

/** Reads the service's answer; undefined when it is missing, odd or old. */
export function readWeather(
  data: unknown,
  now: number,
): WeatherReport | undefined {
  const parsed = Current.safeParse(data);
  if (!parsed.success) return undefined;
  const c = parsed.data,
    at = c.time * 1000;
  if (now - at > STALE_MS) return undefined;
  // Codes the table does not know (snow) look like their nearest neighbour below.
  const known = Object.keys(CODES).map(Number);
  const code = known.filter((k) => k <= c.weather_code).pop() ?? 0;
  const [name, dark, rain] = CODES[code]!;
  const cloud = clamp(c.cloud_cover / 100);
  const sight = Math.min(
    c.visibility ?? FAIR.sight,
    isFog(code) ? FOG_SIGHT : FAIR.sight,
  );
  const from = (c.wind_direction_10m * Math.PI) / 180,
    speed = clamp(c.wind_speed_10m, 0.4, 15);
  return {
    name,
    temperature: Math.round(c.temperature_2m),
    at,
    cloud: rain > 0 ? Math.max(cloud, 0.8) : cloud,
    dark,
    sight: clamp(sight, LEAST_SIGHT, FAIR.sight),
    rain,
    thunder: code >= 95,
    // The service says where the wind comes from.
    wind: [-Math.sin(from) * speed, Math.cos(from) * speed],
    // It has its own word for mist and fog: nothing is added to the news.
    mist: 0,
  };
}

/** Weather on the way from one state to the next: no jump when news arrives. */
export function towards(a: Weather, b: Weather, share: number): Weather {
  const t = clamp(share),
    mix = (x: number, y: number) =>
      Math.abs(y - x) < 1e-3 ? y : x + (y - x) * t;
  return {
    cloud: mix(a.cloud, b.cloud),
    dark: mix(a.dark, b.dark),
    // Fog comes and goes by its thickness, which is one over the sight.
    sight: (1 / mix(1000 / a.sight, 1000 / b.sight)) * 1000,
    rain: mix(a.rain, b.rain),
    thunder: b.thunder,
    wind: [mix(a.wind[0], b.wind[0]), mix(a.wind[1], b.wind[1])],
    mist: mix(a.mist, b.mist),
  };
}

/** December to February, as days of the year (1 = 1 January). */
const isWinter = (day: number) => day >= 335 || day <= 60;
/** The mist gathers before dawn (minutes after midnight) ... */
const MIST_FROM = 5 * 60,
  MIST_FULL = 6 * 60 + 15;
/** ... and the sun clears it between these heights (degrees). */
const SUN_WARMS = 3,
  SUN_CLEARS = 26;

/**
 * Mist on the ground on a usual winter morning, 0..1. It comes and goes little
 * by little: around Christmas it is thickest from 6:15 to 7:20 and gone by 9:45,
 * at the end of February an hour sooner.
 *
 * @example
 * morningMist(7 * 60, 359); // 1
 */
export function morningMist(minutes: number, day = season.day): number {
  if (!isWinter(day) || minutes < MIST_FROM || minutes > 12 * 60) return 0;
  const { elevationDeg } = sunAt(minutes, day);
  return (
    smoothstep(MIST_FROM, MIST_FULL, minutes) *
    (1 - smoothstep(SUN_WARMS, SUN_CLEARS, elevationDeg))
  );
}

/** A usual day of the season, for when nobody knows or picked anything else. */
export const usualWeather = (minutes: number, day = season.day): Weather => ({
  ...FAIR,
  mist: morningMist(minutes, day),
});

/** What the weather adds to the look of the sky. */
export interface WeatherLook extends SkyLook {
  /** 0 light from the sun .. 1 light from the whole grey sky. */
  soft: number;
  /** Fog that fills the air up to the clouds, per metre. */
  fog: number;
}

/** One sees until this share of the light is scattered away (Koschmieder). */
const EXTINCTION = 3.9;
/** What the thickest mist adds to the haze over the ground, per metre: trees fade from about 100 m. */
const MIST_HAZE = 0.012;
/** How far it hides the sun and the blue of the sky near the ground, 0..1. */
const MIST_VEIL = 0.35;

const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const luma = (c: Rgb) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
/** The colour of cloud: the light of the sky without its blue. */
const greyOf = (light: number): Rgb => [light * 0.97, light, light * 1.04];

/** The same moment of the day under this weather. */
export function underWeather(look: SkyLook, w: Weather): WeatherLook {
  const over = smoothstep(0.5, 1, w.cloud),
    thick = EXTINCTION / w.sight,
    veil = smoothstep(0.0035, 0.02, thick),
    hidden = Math.max(over, veil, MIST_VEIL * w.mist),
    dim = 1 - 0.38 * w.dark * over;
  // Under cloud the sky is nearly the same grey everywhere, a little darker overhead.
  const light = (luma(look.horizon) * 0.55 + luma(look.middle) * 0.45) * dim;
  const horizon = mixRgb(look.horizon, greyOf(light * 1.05), hidden * 0.92);
  const middle = mixRgb(look.middle, greyOf(light * 0.94), hidden * 0.92);
  const zenith = mixRgb(look.zenith, greyOf(light * 0.8), hidden * 0.92);
  return {
    ...look,
    horizon,
    middle,
    zenith,
    light: mixRgb(look.light, greyOf(luma(look.light)), hidden * 0.7),
    strength:
      look.strength *
      (1 - 0.94 * over) *
      (1 - 0.88 * veil) *
      (1 - MIST_VEIL * w.mist),
    // Mist lies low like the everyday haze; fog (below) fills the air up to the clouds.
    haze: Math.max(look.haze, thick) + MIST_HAZE * w.mist * (1 - veil),
    // Eyes get used to a dull day.
    exposure: look.exposure * (1 + 0.22 * hidden),
    stars: look.stars * (1 - hidden),
    glow: look.glow * (1 - 0.85 * hidden),
    soft: hidden,
    fog: veil * thick,
  };
}
