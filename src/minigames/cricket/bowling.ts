import { BALLS, Flight, solveLaunch, STEP } from '../sports/flight';
import type { Vec3 } from '../types';
import type { Length } from './batting';
import type { BallKind } from './people';

// The ball from the hand to the bat. Everything is in the pitch's own frame:
// x along the pitch (+ towards the striker), z across it (+ is the leg side of
// a right-hander), y up from the ground. The game turns that into the world.

export interface Kind {
  id: BallKind;
  name: string;
  /** Seconds from the hand to the bat. */
  time: number;
  /** Push to the side in the air (m/s²): − is away from the bat. */
  swing: number;
  /** Turn when it lands (rad): − is away from the bat. */
  turn: number;
  /** How high it jumps. */
  bounce: number;
  /** Its own length: 1 is at the feet, −1 short; left out: anywhere. */
  up?: number;
  /** The keeper stands this far behind the stumps for it (m). */
  back: number;
  /** How much harder it is to read for a batter. */
  hard?: number;
  hint: string;
  /** Colour of the trail. The googly looks like leg spin, the slower ball like a fast one. */
  tint: number;
}
const PACE = 0xffe9e0,
  BENDS = 0x7fd4ff,
  TURNS_IN = 0xffcf3a,
  TURNS_AWAY = 0xff9f2e,
  DANGER = 0xff6a5a;
/** Where the keeper stands: back for the quick ones, up for spin. */
const BACK = 5,
  UP = 1.6;
export const KINDS: readonly Kind[] = [
  {
    id: 'fast',
    back: BACK,
    name: 'Fast',
    time: 0.74,
    swing: 0,
    turn: 0,
    bounce: 1.12,
    hint: 'straight and quick',
    tint: PACE,
  },
  {
    id: 'swing',
    back: BACK,
    name: 'Swing',
    time: 0.84,
    swing: -1.7,
    turn: 0,
    bounce: 1,
    hint: 'bends away in the air',
    tint: BENDS,
  },
  {
    id: 'offspin',
    back: UP,
    name: 'Off spin',
    time: 1.06,
    swing: 0,
    turn: 0.07,
    bounce: 0.92,
    hint: 'turns in to the bat',
    tint: TURNS_IN,
  },
  {
    id: 'legspin',
    back: UP,
    name: 'Leg spin',
    time: 1.1,
    swing: 0,
    turn: -0.085,
    bounce: 0.98,
    hint: 'turns away from the bat',
    tint: TURNS_AWAY,
  },
  {
    id: 'yorker',
    back: BACK,
    name: 'Yorker',
    time: 0.72,
    swing: 0,
    turn: 0,
    bounce: 1,
    up: 0.78,
    hint: 'fast, right at the feet',
    tint: DANGER,
  },
  {
    id: 'bouncer',
    back: BACK,
    name: 'Bouncer',
    time: 0.76,
    swing: 0,
    turn: 0,
    bounce: 1.5,
    up: -0.76,
    hard: 1.1,
    hint: 'short, up at the chest',
    tint: DANGER,
  },
  {
    id: 'slower',
    back: BACK,
    name: 'Slower ball',
    time: 1,
    swing: 0,
    turn: 0.02,
    bounce: 0.95,
    hard: 1.25,
    hint: 'looks fast and comes late',
    tint: PACE,
  },
  {
    id: 'googly',
    back: UP,
    name: 'Googly',
    time: 1.1,
    swing: 0,
    turn: 0.08,
    bounce: 1,
    hard: 1.3,
    hint: 'looks like leg spin, turns the other way',
    tint: TURNS_AWAY,
  },
];
export const kindOf = (id: BallKind) => KINDS.find((k) => k.id === id)!;

/** Lengths of the pitch that matter (m from the middle). */
export interface Pitch {
  /** To the stumps, and to the popping crease. */
  half: number;
  crease: number;
}
/** Where the bat meets the ball: a little before the crease. */
export const batPlane = (p: Pitch) => p.crease - 0.35;
/** The hand lets go here. */
export const release = (p: Pitch): Vec3 => [0.1 - p.crease, 2.16, -0.55];

export interface Delivery {
  kind: BallKind;
  /** Where it should land. */
  x: number;
  z: number;
  /** Seconds from the hand to the bat. */
  time: number;
  swing: number;
  turn: number;
  noball: boolean;
}

/** Shares of the way from hand to bat. */
export const FULL = 0.2,
  SHORT = 0.4;
export function lengthOf(p: Pitch, x: number): Length {
  const bat = batPlane(p),
    way = bat - release(p)[0];
  const before = (bat - x) / way;
  return before < 0.012
    ? 'toss'
    : before < FULL
      ? 'full'
      : before < SHORT
        ? 'good'
        : 'short';
}
/** Height at the bat (m): full ones stay low, short ones climb. */
export function heightAt(p: Pitch, x: number, bounce: number) {
  const before = (batPlane(p) - x) / (batPlane(p) - release(p)[0]);
  return Math.min(1.5, Math.max(0.2, (0.24 + before * 1.55) * bounce));
}

export function delivery(
  p: Pitch,
  kind: BallKind,
  x: number,
  z: number,
  { time = 1, noball = false }: { time?: number; noball?: boolean } = {},
): Delivery {
  const k = kindOf(kind);
  return {
    kind,
    // Nothing lands behind the bat: from there on it is a full toss.
    x: Math.min(x, batPlane(p) + 0.4),
    z,
    time: k.time * time,
    swing: k.swing,
    turn: k.turn,
    noball,
  };
}

/** Speed kept along the pitch when the ball lands. */
const KEEP = 0.86;

/** One delivery flying. `step` until the bat or the stumps end it. */
export class Bowled {
  bounced = false;
  private readonly tall: number;

  constructor(
    readonly ball: Flight,
    readonly pitch: Pitch,
    readonly d: Delivery,
  ) {
    this.tall = heightAt(pitch, d.x, kindOf(d.kind).bounce);
  }

  start() {
    const { ball, pitch, d } = this;
    const [x, y, z] = release(pitch);
    ball.spec = BALLS.cricket;
    ball.floor = 0;
    ball.place(x, y, z);
    this.bounced = false;
    const bat = batPlane(pitch);
    const r = ball.spec.radius;
    const toss = d.x > bat - 0.12;
    const land = toss ? bat : d.x;
    // Time to the ground, so that the whole way takes `d.time`.
    const first =
      d.time * ((land - x) / (land - x + Math.max(0, bat - land) / KEEP));
    // The side it swings is taken off the aim: it lands where it was meant to.
    const goal: Vec3 = [
      land,
      toss ? 0.62 : r,
      d.z - 0.5 * d.swing * first * first,
    ];
    // Seam bowlers put backspin on it, spinners the other way round.
    spin[0] = d.turn * 300;
    spin[2] = d.turn ? 45 : -60;
    solveLaunch(ball, goal, first, speed, spin);
    ball.launch(speed[0], speed[1], speed[2], spin[0], 0, spin[2]);
    return this;
  }

  step() {
    const { ball, d, pitch } = this;
    const vx = ball.vx,
      vz = ball.vz;
    if (!this.bounced) ball.vz += d.swing * STEP;
    const down = ball.vy < 0;
    ball.step(STEP);
    if (this.bounced || !down || ball.vy < 0) return;
    // Landed. The pitch is hard and true: length and kind say how it goes on.
    this.bounced = true;
    ball.rolling = false;
    ball.vx = vx * KEEP;
    ball.vz = vz * KEEP + ball.vx * Math.tan(d.turn);
    const left = Math.max(0.05, (batPlane(pitch) - ball.x) / ball.vx);
    ball.vy = Math.min(
      5.4,
      Math.max(0.6, (this.tall - ball.y + 4.905 * left * left) / left),
    );
  }
}
const speed: Vec3 = [0, 0, 0],
  spin: Vec3 = [0, 0, 0];

export interface Forecast {
  /** Seconds from the hand until the ball is at the bat: the moment to click. */
  bat: number;
  /** Until it is at the stumps. */
  stumps: number;
  /** Where it passes the bat and the stumps: height and side. */
  height: number;
  line: number;
  atStumps: { height: number; line: number };
  /** Where it really lands. */
  land: { x: number; z: number; t: number } | undefined;
  /** Would it hit the wicket? */
  hits: boolean;
  length: Length;
}

const probe = new Flight(BALLS.cricket);
/** Half width of the wicket and its height, with the ball's own size. */
export const WICKET = { half: 0.155, high: 0.76 };

/** Plays the ball ahead: the same steps as the real one, so never wrong. */
export function forecast(pitch: Pitch, d: Delivery): Forecast {
  const b = new Bowled(probe, pitch, d).start();
  const bat = batPlane(pitch);
  const out: Forecast = {
    bat: 0,
    stumps: 0,
    height: 0,
    line: 0,
    atStumps: { height: 0, line: 0 },
    land: undefined,
    hits: false,
    length: 'toss',
  };
  for (let n = 0; n < 900; n += 1) {
    const x = probe.x,
      y = probe.y,
      z = probe.z;
    b.step();
    const at = (goal: number) => (goal - x) / (probe.x - x);
    if (b.bounced && !out.land)
      out.land = { x: probe.x, z: probe.z, t: (n + 1) * STEP };
    if (!out.bat && probe.x >= bat) {
      const k = at(bat);
      out.bat = (n + k) * STEP;
      out.height = y + (probe.y - y) * k;
      out.line = z + (probe.z - z) * k;
      out.length = out.land ? lengthOf(pitch, out.land.x) : 'toss';
    }
    if (probe.x >= pitch.half) {
      const k = at(pitch.half);
      out.stumps = (n + k) * STEP;
      out.atStumps.height = y + (probe.y - y) * k;
      out.atStumps.line = z + (probe.z - z) * k;
      break;
    }
  }
  out.hits =
    Math.abs(out.atStumps.line) < WICKET.half &&
    out.atStumps.height < WICKET.high;
  return out;
}

// ----------------------------------------------------- letting go of the ball

/** Seconds from the start of the run-up to the right moment to let go. */
export const RUNUP = 1.9;
/** Half of the green part of the bar, and until the foot is over the line (s). */
export const GREEN = 0.055,
  LINE = 0.15;

export interface Let {
  grade: 'perfect' | 'good' | 'early' | 'late' | 'noball';
  /** Metres it lands nearer to the bat than meant. */
  fuller: number;
  /** Metres it lands beside the mark. */
  wide: number;
  /** Share of the normal time (more is slower). */
  time: number;
  noball: boolean;
}

/**
 * What letting go `error` seconds after the right moment does. In the green
 * the ball lands on the mark; early it flies too long, late it drops short and
 * slow, and much too late the foot is over the line.
 */
export function letGo(error: number): Let {
  const e = Math.abs(error);
  if (e <= GREEN) {
    const k = error / GREEN;
    return {
      grade: e <= GREEN / 2 ? 'perfect' : 'good',
      fuller: -0.14 * k,
      wide: 0.07 * k,
      time: 1,
      noball: false,
    };
  }
  if (error > LINE)
    return { grade: 'noball', fuller: 0, wide: 0, time: 1.04, noball: true };
  if (error > 0) {
    const k = (error - GREEN) / (LINE - GREEN);
    return {
      grade: 'late',
      fuller: -0.4 - 3 * k,
      wide: 0.07 + 0.2 * k,
      time: 1.04 + 0.2 * k,
      noball: false,
    };
  }
  const k = Math.min(1, (e - GREEN) / 0.22);
  return {
    grade: 'early',
    fuller: 0.5 + 6 * k,
    wide: -0.07 - 0.3 * k,
    time: 1 + 0.1 * k,
    noball: false,
  };
}
