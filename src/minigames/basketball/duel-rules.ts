// One against one on the half court: score, the arc, the bar of a shot and
// how good a defender stands. Pure numbers, no picture.

export type Side = 'you' | 'them';
export const otherSide = (s: Side): Side => (s === 'you' ? 'them' : 'you');

export type Level = 'easy' | 'normal' | 'hard';
export interface LevelPlan {
  name: string;
  /** Your green zone, and the spread of his timing (share of the bar). */
  green: number;
  spread: number;
  /** Seconds until he answers to what you do. */
  react: number;
  /** Speed of his feet. */
  feet: number;
  /** Chance that a crossover or a fake fools him. */
  fooled: number;
  /** Chance that he jumps at a shot, and tries for the ball in a second. */
  jumps: number;
  steals: number;
  /** Chance that he shows a shot first when you stand close. */
  fakes: number;
  /** Your chance to take the ball at the right moment. */
  take: number;
  /** How close he stands (m). */
  gap: number;
}
export const LEVELS: Record<Level, LevelPlan> = {
  easy: {
    name: 'Easy',
    green: 1.45,
    spread: 0.115,
    react: 0.34,
    feet: 0.82,
    fooled: 0.85,
    jumps: 0.25,
    steals: 0.02,
    fakes: 0.08,
    take: 0.8,
    gap: 1.9,
  },
  normal: {
    name: 'Normal',
    green: 1.05,
    spread: 0.08,
    react: 0.22,
    feet: 0.94,
    fooled: 0.62,
    jumps: 0.5,
    steals: 0.1,
    fakes: 0.22,
    take: 0.62,
    gap: 1.5,
  },
  hard: {
    name: 'Hard',
    green: 0.8,
    spread: 0.055,
    react: 0.13,
    feet: 1.04,
    fooled: 0.42,
    jumps: 0.75,
    steals: 0.22,
    fakes: 0.32,
    take: 0.45,
    gap: 1.2,
  },
};

// ------------------------------------------------------------------ the arc

/**
 * The painted arc (art/south.py): its middle lies 1.2 m inside the base line,
 * 6.2 m wide; from there it runs straight to the line.
 */
export const ARC = { inside: 1.2, radius: 6.2 };
/** Is a place outside the arc? `a` along the court, `half` its half length. */
export const outside = (a: number, b: number, half: number) => {
  const from = half - ARC.inside - a;
  return (from > 0 ? Math.hypot(from, b) : Math.abs(b)) > ARC.radius;
};

// ------------------------------------------------------------------ the bar

export type ShotKind = 'jumper' | 'fadeaway' | 'layup' | 'floater';
/** The middle of the green zone, share of the bar. */
export const BEST = 0.7;
export interface Zone {
  green: readonly [number, number];
  fair: readonly [number, number];
}
/** `pressure` 0 free … 1 a hand in the face; `skill` of level or player. */
export function zoneFor(
  kind: ShotKind,
  metres: number,
  pressure: number,
  skill: number,
): Zone {
  const near =
    kind === 'layup' ? 0.19 : Math.max(0.07, 0.165 - 0.0125 * metres);
  const tight = 1 - (kind === 'layup' ? 0.5 : 0.62) * pressure;
  const g = Math.max(0.03, near * tight * skill) / 2,
    f = g * 1.7 + 0.055;
  return { green: [BEST - g, BEST + g], fair: [BEST - f, BEST + f] };
}

export type Timing = 'perfect' | 'good' | 'early' | 'late';
export interface Outcome {
  timing: Timing;
  /** Should go in. */
  good: boolean;
  /** Metres past the middle of the ring (negative: short). */
  long: number;
}
export function judge(
  at: number,
  zone: Zone,
  pressure: number,
  random: () => number,
): Outcome {
  const [g0, g1] = zone.green,
    [f0, f1] = zone.fair;
  if (at >= g0 && at <= g1)
    return { timing: 'perfect', good: true, long: (random() - 0.5) * 0.03 };
  const early = at < g0;
  const timing: Timing = early ? 'early' : 'late';
  const way = early ? -1 : 1;
  if (at >= f0 && at <= f1) {
    // The nearer to the green, the better.
    const near = early ? (at - f0) / (g0 - f0) : (f1 - at) / (f1 - g1);
    const good = random() < 0.28 + 0.5 * near - 0.22 * pressure;
    return {
      timing: near > 0.6 ? 'good' : timing,
      good,
      long: good ? way * 0.035 : way * (0.2 + 0.09 * random()),
    };
  }
  const off = Math.min(1, (early ? f0 - at : at - f1) / 0.3);
  return { timing, good: false, long: way * (0.26 + 0.24 * off) };
}

/**
 * How much a defender disturbs: `metres` between them, `front` 1 when he
 * stands before the shooter … −1 behind him, `hand` up or not.
 */
export function pressureOf(metres: number, front: number, hand: boolean) {
  const close = Math.max(0, Math.min(1, (2.3 - metres) / 1.4));
  const side = 0.35 + 0.65 * Math.max(0, Math.min(1, front + 0.4));
  return close * side * (hand ? 1 : 0.6);
}

/** Speed that brings a shot down steeply enough: seconds in the air. */
export const flightTime = (kind: ShotKind, metres: number) =>
  kind === 'layup'
    ? 0.46 + 0.05 * metres
    : kind === 'floater'
      ? 0.72 + 0.07 * metres
      : 0.64 + 0.085 * metres;

// ---------------------------------------------------------------- the match

export interface DuelMatch {
  to: number;
  you: number;
  them: number;
  /** Baskets in order. */
  marks: Side[];
}
export const newDuel = (to: number): DuelMatch => ({
  to,
  you: 0,
  them: 0,
  marks: [],
});
export function basket(m: DuelMatch, by: Side, points: number) {
  if (winnerOf(m)) return;
  m[by] += points;
  m.marks.push(by);
}
export const winnerOf = (m: DuelMatch): Side | undefined =>
  m.you >= m.to ? 'you' : m.them >= m.to ? 'them' : undefined;
/** The next basket can end it. */
export const lastPoint = (m: DuelMatch, by: Side) =>
  !winnerOf(m) && m[by] >= m.to - 3;
