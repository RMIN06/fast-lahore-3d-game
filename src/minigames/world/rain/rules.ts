/**
 * Rain dash: carry an assignment across the campus and keep it dry. One gets
 * wet under the open sky, dries slowly under cover, and a step in a puddle
 * splashes. The wetter the bag, the more pages are lost. Pure rules.
 */
export const PAGES = 5;
/** Wetness (0..100) at which the first, second ... page is lost. */
export const LOST_AT = [28, 46, 64, 82, 100] as const;

/** Full rain on somebody who stands still takes this long to soak everything (s). */
const SOAK_S = 30;
/** Running into the rain one meets more of it. */
const RUNNING = 1.12,
  SPRINT = 4.8;
/** Under a good roof the bag dries this much in a second. */
const DRY = 5.5;
/** Less water than this only wets the shoes. */
const DEEP = 0.6;
const SPLASH = 4,
  /** Time between two splashes of the same puddle (s). */
  STEP_S = 0.8;

export interface Dash {
  wet: number;
  /** Highest wetness so far; it decides about the pages. */
  worst: number;
  pages: number;
  time: number;
  splashes: number;
  sincePuddle: number;
  /** Seconds without cover. */
  open: number;
}
export const newDash = (): Dash => ({
  wet: 0,
  worst: 0,
  pages: PAGES,
  time: 0,
  splashes: 0,
  sincePuddle: 9,
  open: 0,
});

export interface Surroundings {
  /** 0 open sky .. 1 dry. */
  cover: number;
  /** 0..1 */
  rain: number;
  /** m/s over the ground. */
  speed: number;
  /** Depth of the water under the feet 0..1; 0 while in the air. */
  puddle: number;
}
export type DashEvent = 'splash' | 'page' | 'soaked';

/** One frame. Returns what happened, for sounds and words. */
export function stepDash(
  d: Dash,
  dt: number,
  s: Surroundings,
): readonly DashEvent[] {
  d.time += dt;
  d.sincePuddle += dt;
  const events: DashEvent[] = [];
  const falling = (1 - s.cover) * Math.min(1, s.rain / 0.75);
  if (s.cover < 0.5) d.open += dt;
  const run = 1 + (RUNNING - 1) * Math.min(1, s.speed / SPRINT);
  d.wet += (falling * run * 100 * dt) / SOAK_S;
  d.wet -= Math.max(0, s.cover - 0.55) * (DRY / 0.45) * dt;
  if (s.puddle > DEEP && s.speed > 0.8 && d.sincePuddle > STEP_S) {
    d.sincePuddle = 0;
    d.splashes += 1;
    d.wet += SPLASH * Math.min(1, 0.45 + s.speed / 9);
    events.push('splash');
  }
  d.wet = Math.max(0, Math.min(100, d.wet));
  d.worst = Math.max(d.worst, d.wet);
  const left = PAGES - LOST_AT.filter((at) => d.worst >= at).length;
  if (left < d.pages) {
    d.pages = left;
    events.push(left ? 'page' : 'soaked');
  }
  return events;
}

/** Fair time for a way of this many metres: sprinting, with stops under roofs. */
export const targetTime = (metres: number): number =>
  Math.round((metres / SPRINT) * 1.4 + 3);

export function rate(
  d: Pick<Dash, 'pages' | 'time'>,
  target: number,
): 0 | 1 | 2 | 3 {
  if (!d.pages) return 0;
  if (d.pages >= 4 && d.time <= target) return 3;
  if (d.pages >= 3 && d.time <= target * 1.5) return 2;
  return 1;
}
/** One number to compare rounds: pages first, then time. */
export const points = (d: Pick<Dash, 'pages' | 'time'>, target: number) =>
  d.pages
    ? d.pages * 100 +
      Math.round(100 * Math.max(0, Math.min(1, 2 - d.time / target)))
    : 0;
