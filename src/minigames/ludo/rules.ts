// Ludo as commonly played in Pakistan and India, pure and headless.
//
// - Four tokens each. A token leaves its yard only with a six, onto its own
//   start square, and walks 50 more squares clockwise, then up its own column.
// - A six gives another roll. A third six in a row is not played and ends the turn.
// - Landing on a single enemy token sends it back to its yard. Not on the eight
//   safe squares (four starts, four stars), and not when two or more enemy
//   tokens of one colour stand together.
// - A capture and a token reaching home also give another roll.
// - Home needs the exact number. A roll that no token can use is lost.

export type Seat = 0 | 1 | 2 | 3;
/** Clockwise from the player's own corner. */
export const COLORS = ['red', 'green', 'yellow', 'blue'] as const;

export const YARD = -1;
/** Steps from the start square: 0..50 on the ring, 51..55 own column, 56 home. */
export const LAST_RING = 50;
export const HOME = 56;
export const RING = 52;
export const TOKENS = 4;
/** Ring squares where nobody is captured. */
export const SAFE: readonly number[] = [0, 8, 13, 21, 26, 34, 39, 47];

/** Who plays when 2, 3 or 4 sit down; two players sit opposite each other. */
export const SEATS: Record<number, Seat[]> = {
  2: [0, 2],
  3: [0, 1, 2],
  4: [0, 1, 2, 3],
};

/** Shared ring square (0..51) of a token, or undefined in the yard, column or home. */
export const ringOf = (seat: Seat, steps: number): number | undefined =>
  steps >= 0 && steps <= LAST_RING ? (seat * 13 + steps) % RING : undefined;

export interface TokenRef {
  seat: Seat;
  token: number;
}
export interface LudoMove {
  token: number;
  from: number;
  to: number;
  /** Enemy token sent back. */
  captures?: TokenRef;
}

export interface Ludo {
  seats: Seat[];
  /** Steps of each token, by seat. */
  tokens: number[][];
  turn: Seat;
  /** The die on the table, waiting to be used. */
  roll?: number;
  sixes: number;
  /** Seats that brought all tokens home, in order. */
  finished: Seat[];
  rolls: number;
}

/**
 * @param first Who starts, counted among the players.
 * @param short A quick game: fewer tokens each, some already on their start square.
 */
export const newLudo = (
  players: number,
  first = 0,
  short: { tokens?: number; out?: number } = {},
): Ludo => {
  const seats = SEATS[players];
  if (!seats) throw new Error(`Ludo needs 2 to 4 players, not ${players}`);
  const { tokens = TOKENS, out = 0 } = short;
  return {
    seats,
    tokens: [0, 1, 2, 3].map(() =>
      Array.from({ length: tokens }, (_, i) => (i < out ? 0 : YARD)),
    ),
    turn: seats[first % seats.length]!,
    sixes: 0,
    finished: [],
    rolls: 0,
  };
};

/** Fair die: every face has the same chance. */
export const rollDie = (random: () => number) => 1 + Math.floor(random() * 6);

/** What each token could do with this roll. */
export function legalMoves(
  g: Ludo,
  seat: Seat = g.turn,
  roll = g.roll,
): LudoMove[] {
  if (!roll) return [];
  const moves: LudoMove[] = [];
  g.tokens[seat]!.forEach((at, token) => {
    if (at === HOME || (at === YARD && roll !== 6)) return;
    const next = at === YARD ? 0 : at + roll;
    if (next > HOME) return;
    const captures = victimAt(g, seat, next);
    moves.push({
      token,
      from: at,
      to: next,
      ...(captures ? { captures } : {}),
    });
  });
  return moves;
}

/** The single enemy token that would be captured by landing on `steps`. */
export function victimAt(
  g: Ludo,
  seat: Seat,
  steps: number,
): TokenRef | undefined {
  const square = ringOf(seat, steps);
  if (square === undefined || SAFE.includes(square)) return undefined;
  for (const other of g.seats) {
    if (other === seat) continue;
    const there = g.tokens[other]!.flatMap((s, token) =>
      ringOf(other, s) === square ? [token] : [],
    );
    if (there.length === 1) return { seat: other, token: there[0]! };
  }
  return undefined;
}

export type RollOutcome = 'move' | 'no move' | 'three sixes';

/** Puts a rolled number on the table. Anything but 'move' passes the turn. */
export function takeRoll(g: Ludo, roll: number): RollOutcome {
  if (g.roll) throw new Error('The last roll has not been used');
  g.rolls += 1;
  g.sixes = roll === 6 ? g.sixes + 1 : 0;
  if (g.sixes === 3) {
    pass(g);
    return 'three sixes';
  }
  g.roll = roll;
  if (legalMoves(g).length) return 'move';
  g.roll = undefined;
  // A six that cannot be played still earns its extra roll.
  if (roll !== 6) pass(g);
  return 'no move';
}

export interface MoveOutcome {
  again: boolean;
  why?: 'six' | 'capture' | 'home';
  /** This seat has just brought its last token home. */
  finished: boolean;
}

export function playMove(g: Ludo, token: number): MoveOutcome {
  const m = legalMoves(g).find((x) => x.token === token);
  if (!m) throw new Error('That token cannot use this roll');
  const mine = g.tokens[g.turn]!;
  mine[token] = m.to;
  if (m.captures) g.tokens[m.captures.seat]![m.captures.token] = YARD;
  const why = m.captures
    ? 'capture'
    : m.to === HOME
      ? 'home'
      : g.roll === 6
        ? 'six'
        : undefined;
  g.roll = undefined;
  const finished = mine.every((s) => s === HOME);
  if (finished) g.finished.push(g.turn);
  const again = Boolean(why) && !finished;
  if (!again) pass(g);
  return { again, finished, ...(why ? { why } : {}) };
}

function pass(g: Ludo) {
  g.sixes = 0;
  if (stillPlaying(g).length === 0) return;
  let i = g.seats.indexOf(g.turn);
  do i = (i + 1) % g.seats.length;
  while (g.finished.includes(g.seats[i]!));
  g.turn = g.seats[i]!;
}

export const stillPlaying = (g: Ludo) =>
  g.seats.filter((s) => !g.finished.includes(s));
/** Only one player is left on the board. */
export const isOver = (g: Ludo) => stillPlaying(g).length <= 1;

/** Final or current place of a seat (1 = first), by finishing order, then distance walked. */
export function placeOf(g: Ludo, seat: Seat): number {
  const done = g.finished.indexOf(seat);
  if (done >= 0) return done + 1;
  const walked = (s: Seat) => g.tokens[s]!.reduce((sum, x) => sum + x + 1, 0);
  return (
    g.finished.length +
    1 +
    stillPlaying(g).filter((s) => s !== seat && walked(s) > walked(seat)).length
  );
}

// ------------------------------------------------------- computer players

/** Chance (roughly) that an enemy lands on this token within its next turn. */
function danger(
  g: Ludo,
  seat: Seat,
  steps: number,
  without?: TokenRef,
): number {
  const square = ringOf(seat, steps);
  if (square === undefined || SAFE.includes(square)) return 0;
  let risk = 0;
  for (const other of g.seats) {
    if (other === seat) continue;
    g.tokens[other]!.forEach((s, token) => {
      if (without && without.seat === other && without.token === token) return;
      const from = ringOf(other, s);
      if (from === undefined) return;
      const gap = (square - from + RING) % RING;
      // It must still be on the ring when it gets here.
      if (gap === 0 || s + gap > LAST_RING) return;
      if (gap <= 6) risk += 1 / 6;
      else if (gap <= 12) risk += 1 / 36;
    });
    // Fresh tokens enter on their start square and can hit just behind it.
    const start = other * 13,
      ahead = (square - start + RING) % RING;
    if (ahead > 0 && ahead <= 6 && g.tokens[other]!.includes(YARD))
      risk += 1 / 36;
  }
  return Math.min(1, risk);
}

/** How good a move is for the seat to play; higher is better. */
export function rateMove(g: Ludo, m: LudoMove): number {
  const seat = g.turn;
  const mine = g.tokens[seat]!;
  const mates = (steps: number) =>
    mine.filter(
      (s, i) =>
        i !== m.token && s === steps && steps >= 0 && steps <= LAST_RING,
    ).length;
  let score = (m.to - Math.max(0, m.from)) * 0.4;
  if (m.captures) {
    // The further it had come, the more it hurts.
    score += 30 + g.tokens[m.captures.seat]![m.captures.token]! * 0.7;
  }
  if (m.from === YARD)
    score += 16 + (mine.filter((s) => s >= 0 && s < HOME).length ? 0 : 10);
  if (m.to === HOME) score += 24;
  else if (m.to > LAST_RING && m.from <= LAST_RING) score += 14;
  const loss = (steps: number, paired: boolean, without?: TokenRef) =>
    paired ? 0 : danger(g, seat, steps, without) * (12 + steps);
  score +=
    loss(m.from, mates(m.from) > 0) - loss(m.to, mates(m.to) > 0, m.captures);
  // Leaving a pair uncovers the token that stays.
  if (mates(m.from) === 1) score -= danger(g, seat, m.from) * (12 + m.from);
  const square = ringOf(seat, m.to);
  if (square !== undefined && SAFE.includes(square)) score += 5;
  if (mates(m.to)) score += 4;
  return score;
}

/** The computer's choice; `random` only breaks ties. */
export function chooseToken(g: Ludo, random: () => number): number {
  const rated = legalMoves(g).map((m) => ({
    token: m.token,
    score: rateMove(g, m) + random() * 0.5,
  }));
  return rated.reduce((a, b) => (b.score > a.score ? b : a)).token;
}

// ----------------------------------------------------------------- layout

/** Board cell (column 0..14 from the left, row 0..14 from the far side). */
export type Cell = readonly [col: number, row: number];

const walk = (from: Cell, dc: number, dr: number, n: number): Cell[] =>
  Array.from(
    { length: n },
    (_, i) => [from[0] + dc * i, from[1] + dr * i] as const,
  );

/** First quarter of the ring, from seat 0's start square (near left arm, going away). */
const QUARTER: Cell[] = [
  ...walk([6, 13], 0, -1, 5),
  ...walk([5, 8], -1, 0, 6),
  [0, 7],
  [0, 6],
];
/** A quarter turn clockwise about the middle of the board, seen from above. */
const turn = ([c, r]: Cell, times: number): Cell => {
  let [x, y] = [c, r];
  for (let i = 0; i < times; i += 1) [x, y] = [14 - y, x];
  return [x, y];
};
export const RING_CELLS: readonly Cell[] = [0, 1, 2, 3].flatMap((q) =>
  QUARTER.map((c) => turn(c, q)),
);

/** Where a token stands: ring, own column, or home triangle. */
export function cellOf(seat: Seat, steps: number): Cell {
  const ring = ringOf(seat, steps);
  if (ring !== undefined) return RING_CELLS[ring]!;
  return turn([7, 13 - (steps - LAST_RING - 1)], seat);
}
/** The four resting spots of a yard. */
export const yardSpot = (seat: Seat, token: number): Cell =>
  turn([1.5 + (token % 2) * 2, 10.5 + Math.floor(token / 2) * 2], seat);
/** Resting spots inside the home triangle. */
export const homeSpot = (seat: Seat, token: number): Cell =>
  turn(
    (
      [
        [6.28, 8.2],
        [7, 8.2],
        [7.72, 8.2],
        [7, 7.5],
      ] as const
    )[token]!,
    seat,
  );
export const turnCell = turn;
