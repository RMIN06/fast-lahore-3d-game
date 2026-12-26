import { z } from 'zod';
import { BOARD, makeDisc, settle } from '../../minigames/carrom/physics';
import type { Disc } from '../../minigames/carrom/physics';
import { launch } from '../../minigames/carrom/player';
import type { Shot } from '../../minigames/carrom/player';
import {
  baseZ,
  COINS,
  judge,
  leftOf,
  newBoard,
  ownerOf,
  placeBack,
  QUEEN,
  setUp,
  STRIKER,
} from '../../minigames/carrom/rules';
import type { Board } from '../../minigames/carrom/rules';
import { rng } from '../../systems/npc';
import type { SharedContext } from '../contract';
import type { Member } from '../protocol';
import { placeFor } from './order';
import type { Team } from './rally-rules';

// One board of carrom between two teams, as numbers that travel. Whoever
// strikes knows at once how the stroke ends, with the physics of the game; the
// others see the same stroke, and its end is put right where a computer has
// counted a little differently.

/** After so many strokes the coins are counted. */
export const STROKES = 100;

const side = z.union([z.literal(0), z.literal(1)]);
const id = z.number().int().min(1).max(19);
const place = z.tuple([
  z.number().min(-BOARD.half).max(BOARD.half),
  z.number().min(-BOARD.half).max(BOARD.half),
]);
const pair = z.tuple([
  z.number().int().min(0).max(999),
  z.number().int().min(0).max(999),
]);
export const shotSchema = z.strictObject({
  x: z.number().min(-0.25).max(0.25),
  angle: z.number().min(-1.6).max(1.6),
  power: z.number().min(0).max(1),
});
const strokeSchema = shotSchema.extend({
  /** What fell, in order; did the striker fall, did it meet a coin? */
  fell: z.array(id).max(19),
  lost: z.boolean(),
  touched: z.boolean(),
  /** Where the coins 1–19 came to rest. */
  rest: z.array(place).length(19),
});
export type Stroke = z.infer<typeof strokeSchema>;

const unique = (list: readonly number[]) => new Set(list).size === list.length;
export const stateSchema = z
  .strictObject({
    white: side,
    turn: side,
    down: z.tuple([z.array(id).max(9), z.array(id).max(9)]),
    due: pair,
    queen: z.strictObject({
      state: z.enum(['board', 'open', 'covered']),
      by: side.optional(),
    }),
    breaking: z.number().int().min(0).max(3),
    /** How often each team has had its turn: that says who of it plays. */
    visits: pair,
    /** Coins 1–19; those that are down lie beside the board. */
    coins: z.array(place).length(19),
    /** Without a winner it is a draw. */
    over: z
      .strictObject({
        winner: side.optional(),
        points: z.number().int().min(0).max(99),
        why: z.enum(['cleared', 'early', 'limit']),
      })
      .optional(),
    /** The stroke that led here. */
    last: strokeSchema.optional(),
  })
  .refine((s) =>
    ([0, 1] as const).every(
      (t) =>
        unique(s.down[t]) &&
        s.down[t].every((c) => ownerOf({ white: s.white } as Board, c) === t),
    ),
  );
export type State = z.infer<typeof stateSchema>;

/** A hundredth of a millimetre: nobody sees it, and all count with the same numbers. */
const short = (v: number) => Math.round(v * 1e5) / 1e5;
const places = (discs: readonly Disc[]) =>
  COINS.map((c): [number, number] => {
    const { x, z: far } = discs[c]!;
    return [short(x), short(far)];
  });

export function opening(seed: number): State {
  const random = rng(seed);
  const board = newBoard(random() < 0.5 ? 0 : 1);
  return {
    ...board,
    visits: [0, 0],
    coins: places(setUp((random() * Math.PI) / 3)),
    over: undefined,
  };
}

/** The board as the game knows it; its lists are its own. */
export function boardOf(s: State): Board {
  const { state, by } = s.queen;
  return {
    white: s.white,
    turn: s.turn,
    down: [[...s.down[0]], [...s.down[1]]],
    due: [...s.due],
    queen: { state, ...(by === undefined ? {} : { by }) },
    breaking: s.breaking,
    ...(s.over && s.over.why !== 'limit' && s.over.winner !== undefined
      ? {
          over: {
            winner: s.over.winner,
            points: s.over.points,
            why: s.over.why,
          },
        }
      : {}),
  };
}
export function discsOf(s: State): Disc[] {
  const striker = makeDisc(STRIKER, 0, baseZ(s.turn), true);
  striker.out = true;
  return [
    striker,
    ...COINS.map((c) => {
      const disc = makeDisc(c, ...s.coins[c - 1]!);
      disc.out =
        c === QUEEN
          ? s.queen.state !== 'board'
          : s.down.some((list) => list.includes(c));
      return disc;
    }),
  ];
}

/** Plays a stroke to its end at once. */
export function strokeOf(s: State, shot: Shot): Stroke {
  const discs = discsOf(s),
    striker = discs[STRIKER]!;
  striker.out = false;
  striker.x = shot.x;
  [striker.vx, striker.vz] = launch(s.turn, shot);
  const out: Stroke = {
    x: shot.x,
    angle: shot.angle,
    power: shot.power,
    fell: [],
    lost: false,
    touched: false,
    rest: [],
  };
  settle(discs, (h) => {
    if (h.kind === 'coin') out.touched = true;
    else if (h.kind === 'pocket') {
      if (h.a === STRIKER) out.lost = true;
      else out.fell.push(h.a);
    }
  });
  out.rest = places(discs);
  return out;
}

/** The board after a stroke; `n` strokes were made with it. */
export function after(s: State, stroke: Stroke, n: number): State {
  const board = boardOf(s),
    discs = discsOf({ ...s, coins: stroke.rest });
  for (const c of stroke.fell) discs[c]!.out = true;
  const { back } = judge(board, {
    fell: stroke.fell,
    striker: stroke.lost,
    touched: stroke.touched,
  });
  for (const c of back) {
    const [x, far] = placeBack(discs);
    Object.assign(discs[c]!, { x, z: far, out: false });
  }
  const visits: [number, number] = [...s.visits];
  if (board.turn !== s.turn) visits[s.turn] += 1;
  let over: State['over'] = board.over;
  if (!over && n >= STROKES) {
    const ahead = downOf(board, 0) - downOf(board, 1);
    over = {
      points: Math.abs(ahead),
      why: 'limit',
      ...(ahead ? { winner: ahead > 0 ? 0 : 1 } : {}),
    };
  }
  return { ...board, visits, coins: places(discs), over, last: stroke };
}

/** Coins of a team that are down; the queen counts three. */
export const downOf = (b: Board, t: Team) =>
  9 - leftOf(b, t) + (b.queen.state === 'covered' && b.queen.by === t ? 3 : 0);

export const strikerAt = (
  teams: SharedContext['match']['teams'],
  team: Team,
  visits: State['visits'],
  picks?: SharedContext['match']['picks'],
): Member =>
  teams[team][
    placeFor(
      picks,
      team,
      'play',
      visits[team],
      visits[team],
      teams[team].length,
    )
  ] ?? { bot: 1 };

/** Why the board ended, in words. */
export function endOf({ over }: State): string {
  if (!over) return '';
  if (over.why === 'early') return 'the coins were cleared before the queen';
  if (over.why === 'cleared')
    return `the board is cleared, ${over.points} point${over.points === 1 ? '' : 's'}`;
  return over.winner === undefined ? 'equal coins' : 'more coins are down';
}
