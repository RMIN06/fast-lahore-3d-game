import { BOARD, MAX_SPEED, POCKETS, settle } from './physics';
import type { Disc, Hit } from './physics';
import {
  baseZ,
  blocked,
  judge,
  mayTakeQueen,
  onBase,
  ownerOf,
  QUEEN,
  STRIKER,
} from './rules';
import type { Board, Side } from './rules';

// The computer player: it looks for coins with a free way to a pocket, tries
// the best strokes with the real physics, and then its hand is not quite
// steady. It only knows what lies on the board.

export interface Shot {
  /** Place on the base line. */
  x: number;
  /** Direction, radians: 0 straight away from the player, positive to the right (x). */
  angle: number;
  /** 0..1 of the fastest flick. */
  power: number;
}
export type Level = 'easy' | 'medium' | 'hard';
interface Skill {
  /** Spread of the hand: radians, share of the power. */
  hand: number;
  force: number;
  /** Strokes tried with the real physics. */
  tries: number;
  /** Looks at the place left for the other side. */
  careful: boolean;
}
export const SKILL: Record<Level, Skill> = {
  easy: { hand: 0.032, force: 0.14, tries: 5, careful: false },
  medium: { hand: 0.011, force: 0.07, tries: 18, careful: false },
  hard: { hand: 0.0028, force: 0.03, tries: 60, careful: true },
};

const forward = (side: Side) => (side === 0 ? -1 : 1);
/** Speed of the striker for a shot, in board coordinates. */
export function launch(side: Side, s: Shot): [vx: number, vz: number] {
  const v = speedOf(s.power);
  return [Math.sin(s.angle) * v, Math.cos(s.angle) * v * forward(side)];
}
/** Gentle at the low end, so small powers are easy to choose. */
export const speedOf = (power: number) =>
  0.25 + (MAX_SPEED - 0.25) * Math.min(1, Math.max(0, power)) ** 1.5;
const powerOf = (speed: number) =>
  Math.min(1, Math.max(0, (speed - 0.25) / (MAX_SPEED - 0.25)) ** (1 / 1.5));

/** Distance from a point to the stretch a-b. */
function away(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
) {
  const dx = bx - ax,
    dz = bz - az,
    l = dx * dx + dz * dz || 1e-9;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l));
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}
const clear = (
  discs: readonly Disc[],
  a: readonly [number, number],
  b: readonly [number, number],
  r: number,
  but: number,
) =>
  !discs.some(
    (d) =>
      !d.out &&
      d.id !== STRIKER &&
      d.id !== but &&
      away(d.x, d.z, ...a, ...b) < d.r + r - 0.0004,
  );

interface Idea extends Shot {
  score: number;
}

/** Strokes worth trying, best first, from geometry alone. */
export function ideas(b: Board, discs: readonly Disc[]): Idea[] {
  const me = b.turn,
    z = baseZ(me),
    list: Idea[] = [];
  const near = BOARD.coin + BOARD.striker;
  for (const d of discs) {
    if (d.out || d.id === STRIKER) continue;
    const mine = ownerOf(b, d.id) === me;
    if (!mine && !(d.id === QUEEN && mayTakeQueen(b, me))) continue;
    for (const p of POCKETS) {
      const way = Math.hypot(p[0] - d.x, p[1] - d.z);
      if (!clear(discs, [d.x, d.z], p, BOARD.coin, d.id)) continue;
      const ux = (p[0] - d.x) / way,
        uz = (p[1] - d.z) / way;
      // The striker has to be here when it meets the coin.
      const gx = d.x - ux * near,
        gz = d.z - uz * near;
      for (let i = -9; i <= 9; i += 1) {
        const x = onBase((i / 9) * 0.2191);
        if (blocked(discs, x, z)) continue;
        const dx = gx - x,
          dz = gz - z,
          far = Math.hypot(dx, dz);
        if (dz * forward(me) < 0.01) continue; // only forward strokes
        const full = (dx * ux + dz * uz) / far; // 1 = full ball
        if (full < 0.22) continue;
        if (!clear(discs, [x, z], [gx, gz], BOARD.striker, d.id)) continue;
        // Fast enough for the coin to arrive, with a little to spare.
        const end = 0.55,
          coin = Math.sqrt(end * end + 2 * 0.834 * way),
          hit = coin / (1.4 * full);
        const speed = Math.sqrt(hit * hit + 2 * 0.834 * far);
        if (speed > MAX_SPEED) continue;
        list.push({
          x,
          angle: Math.atan2(dx, dz * forward(me)),
          power: powerOf(speed),
          // Short ways and full balls forgive a shaking hand.
          score:
            (full * full) / ((0.12 + far) * (0.1 + way)) +
            (d.id === QUEEN ? 3 : 0),
        });
      }
    }
  }
  return list.sort((p, q) => q.score - p.score);
}

/** What a stroke would bring, for the side whose turn it is. */
export function value(b: Board, discs: readonly Disc[], s: Shot): number {
  const copy = discs.map((d) => ({ ...d })),
    striker = copy.find((d) => d.id === STRIKER)!;
  striker.out = false;
  striker.x = s.x;
  striker.z = baseZ(b.turn);
  striker.spin = 0;
  [striker.vx, striker.vz] = launch(b.turn, s);
  const fell: number[] = [];
  let down = false,
    touched = false;
  settle(copy, (h: Hit) => {
    if (h.kind === 'coin') touched = true;
    if (h.kind !== 'pocket') return;
    if (h.a === STRIKER) down = true;
    else fell.push(h.a);
  });
  const next: Board = structuredClone(b),
    me = b.turn;
  const out = judge(next, { fell, striker: down, touched });
  let v = out.own * 10 - out.theirs * 9 - (out.foul ? 16 : 0);
  if (out.queen === 'taken') v += 14;
  if (out.queen === 'covered') v += 26;
  if (out.queen === 'returned') v -= 4;
  if (out.again) v += 6;
  if (next.over) v += next.over.winner === me ? 200 : -200;
  // Own coins near pockets are good, the other side's are not.
  for (const d of copy) {
    if (d.out || d.id === STRIKER || d.id === QUEEN) continue;
    let best = 1;
    for (const p of POCKETS)
      best = Math.min(best, Math.hypot(p[0] - d.x, p[1] - d.z));
    const worth = Math.max(0, 0.2 - best) * 7;
    v += ownerOf(b, d.id) === me ? worth : -worth * 0.8;
  }
  return v;
}

/**
 * Thinks a little at a time: call `next()` until it is done, so the picture
 * never stands still. Returns the stroke, shaking hand included.
 */
export function* think(
  b: Board,
  discs: readonly Disc[],
  level: Level,
  random: () => number,
): Generator<undefined, Shot> {
  const skill = SKILL[level],
    z = baseZ(b.turn);
  const gauss = () => (random() + random() + random() + random() - 2) * 1.73;
  let best: Shot | undefined,
    most = -Infinity;
  const consider = (s: Shot, bonus = 0) => {
    // A steady hand looks at how the stroke does when it is slightly off, too.
    let v = value(b, discs, s) + bonus;
    if (skill.careful && v > most)
      v =
        (v +
          value(b, discs, { ...s, angle: s.angle + skill.hand }) +
          value(b, discs, { ...s, angle: s.angle - skill.hand })) /
        3;
    if (v > most) {
      most = v;
      best = s;
    }
  };
  if (b.breaking > 0) {
    const x = onBase((random() - 0.5) * 0.06);
    best = {
      x,
      angle: Math.atan2(-x, Math.abs(z)) + (random() - 0.5) * 0.05,
      power: 0.8 + random() * 0.2,
    };
  } else {
    const list = ideas(b, discs);
    // Beginners take one of the first things they see.
    const from =
      level === 'easy' ? Math.floor(random() * Math.min(4, list.length)) : 0;
    let done = 0;
    for (const s of list.slice(from)) {
      if (done >= skill.tries) break;
      consider(s);
      done += 1;
      yield;
      if (skill.careful && done % 3 === 0) {
        consider({ ...s, power: Math.min(1, s.power * 1.25) });
        yield;
      }
    }
    // Nothing goes in directly: open the board up, or play off a cushion.
    if (most < 6)
      for (let i = 0; i < Math.max(4, skill.tries * 0.7); i += 1) {
        const x = onBase((random() * 2 - 1) * 0.2191);
        if (blocked(discs, x, z)) continue;
        const own = discs.filter((d) => !d.out && ownerOf(b, d.id) === b.turn);
        const aim = own[Math.floor(random() * own.length)];
        const angle = aim
          ? Math.atan2(
              aim.x - x + gauss() * 0.012,
              Math.max(0.02, (aim.z - z) * forward(b.turn)),
            )
          : (random() - 0.5) * 2;
        consider({ x, angle, power: 0.3 + random() * 0.6 }, -1);
        yield;
      }
  }
  if (!best) {
    let x = 0;
    for (let i = 0; i < 40 && blocked(discs, x, z); i += 1)
      x = onBase((random() * 2 - 1) * 0.2191);
    best = { x, angle: (random() - 0.5) * 0.6, power: 0.5 };
  }
  return {
    x: best.x,
    angle: Math.max(-1.5, Math.min(1.5, best.angle + gauss() * skill.hand)),
    power: Math.max(
      0.08,
      Math.min(1, best.power * (1 + gauss() * skill.force)),
    ),
  };
}

/** Thinks to the end at once (tests). */
export function decide(...args: Parameters<typeof think>): Shot {
  const g = think(...args);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}
