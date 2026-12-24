import { BOARD, makeDisc } from './physics';
import type { Disc } from './physics';

// Carrom rules for two players (ICF laws, one point system): nine white and
// nine black coins and the red queen. Pure: the table tells what fell in one
// stroke, this file says what it means.

export type Side = 0 | 1;
export type Coin = 'white' | 'black' | 'queen';
export const STRIKER = 0,
  QUEEN = 1;
/** Discs 2-10 are white, 11-19 black. */
export const kindOf = (id: number): Coin =>
  id === QUEEN ? 'queen' : id <= 10 ? 'white' : 'black';
export const COINS = Array.from({ length: 19 }, (_, i) => i + 1);

/** Where the striker may stand: middle of the base lines, from the middle of the board. */
export const BASE = {
  z: BOARD.half - 0.1174,
  /** Middle of the red circles at the ends, and their radius. */
  circle: 0.2191,
  ring: 0.0159,
} as const;
/** Free stretch of the line; beyond it the striker must cover the circle whole. */
const FREE = BASE.circle - BASE.ring - BOARD.striker,
  COVER = BASE.circle - (BOARD.striker - BASE.ring);

/** The nearest allowed place on the base line. */
export function onBase(x: number): number {
  const a = Math.abs(x),
    s = Math.sign(x) || 1;
  if (a <= FREE) return x;
  if (a >= COVER) return s * Math.min(a, BASE.circle);
  return s * (a - FREE < COVER - a ? FREE : COVER);
}
/** Base line of a side: the first player sits at +z. */
export const baseZ = (side: Side) => (side === 0 ? BASE.z : -BASE.z);

/** The striker would lie on a coin. */
export const blocked = (discs: readonly Disc[], x: number, z: number) =>
  discs.some(
    (d) =>
      d.id !== STRIKER &&
      !d.out &&
      Math.hypot(d.x - x, d.z - z) < d.r + BOARD.striker,
  );

/** The opening pattern: queen in the middle, two rings, white in a Y. */
export function setUp(turn = 0): Disc[] {
  const discs = [makeDisc(STRIKER, 0, BASE.z, true), makeDisc(QUEEN, 0, 0)];
  discs[0]!.out = true;
  const gap = BOARD.coin * 2 + 0.00005;
  const white: [number, number][] = [],
    black: [number, number][] = [];
  const at = (radius: number, degrees: number): [number, number] => {
    const a = (degrees * Math.PI) / 180 + turn;
    return [Math.sin(a) * radius, -Math.cos(a) * radius];
  };
  for (let i = 0; i < 6; i += 1) {
    // Inner ring: white, black, white… Outer: white behind white, black between.
    (i % 2 ? black : white).push(at(gap, i * 60));
    white.push(at(gap * 2, i * 60));
    black.push(at(gap * Math.sqrt(3), i * 60 + 30));
  }
  white.forEach(([x, z], i) => discs.push(makeDisc(2 + i, x, z)));
  black.forEach(([x, z], i) => discs.push(makeDisc(11 + i, x, z)));
  return discs;
}

export interface Board {
  /** Colour of each side this board; whoever has white breaks. */
  white: Side;
  turn: Side;
  /** Coins of each side that went down, by disc id. */
  down: [number[], number[]];
  /** Coins a side still owes (nothing was there to give back). */
  due: [number, number];
  /** On the board, waiting for its cover, or safely covered by a side. */
  queen: { state: 'board' | 'open' | 'covered'; by?: Side };
  /** Tries left to touch the coins with the first stroke. */
  breaking: number;
  over?: { winner: Side; points: number; why: 'cleared' | 'early' };
}

export const newBoard = (white: Side): Board => ({
  white,
  turn: white,
  down: [[], []],
  due: [0, 0],
  queen: { state: 'board' },
  breaking: 3,
});

export const other = (s: Side): Side => (s === 0 ? 1 : 0);
export const colorOf = (b: Board, side: Side): 'white' | 'black' =>
  side === b.white ? 'white' : 'black';
export const ownerOf = (b: Board, id: number): Side | undefined =>
  id === QUEEN ? undefined : kindOf(id) === 'white' ? b.white : other(b.white);
export const leftOf = (b: Board, side: Side) => 9 - b.down[side].length;

export interface Stroke {
  /** Coins that fell, in order. */
  fell: number[];
  /** The striker fell too. */
  striker: boolean;
  /** The striker met a coin. */
  touched: boolean;
}

export interface Outcome {
  again: boolean;
  /** Coins to put back in the middle. */
  back: number[];
  foul?: 'striker';
  queen?: 'taken' | 'covered' | 'returned';
  /** Own and other coins that stay down. */
  own: number;
  theirs: number;
  /** Same player tries the opening stroke once more. */
  retry?: boolean;
}

/** May this side take the queen now? One own coin must be down first. */
export const mayTakeQueen = (b: Board, side: Side) =>
  b.queen.state === 'board' && b.down[side].length > 0;

/** Judges a stroke and changes the board. */
export function judge(b: Board, s: Stroke): Outcome {
  const me = b.turn,
    you = other(me);
  if (b.breaking > 0) {
    if (!s.touched && !s.striker && b.breaking > 1) {
      b.breaking -= 1;
      return { again: true, retry: true, back: [], own: 0, theirs: 0 };
    }
    b.breaking = 0;
  }
  const own = s.fell.filter((id) => ownerOf(b, id) === me),
    theirs = s.fell.filter((id) => ownerOf(b, id) === you),
    took = s.fell.includes(QUEEN);
  const back: number[] = [];
  const out: Outcome = {
    again: false,
    back,
    own: own.length,
    theirs: theirs.length,
  };
  const open = b.queen.state === 'open';
  b.down[me].push(...own);
  b.down[you].push(...theirs);

  if (s.striker) {
    // Foul: what fell of one's own comes back, and one more as the penalty.
    out.foul = 'striker';
    out.own = 0;
    for (const id of own) b.down[me].splice(b.down[me].indexOf(id), 1);
    back.push(...own);
    b.due[me] += 1;
  }
  // The queen: covered by an own coin in the same stroke or the next one.
  const cover = !s.striker && own.length > 0;
  if (took) {
    const had = b.down[me].length > 0; // also the coin of this stroke
    if (cover) {
      b.queen = { state: 'covered', by: me };
      out.queen = 'covered';
    } else if (s.striker || !had) {
      back.push(QUEEN);
      out.queen = 'returned';
    } else {
      b.queen = { state: 'open', by: me };
      out.queen = 'taken';
    }
  } else if (open) {
    if (cover) {
      b.queen = { state: 'covered', by: me };
      out.queen = 'covered';
    } else {
      b.queen = { state: 'board' };
      back.push(QUEEN);
      out.queen = 'returned';
    }
  }
  // Last coins: the board is over, or lost when the queen still waits.
  for (const side of [me, you] as const) {
    if (b.down[side].length < 9 || b.over) continue;
    // Whoever's coins are cleared wins, no matter who pocketed the last one.
    b.over =
      b.queen.state === 'covered'
        ? { winner: side, points: 0, why: 'cleared' }
        : { winner: you, points: 0, why: 'early' };
  }
  if (b.over) {
    const { winner, why } = b.over;
    // One point for every coin of the loser, three for the queen.
    const coins = Math.max(leftOf(b, me), leftOf(b, you));
    const queen = why === 'early' || b.queen.by === winner;
    b.over.points = coins + (queen ? 3 : 0);
    return out;
  }
  // Penalties are paid as soon as there is a coin to give back.
  for (const side of [me, you] as const)
    while (b.due[side] > 0 && b.down[side].length > 0) {
      back.push(b.down[side].pop()!);
      b.due[side] -= 1;
    }
  out.again = !s.striker && (own.length > 0 || out.queen === 'taken');
  if (!out.again) b.turn = you;
  return out;
}

/** Free places for coins that come back: the middle, then rings around it. */
export function placeBack(discs: readonly Disc[]): [number, number] {
  const free = (x: number, z: number) =>
    !discs.some(
      (d) => !d.out && Math.hypot(d.x - x, d.z - z) < d.r + BOARD.coin + 0.0002,
    );
  if (free(0, 0)) return [0, 0];
  for (let ring = 1; ring < 40; ring += 1) {
    const r = ring * 0.008,
      n = 6 * ring;
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2,
        x = Math.sin(a) * r,
        z = Math.cos(a) * r;
      if (free(x, z)) return [x, z];
    }
  }
  return [0, 0];
}

/** Match score: 25 points; the queen counts nothing from 22 points on. */
export const MATCH = 25;
export function addPoints(score: [number, number], b: Board): [number, number] {
  if (!b.over) return score;
  const { winner, points, why } = b.over;
  const queen = why === 'early' || b.queen.by === winner;
  const won = queen && score[winner] >= 22 ? points - 3 : points;
  const next: [number, number] = [...score];
  next[winner] = Math.min(MATCH, next[winner] + won);
  return next;
}
