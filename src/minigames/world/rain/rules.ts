/**
 * Rain dash: carry an assignment through a storm. Pure rules, metres and
 * seconds. The umbrella keeps most of the rain off, but gusts bend it until it
 * turns over; who holds it tight is safe and slow. In a cloudburst the rain
 * comes from the side and only a roof helps. The wetter the bag, the more pages
 * are lost.
 */
export const PAGES = 5;
/** Wetness (0..100) at which the first, second ... page is lost. */
export const LOST_AT = [28, 46, 64, 82, 100] as const;

/** Full rain on somebody without an umbrella soaks everything in this time (s). */
const SOAK_S = 54;
/** Running into the rain one meets more of it. */
const RUNNING = 1.15,
  SPRINT = 4.8;
/** Under a good roof the bag dries this much in a second. */
const DRY = 6;
/** Less water than this only wets the shoes. */
const DEEP = 0.6;
const SPLASH = 3,
  /** Time between two splashes of the same puddle (s). */
  STEP_S = 0.7;

/** What the umbrella keeps off: whole and calm, and what bending and side rain take from it. */
const CLOTH = 0.88,
  BENT = 0.3,
  SIDE = 0.42,
  TURNED = 0.2,
  /** Inside out it pours the rain into the bag: so much faster it soaks. */
  FUNNEL = 1.5;
/** A gust weaker than this only makes the cloth flap. */
const CALM = 0.42;
/** Presses of E that turn the umbrella back. */
export const TURNS = 3;

/**
 * Under a real roof the umbrella turns back by itself after this time without a
 * break (s); its ribs begin to move a little later than one steps in.
 */
export const RECOVER_S = 1.2,
  RIBS_FROM = 0.3;
/** Share of roof over the head at which one is under it, and at which one is out again. */
const IN = 0.85,
  OUT = 0.7;
/** A bent one straightens this fast (1/s): outside, and under a roof. */
const EASES = 0.45,
  EASES_DRY = 1.4;
/** After a roof the wind gets hold of it only slowly for this long (s). */
export const GRACE_S = 1.5;
const GRACE = 0.5;

/** Nobody slips slower than this (m/s), and not again for a while (s). */
const FAST = 4,
  SLIP_AGAIN = 7,
  /** Turning on wet tiles faster than this (rad/s) while running. */
  SHARP = 5.5;
export const FALL_S = 1.7;
/** Wetness from a fall and from a car that drives through a pool beside one. */
const FALL = 6,
  DRENCH = 15;

export interface Dash {
  wet: number;
  /** Highest wetness so far; it decides about the pages. */
  worst: number;
  pages: number;
  /** Pages the rain has taken. */
  lost: number;
  time: number;
  splashes: number;
  sincePuddle: number;
  /** Seconds without cover. */
  open: number;
  /** 0 round .. 1 about to turn over. */
  strain: number;
  over: boolean;
  /** Presses still needed to turn it back. */
  toTurn: number;
  /** How often it turned over. */
  turned: number;
  /** Under a roof or in a building; a tree is none. */
  sheltered: boolean;
  /** Seconds the turned one has been under a roof without a break. */
  drying: number;
  /** Seconds left in which the wind bends it only slowly. */
  grace: number;
  /** Seconds left on the ground. */
  down: number;
  slips: number;
  sinceSlip: number;
  drenched: number;
}
export const newDash = (): Dash => ({
  wet: 0,
  worst: 0,
  pages: PAGES - 1,
  lost: 0,
  time: 0,
  splashes: 0,
  sincePuddle: 9,
  open: 0,
  strain: 0,
  over: false,
  toTurn: 0,
  turned: 0,
  sheltered: false,
  drying: 0,
  grace: 0,
  down: 0,
  slips: 0,
  sinceSlip: 9,
  drenched: 0,
});

export interface Surroundings {
  /** 0 open sky .. 1 dry. */
  cover: number;
  /** The same without the trees: only roofs and buildings bring the umbrella back. */
  roofed: number;
  /** 0..1 */
  rain: number;
  /** m/s over the ground. */
  speed: number;
  /** How fast the way one runs changes its direction (rad/s). */
  turning: number;
  /** Water under the feet 0..1; 0 while in the air. */
  puddle: number;
  /** Smooth wet paving under the feet. */
  smooth: boolean;
  /** 0..1 */
  gust: number;
  /** The umbrella is held with both hands. */
  tight: boolean;
}
export type DashEvent =
  | 'splash'
  | 'page'
  | 'soaked'
  | 'over'
  | 'slip'
  | 'up'
  | 'creak'
  /** The ribs begin to fold back under a roof, and it is whole again. */
  | 'folds'
  | 'back';

/** Share of the rain that the umbrella keeps off now. */
export const shelter = (
  d: Pick<Dash, 'over' | 'strain' | 'down'>,
  gust: number,
  tight: boolean,
): number => {
  if (d.over || d.down > 0) return TURNED;
  // Held low and tight it stands better against rain from the side.
  const side = Math.max(0, gust - 0.35) * SIDE * (tight ? 0.55 : 1);
  return CLOTH - BENT * d.strain - side;
};

function count(d: Dash, events: DashEvent[]) {
  d.wet = Math.max(0, Math.min(100, d.wet));
  d.worst = Math.max(d.worst, d.wet);
  const lost = LOST_AT.filter((at) => d.worst >= at).length;
  if (lost > d.lost) {
    d.pages = Math.max(0, d.pages - (lost - d.lost));
    d.lost = lost;
    events.push(d.pages ? 'page' : 'soaked');
  }
}

function whole(d: Dash, strain: number) {
  d.over = false;
  d.toTurn = d.drying = 0;
  d.strain = strain;
}
/** How far the roof has brought it back: 0 not yet .. 1 whole. */
export const folding = (d: Pick<Dash, 'over' | 'drying'>): number =>
  d.over
    ? Math.max(0, Math.min(1, (d.drying - RIBS_FROM) / (RECOVER_S - RIBS_FROM)))
    : 0;

/** One frame. Returns what happened, for sounds and words. */
export function stepDash(
  d: Dash,
  dt: number,
  s: Surroundings,
): readonly DashEvent[] {
  d.time += dt;
  d.sincePuddle += dt;
  d.sinceSlip += dt;
  const events: DashEvent[] = [];

  // Two limits: at the edge of a roof one is not in and out all the time.
  const under = s.roofed >= (d.sheltered ? OUT : IN);
  if (d.sheltered && !under) d.grace = GRACE_S;
  else d.grace = Math.max(0, d.grace - dt);
  d.sheltered = under;

  // The umbrella. Under a roof hardly any wind reaches it.
  const wind = s.gust * (1 - 0.8 * s.cover);
  if (!d.over) {
    const before = d.strain;
    if (d.down > 0 || s.tight) d.strain -= 1.1 * dt;
    else if (wind > CALM)
      d.strain += (wind - CALM + 0.12) * 1.05 * (d.grace > 0 ? GRACE : 1) * dt;
    else d.strain -= (under ? EASES_DRY : EASES) * dt;
    d.strain = Math.max(0, Math.min(1, d.strain));
    if (before < 0.55 && d.strain >= 0.55) events.push('creak');
    if (d.strain >= 1) {
      d.over = true;
      d.toTurn = TURNS;
      d.drying = 0;
      d.turned += 1;
      events.push('over');
    }
  } else if (!under || d.down > 0) d.drying = 0;
  else {
    const before = d.drying;
    d.drying += dt;
    if (before < RIBS_FROM && d.drying >= RIBS_FROM) events.push('folds');
    if (d.drying > RECOVER_S - 1e-6) {
      whole(d, 0);
      events.push('back');
    }
  }

  const falling = (1 - s.cover) * Math.min(1, s.rain);
  if (s.cover < 0.5) d.open += dt;
  const run = 1 + (RUNNING - 1) * Math.min(1, s.speed / SPRINT);
  const soak = run * (1 - shelter(d, wind, s.tight)) * (d.over ? FUNNEL : 1);
  d.wet += (falling * soak * 100 * dt) / SOAK_S;
  d.wet -= Math.max(0, s.cover - 0.55) * (DRY / 0.45) * dt;

  if (d.down > 0) {
    d.down -= dt;
    if (d.down <= 0) {
      d.down = 0;
      events.push('up');
    }
  } else {
    if (s.puddle > DEEP && s.speed > 0.8 && d.sincePuddle > STEP_S) {
      d.sincePuddle = 0;
      d.splashes += 1;
      d.wet += SPLASH * Math.min(1, 0.35 + s.speed / 9);
      events.push('splash');
    }
    if (
      s.speed > FAST &&
      s.smooth &&
      d.sinceSlip > SLIP_AGAIN &&
      s.cover < 0.9 &&
      (s.puddle > 0.85 || s.turning > SHARP)
    ) {
      d.sinceSlip = 0;
      d.slips += 1;
      d.down = FALL_S;
      d.wet += FALL;
      events.push('slip');
    }
  }
  count(d, events);
  return events;
}

/** E was pressed: the ribs go back one after the other. True when it is whole again. */
export function turnBack(d: Dash): boolean {
  if (!d.over || d.down > 0) return false;
  d.toTurn -= 1;
  if (d.toTurn > 0) return false;
  whole(d, 0.25);
  return true;
}

/** A sheet of water from a car: `reach` 0..1 of it arrives; an umbrella held tight takes most. */
export function drench(
  d: Dash,
  reach: number,
  tight: boolean,
): readonly DashEvent[] {
  if (reach <= 0) return [];
  const events: DashEvent[] = [];
  d.drenched += 1;
  d.wet += DRENCH * reach * (tight && !d.over ? 0.25 : 1);
  count(d, events);
  return events;
}

/** The friend on the way gives a dry page. */
export function gain(d: Dash): void {
  d.pages = Math.min(PAGES, d.pages + 1);
}

/** Fair time for a way of this many metres: running, with stops under roofs. */
export const targetTime = (metres: number): number =>
  Math.round((metres / 3.4) * 1.15 + 10);
/** The office shuts after this time. */
export const closing = (target: number): number => Math.round(target * 2 + 15);

type Run = Pick<Dash, 'pages' | 'time' | 'slips'>;
/** What two and three stars ask for: dry pages, falls, and time against the target. */
const STARS = {
  2: { name: 'Two stars', pages: 3, falls: 4, time: 1.5 },
  3: { name: 'Three stars', pages: 4, falls: 1, time: 1 },
} as const;
const earned = (d: Run, target: number, n: 2 | 3) => {
  const { pages, falls, time } = STARS[n];
  return d.pages >= pages && d.slips <= falls && d.time <= target * time;
};
export function rate(d: Run, target: number): 0 | 1 | 2 | 3 {
  if (!d.pages) return 0;
  return earned(d, target, 3) ? 3 : earned(d, target, 2) ? 2 : 1;
}
/** Why the next star is missing, in one plain line; nothing with three stars. */
export function missing(
  d: Run,
  target: number,
  clock: (seconds: number) => string,
): string | undefined {
  const n = rate(d, target);
  if (n === 3) return undefined;
  const { name, pages, falls, time } = STARS[n === 2 ? 3 : 2];
  if (d.pages < pages) return `${name}: bring at least ${pages} dry pages.`;
  if (d.slips > falls)
    return `${name}: fall at most ${falls === 1 ? 'once' : `${falls} times`}. You fell ${d.slips} times.`;
  return `${name}: be there within ${clock(target * time)}.`;
}
/** One number to compare rounds: pages first, then time. */
export const points = (d: Pick<Dash, 'pages' | 'time'>, target: number) =>
  d.pages
    ? d.pages * 100 +
      Math.round(100 * Math.max(0, Math.min(1, 2 - d.time / target)))
    : 0;

// ---- the storm ----

/** Seconds of warning before a gust and before a cloudburst. */
export const GUST_WARNING = 1.3,
  BURST_WARNING = 4;
export type StormEvent = 'gust-soon' | 'gust' | 'burst-soon' | 'burst' | 'lull';
export interface Storm {
  /** 0..1, what falls now. */
  rain: number;
  /** Seconds of the cloudburst still to come. */
  burst: number;
  /** Seconds until the next one. */
  nextBurst: number;
  nextGust: number;
  /** A gust that blows now: seconds left, whole length, strength. */
  gustLeft: number;
  gustLong: number;
  gustHard: number;
  warned: boolean;
  warnedBurst: boolean;
  gusts: number;
}
const LIGHT = 0.55;
export const newStorm = (): Storm => ({
  rain: LIGHT,
  burst: 0,
  nextBurst: 19,
  nextGust: 6,
  gustLeft: 0,
  gustLong: 1,
  gustHard: 0,
  warned: false,
  warnedBurst: false,
  gusts: 0,
});

/** Strength of the game's gust now: it comes fast and goes slowly. */
export const gustOf = (s: Storm): number => {
  if (s.gustLeft <= 0) return 0;
  const k = s.gustLeft / s.gustLong;
  return s.gustHard * Math.min(1, (1 - k) * 6, k * 4);
};

/** The storm goes on: gusts with a warning, cloudbursts between lulls. */
export function stepStorm(
  s: Storm,
  dt: number,
  random: () => number,
): readonly StormEvent[] {
  const events: StormEvent[] = [];
  if (s.gustLeft > 0) s.gustLeft -= dt;
  s.nextGust -= dt;
  if (!s.warned && s.nextGust <= GUST_WARNING) {
    s.warned = true;
    events.push('gust-soon');
  }
  if (s.nextGust <= 0) {
    s.gusts += 1;
    s.gustHard = Math.min(1, 0.8 + 0.05 * s.gusts + 0.1 * random());
    s.gustLeft = s.gustLong = 2.8 + 0.8 * random();
    s.nextGust = s.gustLong + 5 + 4 * random();
    s.warned = false;
    events.push('gust');
  }
  if (s.burst > 0) {
    s.burst -= dt;
    if (s.burst <= 0) {
      s.burst = 0;
      s.nextBurst = 17 + 5 * random();
      s.warnedBurst = false;
      events.push('lull');
    }
  } else {
    s.nextBurst -= dt;
    if (!s.warnedBurst && s.nextBurst <= BURST_WARNING) {
      s.warnedBurst = true;
      events.push('burst-soon');
    }
    if (s.nextBurst <= 0) {
      s.burst = 7 + 2 * random();
      events.push('burst');
    }
  }
  const goal = s.burst > 0 ? 1 : LIGHT;
  s.rain += (goal - s.rain) * Math.min(1, dt * 1.6);
  return events;
}
