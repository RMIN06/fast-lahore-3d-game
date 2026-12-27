// What the bat does with the ball: aim, moment and the kind of ball decide,
// nothing else. The same click always gives the same shot.
//
// Directions are seen by the batter: 0 is straight back over the bowler, +90°
// the off side (right), −90° the leg side (left), 180° behind.

export type How = 'ground' | 'loft' | 'block';
export type Length = 'full' | 'good' | 'short' | 'toss';
export type ShotName =
  | 'straight drive'
  | 'cover drive'
  | 'on drive'
  | 'cut'
  | 'late cut'
  | 'pull'
  | 'sweep'
  | 'glance'
  | 'block'
  | 'big hit'
  | 'back-foot punch'
  | 'flick'
  | 'slog sweep'
  | 'hook'
  | 'upper cut'
  | 'lofted drive';
/** What the player may ask for besides the direction. */
export interface Manner {
  /** Without it the length of the ball decides. */
  foot?: 'front' | 'back' | undefined;
  /** The special stroke for this ball. */
  special?: boolean | undefined;
}
export type Fit = 'right' | 'fair' | 'wrong';
export type Grade = 'perfect' | 'good' | 'edge' | 'miss';

export const DEG = Math.PI / 180;
/** Angle into −π…π. */
export const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));

/** Seconds around the moment the ball is at the bat. */
export const PERFECT = 0.045,
  GOOD = 0.09,
  EDGE = 0.145;
/** A good, not perfect, one goes this far off the aim at most. */
const OFF = 15 * DEG;
/** A bat that is late or early by a second would be this far away (m). */
const BESIDES = 4;
/** Clicks earlier than this are not meant for this ball. */
export const TOO_SOON = 0.36;

const POWER = { ground: 30.5, loft: 30, block: 3.4 } as const;
const FITS: Record<Fit, { window: number; speed: number }> = {
  right: { window: 1.2, speed: 1 },
  fair: { window: 1, speed: 0.93 },
  wrong: { window: 0.72, speed: 0.8 },
};

/** Heights at the bat (m): from the first it is punched, from the second hooked. */
const RISES = 0.72,
  CHEST = 1.2;
const isLong = (l: Length) => l === 'full' || l === 'toss';
/** Too high for a straight front-foot drive. */
const rises = ({ length, height = 0 }: Meets) =>
  length === 'short' || (length === 'good' && height > RISES);
const over = ({ length, height = 0 }: Meets) =>
  length === 'short' && height > CHEST;

/** The shot that belongs to a direction and a ball. */
export function shotFor(aim: number, how: How, ball: Meets): ShotName {
  if (how === 'block') return 'block';
  const { length, line } = ball;
  const d = wrap(aim) / DEG;
  if (Math.abs(d) <= 60 && how === 'loft') return 'big hit';
  if (Math.abs(d) <= 18)
    return rises(ball) ? 'back-foot punch' : 'straight drive';
  if (d > 0) return d <= 58 ? 'cover drive' : d <= 118 ? 'cut' : 'late cut';
  if (d >= -50) return length !== 'short' && line > 0.12 ? 'flick' : 'on drive';
  if (d >= -128)
    return length === 'full' ? 'sweep' : over(ball) ? 'hook' : 'pull';
  return 'glance';
}

/**
 * The special stroke for a ball, if there is one: over the short wall on the
 * off side, a big sweep, or down the pitch to a slow one.
 */
export function specialFor(aim: number, ball: Meets): ShotName | undefined {
  const { length, line, slow } = ball;
  const d = wrap(aim) / DEG;
  if (length === 'short') return line < -0.2 && d > 0 ? 'upper cut' : undefined;
  if (!slow || Math.abs(d) > 60) return undefined;
  return isLong(length) && d < -10 ? 'slog sweep' : 'lofted drive';
}

const BACK_FOOT: readonly ShotName[] = [
  'back-foot punch',
  'cut',
  'late cut',
  'pull',
  'hook',
  'upper cut',
];
/** The foot a stroke is played from, if the player does not choose. */
export const footOf = (shot: ShotName, length: Length): 'front' | 'back' =>
  BACK_FOOT.includes(shot) || length === 'short' ? 'back' : 'front';
/** On the wrong foot this much of the good part is left; the green stays. */
const WRONG_FOOT = 0.55;

/**
 * Does the shot suit the ball? Full: drive or sweep. Short: cut or pull. A
 * ball wide of the off stump does not go to leg, one on the pads not to off.
 * `line` is where it passes the bat (m, + is the leg side).
 */
export function fitOf(shot: ShotName, length: Length, line: number): Fit {
  const drive =
    shot === 'straight drive' ||
    shot === 'cover drive' ||
    shot === 'on drive' ||
    shot === 'flick' ||
    shot === 'lofted drive' ||
    shot === 'big hit';
  let v: number;
  if (shot === 'block') v = 1;
  else if (shot === 'back-foot punch') v = 0;
  else if (drive)
    v = length === 'full' || length === 'toss' ? 1 : length === 'good' ? 0 : -1;
  else if (shot === 'sweep' || shot === 'slog sweep') v = 1;
  else if (
    shot === 'cut' ||
    shot === 'upper cut' ||
    shot === 'pull' ||
    shot === 'hook'
  )
    v = length === 'short' ? 1 : length === 'full' ? -1 : 0;
  // Fine ones only use the pace of the ball.
  else v = length === 'full' ? 0 : 0.5;
  const off =
    shot === 'cut' ||
    shot === 'upper cut' ||
    shot === 'late cut' ||
    shot === 'cover drive';
  const leg =
    shot === 'pull' ||
    shot === 'hook' ||
    shot === 'flick' ||
    shot === 'sweep' ||
    shot === 'slog sweep' ||
    shot === 'glance' ||
    shot === 'on drive';
  if (off && line > 0.12) v -= 1;
  if (leg && line < -0.32) v -= 1;
  if (off && line < -0.25) v += 0.5;
  if (leg && line > 0.05) v += 0.5;
  return v >= 1 ? 'right' : v >= 0 ? 'fair' : 'wrong';
}

export interface Stroke {
  grade: Grade;
  shot: ShotName;
  fit: Fit;
  /** Seconds after the right moment; negative is early. */
  error: number;
  /** Speed off the bat (m/s), direction and angle upwards (rad). */
  speed: number;
  angle: number;
  up: number;
  /** How good the moment was, where the direction spoilt the shot. */
  timed?: 'perfect' | 'good' | undefined;
  /** This one reaches the boundary, whoever stands there. */
  sure?: 4 | 6 | undefined;
  /** 0..1: how near the very middle of the perfect moment it was. */
  clean?: number | undefined;
  /** Off the very edge of the bat, fast and fine: one for the keeper. */
  thin?: boolean | undefined;
  /** How well an edge is heard: 0 a whisper, 1 a crack. */
  loud?: number | undefined;
  /** The foot it is played from. */
  foot?: 'front' | 'back' | undefined;
  /** Missed: the bat went by this far from the ball (m). */
  gap?: number | undefined;
}

export interface Meets {
  length: Length;
  line: number;
  /** Height at the bat (m). */
  height?: number;
  slow?: boolean;
}

/** What a click `error` seconds after the right moment does. */
export function stroke(
  error: number,
  aim: number,
  how: How,
  ball: Meets,
  power = 1,
  { foot, special }: Manner = {},
): Stroke {
  const e = Math.abs(error);
  // The computer's special is only another way of the same big hit.
  const shot =
    (special && how === 'loft' && specialFor(aim, ball)) ||
    shotFor(aim, how, ball);
  const fit = fitOf(shot, ball.length, ball.line);
  const { window, speed: share } = FITS[fit];
  const wide = window * (how === 'block' ? 1.45 : 1);
  const perfect = PERFECT * wide,
    good = GOOD * wide,
    edge = EDGE * wide;
  const early = error < 0;
  const base = { shot, fit, error, foot: foot ?? footOf(shot, ball.length) };
  if (e > edge)
    return {
      ...base,
      grade: 'miss',
      speed: 0,
      angle: wrap(aim),
      up: 0,
      gap: (e - edge) * BESIDES,
    };
  // The bat comes round from the off side to leg: too early is further to leg,
  // too late further to off.
  const side = early ? -1 : 1;
  if (how === 'block') {
    const v = e <= good ? POWER.block : 7;
    return {
      ...base,
      grade: e <= perfect ? 'perfect' : e <= good ? 'good' : 'edge',
      speed: v,
      angle: wrap(aim * 0.4 + (e <= perfect ? 0 : side * e * 4)),
      up: -0.25,
    };
  }
  const full = POWER[how] * share * power;
  const lift = how === 'loft' ? 36 * DEG : 0.015;
  if (e <= perfect)
    return {
      ...base,
      grade: 'perfect',
      speed: full,
      angle: wrap(aim),
      up: lift,
    };
  if (e <= good) {
    const k = (e - perfect) / (good - perfect);
    return {
      ...base,
      grade: 'good',
      speed: full * (0.86 - 0.24 * k),
      angle: wrap(aim + side * OFF * k),
      // Early gets under it, late squeezes it down.
      up:
        lift +
        (how === 'loft'
          ? (early ? 14 : -7) * DEG * k
          : early
            ? 0.1 * k
            : -0.02),
    };
  }
  const k = (e - good) / (edge - good);
  if (early)
    // Leading edge: high up, not far, over the leg side of the aim.
    return {
      ...base,
      grade: 'edge',
      speed: full * (how === 'loft' ? 0.62 : 0.42) * (1 - 0.35 * k),
      angle: wrap(aim - OFF - 0.5 * k),
      up: (how === 'loft' ? 58 : 40) * DEG,
    };
  // Outside edge: thin and behind, the later the finer and the softer.
  return {
    ...base,
    grade: 'edge',
    thin: true,
    loud: 0.6 - 0.5 * k,
    speed: 15 + 3 * k,
    angle: wrap((161 + 15 * k) * DEG),
    up: 0.16 - 0.04 * k,
  };
}

// ------------------------------------------------------------- your own shots
//
// The player sees the bar run and turns the arrow. The rule is simple: the
// right side and the perfect moment are always a boundary, the wrong side is
// left to luck, whatever the moment was.

/** What helps the player: a wider moment, and the luck of this ball. */
export interface Aid {
  /** How late a ball can still be hit: it reaches the stumps then (s). */
  last?: number;
  /** Times the windows of the computer's batters. */
  window: number;
  /** 0..1, drawn once for each ball. */
  luck: number;
}
/**
 * The best moment is this long before the ball is at the bat (s): the bat
 * starts with the click, and the whole way down is seen before they meet.
 */
export const LEAD = 0.13;
/** This far beside the right side a shot is still a fair one (degrees). */
const BESIDE = 24;

export type Way = 'off' | 'straight' | 'leg';
/** Where a ball wants to go: wide of the stumps, at them, or short and at the body. */
export const wayFor = ({ length, line }: Meets): Way =>
  line < -0.2 ? 'off' : line > 0.12 || length === 'short' ? 'leg' : 'straight';
/** The right side for it, in degrees; all of it has the long boundary. */
export const SIDES: Record<Way, readonly [from: number, to: number]> = {
  off: [6, 40],
  straight: [-20, 20],
  leg: [-52, -10],
};
export function sideFit(aim: number, ball: Meets): Fit {
  const d = wrap(aim) / DEG;
  const [from, to] = SIDES[wayFor(ball)];
  const beside = Math.max(from - d, d - to);
  return beside <= 0 ? 'right' : beside <= BESIDE ? 'fair' : 'wrong';
}
/**
 * The stroke for a ball on its right side, and how a good eye says it. One
 * place for both: the words before the ball and the name after it agree.
 */
export function planFor(ball: Meets): { shot: ShotName; words: string } {
  const way = wayFor(ball);
  const long = isLong(ball.length);
  if (ball.length === 'short')
    return way === 'off'
      ? { shot: 'cut', words: 'Short and wide: cut it right' }
      : over(ball)
        ? { shot: 'hook', words: 'Up at the chest: hook it left' }
        : { shot: 'pull', words: 'Short: pull it left' };
  if (way === 'off')
    return {
      shot: 'cover drive',
      words: long
        ? 'Full and wide: drive it right'
        : 'Outside off: drive it right',
    };
  if (way === 'leg')
    return {
      shot: 'flick',
      words: long
        ? 'Full at the legs: flick it left'
        : 'At the legs: flick it left',
    };
  if (rises(ball))
    return {
      shot: 'back-foot punch',
      words: 'It climbs: punch it straight',
    };
  return {
    shot: 'straight drive',
    words: long ? 'Full: drive it straight' : 'Good length: drive it straight',
  };
}
export const adviceFor = (ball: Meets): string => planFor(ball).words;
/** Half widths of the player's bar (s). */
export const windows = (aid: Pick<Aid, 'window'>) => ({
  perfect: PERFECT * aid.window,
  good: GOOD * aid.window,
  edge: EDGE * aid.window,
});

/** What the player's click does; `error` counts from the middle of the green. */
export function yourStroke(
  error: number,
  aim: number,
  how: How,
  ball: Meets,
  aid: Aid,
  { foot, special }: Manner = {},
): Stroke {
  if (how === 'block')
    return stroke(error / aid.window, aim, how, ball, 1, { foot });
  const e = Math.abs(error);
  const fit = sideFit(aim, ball);
  const plan = planFor(ball).shot;
  const extra = special && fit !== 'wrong' ? specialFor(aim, ball) : undefined;
  if (extra) how = 'loft';
  const shot =
    extra ??
    (fit === 'right' && (how === 'ground' || plan === 'pull' || plan === 'hook')
      ? plan
      : shotFor(aim, how, ball));
  const own = footOf(shot, ball.length);
  const base = { shot, fit, error, foot: foot ?? own };
  const { perfect, ...bar } = windows(aid);
  const good =
    foot && foot !== own
      ? perfect + (bar.good - perfect) * WRONG_FOOT
      : bar.good;
  const early = error < 0;
  // Late ends at the stumps, so the thin edge for the keeper lies before them.
  const edge = early
    ? bar.edge
    : Math.max(good + 0.01, Math.min(bar.edge, aid.last ?? Infinity));
  if (e > edge)
    return {
      ...base,
      grade: 'miss',
      speed: 0,
      angle: wrap(aim),
      up: 0,
      gap: (e - edge) * BESIDES,
    };
  if (e > good) {
    // The edges of everybody.
    const s = stroke(
      Math.sign(error) *
        (GOOD + ((e - good) / (edge - good)) * (EDGE - GOOD)) *
        FITS.right.window,
      aim,
      how,
      { length: 'full', line: 0 },
    );
    return { ...s, ...base, grade: s.grade === 'miss' ? 'miss' : 'edge' };
  }
  const timed = e <= perfect ? 'perfect' : 'good';
  if (fit === 'wrong') return astray({ ...base, timed }, aim, how, aid.luck);
  const side = early ? -1 : 1;
  const k = timed === 'perfect' ? 0 : (e - perfect) / (good - perfect);
  const share = fit === 'right' ? 1 : 0.9;
  const s: Stroke = {
    ...base,
    grade: timed,
    speed: POWER[how] * share * (timed === 'perfect' ? 1.06 : 0.92 - 0.2 * k),
    angle: wrap(aim + side * OFF * k),
    up:
      how === 'loft'
        ? (36 + (early ? 10 : -6) * k) * DEG
        : early
          ? 0.015 + 0.08 * k
          : 0.015,
  };
  if (shot === 'upper cut') {
    // Behind square, where the wall is near: clean over it, else against it.
    s.angle = (112 + 8 * side * k) * DEG;
    s.speed = 19;
    s.up = (timed === 'perfect' ? 44 : 14) * DEG;
  }
  if (timed === 'perfect' && fit === 'right') {
    s.sure = how === 'loft' ? 6 : 4;
    s.clean = 1 - e / perfect;
  }
  return s;
}

/** The wrong side: past the bat, up in the air, a thick edge or a lucky four. */
function astray(
  base: Pick<Stroke, 'shot' | 'fit' | 'error' | 'timed'>,
  aim: number,
  how: How,
  luck: number,
): Stroke {
  const clean = base.timed === 'perfect';
  const high = how === 'loft';
  const [miss, sky, thick] = clean ? [0.14, 0.44, 0.9] : [0.3, 0.62, 0.94];
  const side = aim < 0 ? 1 : -1;
  if (luck < miss)
    return {
      ...base,
      grade: 'miss',
      speed: 0,
      angle: wrap(aim),
      up: 0,
      gap: (0.3 * luck) / miss,
    };
  if (luck < sky)
    // Off the top of the bat: high up, somebody runs under it.
    return {
      ...base,
      grade: 'edge',
      speed: high ? 21 : 17,
      angle: wrap(aim * 0.35 + side * 12 * DEG),
      up: (high ? 57 : 50) * DEG,
    };
  const share = (luck - sky) / (thick - sky);
  if (luck < thick)
    // Off the outer half: along the ground into a gap for one.
    return {
      ...base,
      grade: 'edge',
      speed: 13 + 5 * share,
      angle: wrap(side * (12 + 30 * share) * DEG),
      up: 0.05,
    };
  return {
    ...base,
    grade: 'edge',
    speed: 25,
    angle: wrap(side * 158 * DEG),
    up: 0.12,
    sure: 4,
  };
}

/** "Perfect", "A little early", … */
export function timingWord(
  s: Pick<Stroke, 'grade' | 'error' | 'timed'>,
): string {
  const side = s.error < 0 ? 'early' : 'late';
  const grade = s.timed ?? s.grade;
  return grade === 'perfect'
    ? 'Perfect'
    : grade === 'good'
      ? `A little ${side}`
      : grade === 'edge'
        ? `Too ${side}: edge`
        : `Far too ${side}`;
}
