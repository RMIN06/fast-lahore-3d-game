import { DEG, fitOf, shotFor, wrap } from './batting';
import type { How } from './batting';
import {
  batPlane,
  delivery,
  forecast,
  KINDS,
  kindOf,
  release,
} from './bowling';
import type { Delivery, Forecast, Pitch } from './bowling';
import type { BallKind, Batter, Bowler } from './people';
import type { Ground, Play } from './play';
import { NEAR, SURE } from './play';

// The computer's side: which ball to bowl, where to stand, what to hit and
// when to run. It decides from what a player could see too, and its mistakes
// come from the seeded numbers it is given.

export type Level = 'easy' | 'normal' | 'hard';
export const LEVELS: Record<
  Level,
  {
    name: string;
    /** Spread of the batter's moment (s). */
    timing: number;
    /** Spread of the bowler's mark, times his own. */
    scatter: number;
    /** Speed of the balls bowled at you. */
    time: number;
    /** How wide the green part of your bar is. */
    window: number;
    /** Chance to see the gap in the field. */
    eyes: number;
    /** How much his batters go for runs. */
    want: number;
  }
> = {
  easy: {
    name: 'Easy',
    timing: 0.086,
    scatter: 1.35,
    time: 1.34,
    eyes: 0.2,
    window: 2,
    want: 0,
  },
  normal: {
    name: 'Normal',
    timing: 0.058,
    scatter: 0.85,
    time: 1.12,
    eyes: 0.45,
    window: 1.5,
    want: 0.05,
  },
  hard: {
    name: 'Hard',
    timing: 0.048,
    scatter: 0.65,
    time: 0.95,
    eyes: 0.7,
    window: 1.05,
    want: 0.12,
  },
};

/** Bell-shaped, 0 in the middle, never further than 2.5 spreads. */
export function bell(random: () => number, spread = 1) {
  const u = Math.max(1e-9, random());
  const x = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
  return Math.max(-2.5, Math.min(2.5, x)) * spread;
}

/** How hard the chase is: 1 is a run a ball. */
export interface State {
  needed: number | undefined;
  balls: number;
  wicketsLeft: number;
}
const rate = (s: State) =>
  s.needed === undefined ? undefined : s.needed / Math.max(1, s.balls);

// ------------------------------------------------------------------- field

export type FieldName = 'attack' | 'normal' | 'defend';
/** Place of a fielder: degrees as seen by the batter, metres from the bat. */
export type Spot = readonly [degrees: number, metres: number];

/** Where a field stands on this ground; nobody stands outside. */
export function placeField(
  g: Ground,
  spots: readonly Spot[],
): [number, number][] {
  return spots.map(([deg, m]) => {
    const dx = -Math.cos(deg * DEG),
      dz = -Math.sin(deg * DEG);
    const d = Math.min(m, reachOf(g, deg * DEG) - 1.4);
    return [g.crease + dx * d, dz * d];
  });
}
/** Metres from the bat to the boundary in a direction. */
export function reachOf(g: Ground, angle: number): number {
  const dx = -Math.cos(angle),
    dz = -Math.sin(angle);
  let best = Infinity;
  g.edge.forEach((p, i) => {
    const q = g.edge[(i + 1) % g.edge.length]!;
    const ex = q[0] - p[0],
      ez = q[1] - p[1];
    const den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-9) return;
    const px = p[0] - g.crease,
      pz = p[1];
    const t = (px * ez - pz * ex) / den,
      s = (px * dz - pz * dx) / den;
    if (t > 0 && s >= 0 && s <= 1) best = Math.min(best, t);
  });
  return best;
}

export function chooseField(s: State): FieldName {
  const r = rate(s);
  if (r === undefined) return s.balls <= 4 ? 'defend' : 'normal';
  return r > 1.7 ? 'defend' : r < 0.8 && s.balls > 4 ? 'attack' : 'normal';
}

/**
 * The captain has seen where the last boundaries went: the nearest man moves
 * there and leaves a gap somewhere else. `hits` in degrees, newest last.
 */
export function moveField(
  spots: readonly Spot[],
  hits: readonly { deg: number; high: boolean }[],
): Spot[] {
  const list = [...spots];
  const moved = new Set<number>();
  for (const h of hits.slice(-2).reverse()) {
    let who = -1,
      near = Infinity;
    list.forEach(([deg, m], i) => {
      if (m < 18 || moved.has(i)) return;
      const d = Math.abs(deg - h.deg) + (h.high && m < 36 ? 20 : 0);
      if (d < near) {
        near = d;
        who = i;
      }
    });
    if (who < 0) continue;
    moved.add(who);
    list[who] = [h.deg, h.high ? Math.max(50, list[who]![1]) : list[who]![1]];
  }
  return list;
}

// ----------------------------------------------------------------- bowling

/** What the last balls were and what came of them. */
export interface Memory {
  kind: BallKind;
  x: number;
  z: number;
  runs: number;
}

/** The mark that brings this kind of ball to `line` at the stumps. */
export function markFor(
  p: Pitch,
  kind: BallKind,
  x: number,
  line: number,
): number {
  let z = line;
  // A mark one metre further to the side is `more` metres at the stumps.
  const from = release(p)[0];
  const more = Math.max(1, (p.half - from) / (x - from));
  for (let i = 0; i < 4; i += 1)
    z += (line - forecast(p, delivery(p, kind, x, z)).atStumps.line) / more;
  return z;
}

export function chooseBall(
  p: Pitch,
  who: Bowler,
  level: Level,
  s: State,
  past: readonly Memory[],
  random: () => number,
): Delivery {
  const l = LEVELS[level];
  const last = past.at(-1);
  // Hit away for four, or twice the same? Then something else.
  const tired =
    last && (last.runs >= 4 || past.at(-2)?.kind === last.kind)
      ? last.kind
      : undefined;
  const list = who.kinds.filter((k) => k !== tired);
  const kind = list[Math.floor(random() * list.length)] ?? who.kinds[0]!;
  const { up } = kindOf(kind);
  const way = batPlane(p) - release(p)[0];
  const hurry = (rate(s) ?? 0) > 1.5 || s.balls <= 6;
  const plan = random() + who.taste * 0.18;
  // Shares of the way before the bat: a good length most of the time, a
  // yorker when runs are wanted, a short one for a change.
  const before =
    up !== undefined
      ? 0.28 - up * 0.3 + 0.03 * random()
      : hurry && plan < 0.38
        ? 0.06
        : plan < 0.24
          ? 0.14
          : plan < 0.78
            ? 0.27 + 0.08 * random()
            : 0.45 + 0.05 * random();
  const line =
    random() < 0.55 ? -0.12 - 0.16 * random() : (random() - 0.5) * 0.3;
  const x = batPlane(p) - before * way;
  const z = markFor(p, kind, x, line);
  const spread = who.scatter * l.scatter;
  return delivery(
    p,
    kind,
    x + bell(random, spread),
    z + bell(random, spread * 0.3),
    {
      time: who.time * l.time * (0.96 + 0.08 * random()),
      noball: random() < 0.012 * l.scatter,
    },
  );
}

// ----------------------------------------------------------------- batting

export interface Shot {
  /** Seconds after the hand lets go. */
  at: number;
  aim: number;
  how: How;
}

/**
 * What to bowl at him: the ball he likes least, until he has seen it twice in
 * a row; then something else that is hard to see coming.
 */
export function tipFor(
  who: Batter,
  past: readonly Memory[],
): { kind: BallKind; z: number; text: string } | undefined {
  const { weak } = who;
  if (!weak) return undefined;
  const waits = [past.at(-1), past.at(-2)].every((m) => m?.kind === weak.kind);
  const kind = !waits
    ? weak.kind
    : weak.kind === 'yorker'
      ? 'slower'
      : 'yorker';
  const ball = kindOf(kind).name.toLowerCase();
  return {
    kind,
    z: weak.z,
    text: waits
      ? `${who.name} waits for it now: surprise him, ${ball}`
      : `${who.name} ${who.note}: try ${/^(yorker|bouncer|slower)/.test(ball) ? 'a ' : ''}${ball}`,
  };
}

/** What the computer's batter does with a ball; undefined: he leaves it. */
export function chooseShot(
  who: Batter,
  level: Level,
  g: Ground,
  f: Forecast,
  d: Delivery,
  men: readonly { x: number; z: number }[],
  s: State,
  past: readonly Memory[],
  random: () => number,
): Shot | undefined {
  const l = LEVELS[level];
  // ---- his moment: some balls are harder to read than others
  let spread = l.timing * who.hands;
  const before = (batPlane(g) - d.x) / (batPlane(g) - release(g)[0]);
  if (before > 0 && before < 0.1) spread *= 1.4;
  else if (f.length === 'good') spread *= 1.12;
  else if (f.length === 'toss' || f.length === 'full') spread *= 0.85;
  spread *= kindOf(d.kind).hard ?? 1;
  if (d.time > kindOf(d.kind).time * 1.12)
    spread *= f.length === 'short' ? 0.8 : 1.15;
  // The ball he likes least, where he likes it least.
  if (d.kind === who.weak?.kind && Math.abs(d.z - who.weak.z) < 0.4)
    spread *= 1.25;
  const a = past.at(-1),
    b = past.at(-2);
  if (a && a.kind !== d.kind) spread *= 1.18;
  const same = (m: Memory | undefined) =>
    m && m.kind === d.kind && Math.hypot(m.x - d.x, (m.z - d.z) * 3) < 0.9;
  // The same ball again and again: he waits for it.
  if (same(a)) spread *= same(b) ? 0.55 : 0.75;
  const at = f.bat + bell(random, spread);
  // ---- how much he wants
  const r = rate(s);
  const want = Math.min(
    1,
    Math.max(
      0,
      who.risk * 0.55 +
        l.want +
        (r === undefined ? 0 : (r - 1.15) * 0.4) -
        (s.wicketsLeft <= 1 ? 0.18 : 0) +
        (s.balls <= 6 ? 0.18 : 0),
    ),
  );
  if (f.line < -0.62 || f.line > 0.55) return undefined;
  const danger = f.hits;
  if (!danger && f.line < -0.3 && f.length === 'good' && random() > 0.45 + want)
    return undefined;
  // ---- where to: the widest gap that suits the ball, along the ground or,
  // where nobody waits deep, over the top
  let aim = 0,
    how: How = 'ground',
    score = -Infinity;
  for (let deg = -150; deg <= 150; deg += 6) {
    const angle = deg * DEG;
    const fit = fitOf(shotFor(angle, 'ground', f.length), f.length, f.line);
    const far = reachOf(g, angle) > NEAR;
    let low = 40,
      high = 40;
    for (const m of men) {
      const x = g.crease - m.x,
        z = -m.z;
      const d = Math.hypot(x, z);
      if (d < 3) continue;
      const off = Math.abs(wrap(Math.atan2(z, x) - angle)) / DEG;
      low = Math.min(low, off);
      if (d > 36) high = Math.min(high, off);
    }
    const taste =
      Math.sign(deg) * who.side * 0.25 + (random() - 0.5) * (1.4 - l.eyes);
    const flat =
      (fit === 'right' ? 1 : fit === 'fair' ? 0.55 : -0.5) +
      // Along the ground twelve degrees beside a man are enough.
      (Math.min(14, low) / 14) * 1.5 * l.eyes +
      (far ? 0.3 + want * 0.6 : 0.2) +
      taste;
    if (flat > score) {
      score = flat;
      aim = angle;
      how = 'ground';
    }
    if (!far || fit === 'wrong') continue;
    const over =
      (fit === 'right' ? 1 : 0.3) +
      (Math.min(18, high) / 18) * 1.6 * l.eyes -
      0.75 +
      want * 2.6 +
      taste;
    if (over > score) {
      score = over;
      aim = angle;
      how = 'loft';
    }
  }
  const fit = fitOf(shotFor(aim, how, f.length), f.length, f.line);
  if (how === 'ground' && danger) {
    if (fit === 'wrong' && random() > want) how = 'block';
    else if (before < 0.1 && random() > 0.35 + want) how = 'block';
  }
  return { at, aim: aim + bell(random, 0.05), how };
}

/**
 * How bold a pair is on this ball: drawn once per ball. Now and then somebody
 * trusts his legs too much, and that is how run outs happen.
 */
export const nerveOf = (risk: number, random: () => number) =>
  risk + bell(random, 0.6);
/** Does the computer's pair run now? */
export function wantsRun(p: Play, risk: number): boolean {
  return p.phase === 'live' && !p.running && p.spare() > 0.42 - 0.34 * risk;
}
/** The partner's call for the player. */
export const callFor = (spare: number): 'YES' | 'WAIT' | 'NO' =>
  spare > SURE ? 'YES' : spare > -0.15 ? 'WAIT' : 'NO';

/** Who bowls when: a new order for every innings, never two overs in a row. */
export function orderOf(list: readonly Bowler[], random: () => number) {
  const order = [...list];
  for (let i = order.length - 1; i > 0; i -= 1) {
    const k = Math.floor(random() * (i + 1));
    [order[i], order[k]] = [order[k]!, order[i]!];
  }
  return order;
}
export const bowlerOf = (over: number, list: readonly Bowler[]) =>
  list[over % list.length]!;
export const FIRST_KIND = KINDS[0]!.id;
