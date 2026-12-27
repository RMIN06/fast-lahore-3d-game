import type { Team } from './rules';

// How the computer's players think: where to stand without the ball, whom to
// mark, and what to do with the ball. Pure logic in court metres (a along the
// court, b across), without memory per call.

export type Level = 'easy' | 'normal' | 'hard';

export interface Skill {
  /** Running with a place to go, and after the ball (m/s). */
  run: number;
  chase: number;
  /** Seconds near the ball before a tackle takes it. */
  tackle: number;
  /** Seconds between two thoughts. */
  think: number;
  /** Spread of a shot at the goal (m), and of a pass (rad). */
  aim: number;
  pass: number;
  /** Doubt in every choice. */
  doubt: number;
  /** Seconds a keeper needs more (or less) to see a shot. */
  slow: number;
}

/** Your friends, on every level: normal students. */
export const FRIENDS: Skill = {
  run: 3.5,
  chase: 3.9,
  tackle: 0.5,
  think: 0.3,
  aim: 0.62,
  pass: 0.06,
  doubt: 0.14,
  slow: -0.06,
};
/** The others. */
export const SKILLS: Record<Level, Skill> = {
  easy: {
    run: 3,
    chase: 3.2,
    tackle: 0.8,
    think: 0.42,
    aim: 0.95,
    pass: 0.12,
    doubt: 0.3,
    slow: 0.04,
  },
  normal: {
    run: 3.7,
    chase: 4.05,
    tackle: 0.42,
    think: 0.26,
    aim: 0.52,
    pass: 0.045,
    doubt: 0.1,
    slow: -0.085,
  },
  hard: {
    run: 3.9,
    chase: 4.2,
    tackle: 0.36,
    think: 0.22,
    aim: 0.42,
    pass: 0.03,
    doubt: 0.06,
    slow: -0.11,
  },
};

/** One player as the others see them. */
export interface Body {
  a: number;
  b: number;
  va: number;
  vb: number;
  team: Team;
  keeper: boolean;
  /** This is the person at the keyboard. */
  you: boolean;
}

export interface Field {
  half: number;
  side: number;
  /** Half the width of the goal. */
  post: number;
}

const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));

/** Distance to the nearest player of the other side (keepers count too). */
export function space(men: readonly Body[], team: Team, a: number, b: number) {
  let least = 9;
  for (let i = 0; i < men.length; i += 1) {
    const o = men[i]!;
    if (o.team !== team) least = Math.min(least, Math.hypot(o.a - a, o.b - b));
  }
  return least;
}

/**
 * How safely a ball rolls from one place to another: metres by which it passes
 * the reach of the nearest rival on the way. Below 0 somebody gets there.
 */
export function lane(
  men: readonly Body[],
  team: Team,
  a0: number,
  b0: number,
  a1: number,
  b1: number,
  speed: number,
) {
  const da = a1 - a0,
    db = b1 - b0,
    l = Math.hypot(da, db) || 1;
  let least = 4;
  for (let i = 0; i < men.length; i += 1) {
    const o = men[i]!;
    if (o.team === team || o.keeper) continue;
    const oa = o.a - a0,
      ob = o.b - b0;
    const along = clamp((oa * da + ob * db) / l, 0, l);
    if (along < 0.25) continue;
    const off = Math.hypot(oa - (da / l) * along, ob - (db / l) * along);
    const reach = 0.55 + 3.2 * Math.max(0, along / speed - 0.28);
    least = Math.min(least, off - reach);
  }
  return least;
}

/** How good a place is for a shot, 0 to 1: the angle between the posts. */
export function chance(f: Field, a: number, b: number, dir: number) {
  const to = Math.max(0.3, f.half - a * dir);
  const open = Math.atan2(f.post - b, to) - Math.atan2(-f.post - b, to);
  return clamp((open - 0.12) / 0.55, 0, 1);
}

/** Worth of having the ball at a place. */
export const worth = (f: Field, a: number, b: number, dir: number) =>
  0.3 * clamp((a * dir + f.half) / (2 * f.half), 0, 1) +
  0.7 * chance(f, a, b, dir);

// ------------------------------------------------------------ with the ball

export interface Choice {
  what: 'shoot' | 'pass' | 'carry';
  /** Pass: number of the team-mate. */
  to: number;
  /** Place to run to, or to aim at (shot: at the goal line, b and height). */
  a: number;
  b: number;
  h: number;
  speed: number;
  /** For tests: how good the choice looked. */
  value: number;
}
export const newChoice = (): Choice => ({
  what: 'carry',
  to: -1,
  a: 0,
  b: 0,
  h: 0,
  speed: 0,
  value: 0,
});

/** Roughly normal, spread 1. */
const bell = (random: () => number) =>
  (random() + random() + random() - 1.5) * 1.9;

export interface Asking {
  /** The ball lies still for a kick-in or corner: no running with it. */
  dead?: boolean;
  /** A kick-in cannot be a goal. */
  noShot?: boolean;
  /** Seconds left; near the end people shoot from further away. */
  clock: number;
  /** The person at the keyboard asks for the ball. */
  call?: boolean;
}

/** Shoot, pass or carry it on: what is worth most for player `me`. */
export function decide(
  f: Field,
  men: readonly Body[],
  me: number,
  ballA: number,
  ballB: number,
  dir: 1 | -1,
  skill: Skill,
  ask: Asking,
  random: () => number,
  out: Choice,
): Choice {
  const m = men[me]!;
  const { team } = m;
  const pressed = space(men, team, m.a, m.b);
  out.value = -Infinity;
  out.to = -1;

  // The shot: at the side the keeper leaves open.
  const to = f.half - ballA * dir;
  const far = Math.hypot(to, ballB);
  const range = ask.clock < 8 ? 15 : 10;
  if (!ask.noShot && far < range && to > 0.4) {
    let keeperB = 0;
    for (let i = 0; i < men.length; i += 1)
      if (men[i]!.keeper && men[i]!.team !== team) keeperB = men[i]!.b;
    const room = f.post - 0.38;
    const corner = keeperB > 0.12 || (keeperB > -0.12 && random() < 0.5);
    const aimB = (corner ? -1 : 1) * room;
    const free = lane(men, team, ballA, ballB, f.half * dir, aimB, 14);
    let value = 0.04 + chance(f, ballA, ballB, dir) * 1.05;
    if (free < 0) value *= 0.45;
    if (ask.clock < 5) value += 0.4;
    value += (random() - 0.5) * 2 * skill.doubt;
    if (value > 0.3) {
      const nerves = pressed < 1.2 ? 1.35 : 1;
      const miss = skill.aim * nerves * clamp(far / 7, 0.5, 1.5);
      out.what = 'shoot';
      out.value = value;
      out.a = f.half * dir;
      out.b = aimB + bell(random) * miss;
      out.h = Math.max(0.12, random() ** 1.5 * 1.5 + bell(random) * miss * 0.6);
      out.speed = 11 + random() * 3.5;
    }
  }

  // The pass: to a free friend in a better place.
  for (let i = 0; i < men.length; i += 1) {
    const o = men[i]!;
    if (o.team !== team || i === me || o.keeper) continue;
    const d = Math.hypot(o.a - ballA, o.b - ballB);
    if (d < 2.2 || d > 17) continue;
    const speed = clamp(6 + d * 0.42, 7, 12);
    const t = d / speed;
    const a = clamp(o.a + o.va * t * 0.8, -f.half + 0.8, f.half - 0.8),
      b = clamp(o.b + o.vb * t * 0.8, -f.side + 0.5, f.side - 0.5);
    const free = lane(men, team, ballA, ballB, a, b, speed);
    const sure = clamp(0.35 + free * 0.45, 0.08, 0.96);
    const room = clamp(space(men, team, a, b) / 3, 0.2, 1);
    let value = worth(f, a, b, dir) * (0.45 + 0.65 * room) * sure;
    value -= (1 - sure) * (ballA * dir < 0 ? 0.42 : 0.26);
    value += clamp((2 - pressed) / 2, 0, 1) * 0.16 * sure;
    if (o.you) value += ask.call ? 0.35 : 0.05;
    value += (random() - 0.5) * 2 * skill.doubt;
    if (ask.dead) value += 1;
    if (value > out.value) {
      out.what = 'pass';
      out.value = value;
      out.to = i;
      out.a = a;
      out.b = b;
      out.h = 0;
      out.speed = speed;
    }
  }
  if (ask.dead) return out;

  // Carrying it on: the best of nine ways, never over a line.
  for (let i = -4; i <= 4; i += 1) {
    const angle = i * 0.42;
    const step = 2.8;
    const a = clamp(
        m.a + Math.cos(angle) * step * dir,
        -f.half + 1.5,
        f.half - 1.6,
      ),
      b = clamp(m.b + Math.sin(angle) * step, -f.side + 1.1, f.side - 1.1);
    // Rivals in the way, now and half-way there.
    const room = Math.min(
      space(men, team, a, b),
      space(men, team, (a + m.a) / 2, (b + m.b) / 2) + 0.4,
    );
    const moved = Math.hypot(a - m.a, b - m.b);
    let value = worth(f, a, b, dir) * 0.95 * clamp(room / 2.4, 0.1, 1);
    if (moved < 1) value -= 0.12;
    if (pressed < 1.1) value -= 0.05;
    value += (random() - 0.5) * skill.doubt;
    if (value > out.value) {
      out.what = 'carry';
      out.value = value;
      out.to = -1;
      out.a = a;
      out.b = b;
      out.h = 0;
      out.speed = 0;
    }
  }
  return out;
}

// --------------------------------------------------------- without the ball

const MOST = 8;
const slotA = new Float32Array(MOST),
  slotB = new Float32Array(MOST);
const best = new Int32Array(MOST),
  now = new Int32Array(MOST),
  who = new Int32Array(MOST),
  used = new Uint8Array(MOST);

/** Shares the slots so that everybody together runs least. */
function share(
  men: readonly Body[],
  n: number,
  depth: number,
  sum: number,
  least: number,
): number {
  if (sum >= least) return least;
  if (depth === n) {
    for (let i = 0; i < n; i += 1) best[i] = now[i]!;
    return sum;
  }
  const m = men[who[depth]!]!;
  for (let k = 0; k < n; k += 1) {
    if (used[k]) continue;
    used[k] = 1;
    now[depth] = k;
    const d = Math.hypot(m.a - slotA[k]!, m.b - slotB[k]!);
    // Squares: rather two short ways than none and a long one.
    least = share(men, n, depth + 1, sum + d * d, least);
    used[k] = 0;
  }
  return least;
}

/**
 * Places for everybody of a team but the keeper and `first` (who has the ball
 * or goes for it). `having`: our side has it. Writes them to `goals` (two
 * numbers for each player, by number); others stay as they are.
 */
export function places(
  f: Field,
  men: readonly Body[],
  team: Team,
  first: number,
  having: boolean,
  ballA: number,
  ballB: number,
  dir: 1 | -1,
  goals: Float32Array,
): void {
  let n = 0;
  for (let i = 0; i < men.length; i += 1)
    if (men[i]!.team === team && !men[i]!.keeper && i !== first && n < MOST) {
      who[n] = i;
      n += 1;
    }
  if (n === 0) return;
  // From here on: x towards their goal.
  const x = ballA * dir,
    y = ballB;
  const wide = y >= 0 ? 1 : -1;
  const put = (k: number, px: number, py: number) => {
    slotA[k] = clamp(px, -f.half + 2.2, f.half - 2.6) * dir;
    slotB[k] = clamp(py, -f.side + 1, f.side - 1);
  };
  if (having) {
    if (n === 1) put(0, x < f.half - 7 ? x + 4.2 : x - 1, -wide * f.side * 0.5);
    else {
      // One behind for safety, one on the other wing, one in front.
      put(0, Math.min(x - 4, f.half * 0.35), y * 0.3);
      put(1, x + 2.2, -wide * f.side * 0.66);
      put(2, Math.max(x + 7, f.half * 0.3), wide * f.side * 0.3);
      put(3, x - 1, wide * f.side * 0.7);
      put(4, x + 4, 0);
    }
    // A few steps to where nobody stands and the ball can come through.
    for (let k = 0; k < n; k += 1) {
      const a0 = slotA[k]!,
        b0 = slotB[k]!;
      let top = -Infinity;
      for (let i = 0; i < 9; i += 1) {
        const a = clamp(a0 + ((i % 3) - 1) * 1.7, -f.half + 2, f.half - 2.2),
          b = clamp(
            b0 + (Math.floor(i / 3) - 1) * 1.7,
            -f.side + 0.9,
            f.side - 0.9,
          );
        const value =
          Math.min(3.5, space(men, team, a, b)) * 0.5 +
          clamp(lane(men, team, ballA, ballB, a, b, 9), -1, 1.5) * 0.6 -
          Math.hypot(a - a0, b - b0) * 0.22;
        if (value > top) {
          top = value;
          slotA[k] = a;
          slotB[k] = b;
        }
      }
    }
  } else {
    // Their most dangerous players without the ball get a shadow.
    for (let k = 0; k < n; k += 1) {
      let pick = -1,
        worst = -Infinity;
      for (let i = 0; i < men.length; i += 1) {
        const o = men[i]!;
        if (o.team === team || o.keeper) continue;
        let taken = Math.hypot(o.a - ballA, o.b - ballB) < 1.3;
        for (let j = 0; j < k; j += 1) if (now[j] === i) taken = true;
        if (taken) continue;
        // Near our goal, and near its middle.
        const danger = -o.a * dir - Math.abs(o.b) * 0.35;
        if (danger > worst) {
          worst = danger;
          pick = i;
        }
      }
      now[k] = pick;
      const cover = k === n - 1;
      // Covering: between the ball and our goal, a few steps behind.
      const ga = -f.half - x,
        gb = -y,
        gl = Math.hypot(ga, gb) || 1;
      const deep = Math.min(gl * 0.5, 3.4);
      const ca = x + (ga / gl) * deep,
        cb = y + (gb / gl) * deep;
      if (pick < 0) {
        put(k, ca, cb);
        continue;
      }
      const o = men[pick]!;
      // On the goal's side of the marked player, a little towards the ball.
      const ox = o.a * dir;
      const ma = -f.half - ox,
        mb = -o.b,
        ml = Math.hypot(ma, mb) || 1;
      const ba = x - ox,
        bb = y - o.b,
        bl = Math.hypot(ba, bb) || 1;
      const px = ox + (ma / ml) * 1.2 + (ba / bl) * Math.min(1.1, bl * 0.2),
        py = o.b + (mb / ml) * 1.2 + (bb / bl) * Math.min(1.1, bl * 0.2);
      const c = cover ? (n === 1 ? 0.45 : 0.7) : 0;
      put(k, px + (ca - px) * c, py + (cb - py) * c);
    }
  }
  used.fill(0);
  share(men, n, 0, 0, Infinity);
  for (let i = 0; i < n; i += 1) {
    goals[who[i]! * 2] = slotA[best[i]!]!;
    goals[who[i]! * 2 + 1] = slotB[best[i]!]!;
  }
}

/** Keeps a wanted place `r` metres away from a dead ball. */
export function keepAway(
  goals: Float32Array,
  i: number,
  a: number,
  b: number,
  r: number,
  dir: 1 | -1,
) {
  const da = goals[i * 2]! - a,
    db = goals[i * 2 + 1]! - b;
  const d = Math.hypot(da, db);
  if (d >= r) return;
  if (d < 0.01) {
    goals[i * 2] = a - dir * r;
    return;
  }
  goals[i * 2] = a + (da / d) * r;
  goals[i * 2 + 1] = b + (db / d) * r;
}
