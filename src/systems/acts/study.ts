import type { ActName } from '../../realism/acts/types';
import type { Activity, Desk, Vec3 } from '../npc';
import { momentOf } from './moment';
import type { ActContext, ActWish, Neighbour, Picker } from './types';

// What students and teachers do in classrooms, labs and the library: which one of
// the acts of src/realism/acts/study.ts, for how long, and who with. Everybody has
// habits of their own (ctx.habit) and changes at times of their own, so that a
// room never moves in step.

/** Heights of the table tops (m), measured on public/world/furniture.glb. */
const TOPS: Record<Desk, number> = {
  desk: 0.76,
  tablet: 0.7135,
  pc: 0.76,
  table: 0.757,
};
/** Lengths of the acts that play once (s), as in art/acts_study.py. */
export const PAGE = 9,
  RAISE = 5,
  CALL = 5,
  POINT = 5;
/** Two people who whisper sit this close (m); in a lab one looks over from the next computer. */
const WHISPER = 0.8,
  NEXT_SCREEN = 1.6;
/** Neighbours sit beside each other, give or take this angle (rad). */
const BESIDE = 0.45;
/** Whoever listens looks at a point this far ahead, this high (m). */
const AHEAD = 4.5,
  EYES_AT = 1.5;

type Share = readonly [act: ActName | undefined, weight: number];

/** One of the acts, by their weights; `chance` is 0..1. */
export function share(
  shares: readonly Share[],
  chance: number,
): ActName | undefined {
  let left = chance * shares.reduce((sum, [, w]) => sum + w, 0);
  for (const [act, w] of shares) {
    left -= w;
    if (left < 0) return act;
  }
  return shares[shares.length - 1]?.[0];
}

/** 0 at both ends of a lesson, 1 in the middle: then most is written. */
export function midway(
  { from, until }: Pick<Activity, 'from' | 'until'>,
  minutes: number,
): number {
  const t = (minutes - from) / Math.max(1, until - from);
  return Math.sin(Math.PI * Math.min(1, Math.max(0, t)));
}

/** On which side of a sitting person the neighbour is, if beside them. */
export function sideOf(
  yaw: number,
  { bearing }: Pick<Neighbour, 'bearing'>,
): 'L' | 'R' | undefined {
  const turn = Math.atan2(Math.sin(bearing - yaw), Math.cos(bearing - yaw));
  // Yaw grows to the left.
  if (Math.abs(Math.abs(turn) - Math.PI / 2) > BESIDE) return undefined;
  return turn > 0 ? 'L' : 'R';
}

const own = (ctx: ActContext, what: string, every: number) =>
  momentOf(ctx.id, `~${what}`, ctx.clock, every);

/** The friend in the next chair, if the two are free and nearest to each other. */
function partner(ctx: ActContext, within: number) {
  const { chair } = ctx;
  const next = ctx.neighbours.find((n) => n.seated && n.free);
  if (!chair || !next || next.distance > within) return undefined;
  if (next.nearest !== ctx.id || next.body !== ctx.body) return undefined;
  const side = sideOf(chair.yaw, next);
  return side && { next, side };
}

/** Listening: no act, but the eyes are at the board. */
function listening({ npc, chair }: ActContext): ActWish {
  const [x, y, z] = npc.position;
  const yaw = chair?.yaw ?? npc.heading;
  const eyes: Vec3 = [
    x - Math.sin(yaw) * AHEAD,
    y + EYES_AT,
    z - Math.cos(yaw) * AHEAD,
  ];
  return { eyes, quiet: true };
}

function inClass(ctx: ActContext, desk: Desk | undefined): ActWish {
  if (!desk) return listening(ctx);
  const table = TOPS[desk];
  const activity = ctx.npc.day.activities[ctx.npc.index];
  const mid = activity ? midway(activity, ctx.minutes) : 0.5;
  const friend = partner(ctx, WHISPER);
  if (friend) {
    const m = momentOf(ctx.id, friend.next.id, ctx.clock, 50);
    if (m.chance < 0.22 && ctx.clock < m.start + 8 + 20 * m.chance)
      return {
        act: `study.${m.first ? 'whisper' : 'listen'}${friend.side}`,
        eyes: null,
        table,
      };
  }
  const hand = own(ctx, 'hand', 45);
  if (hand.chance < 0.05 + 0.1 * mid && ctx.clock < hand.start + RAISE)
    return { act: 'study.raise', start: hand.start, eyes: null, table };
  const m = own(ctx, 'class', 16 + 14 * ctx.habit);
  // One in six is tired, and only a real desk is good enough for a pillow.
  const tired = ctx.habit < 0.17 && desk === 'desk' ? 1.6 - mid : 0;
  const act = share(
    [
      ['study.write', 1 + 3 * mid],
      ['study.writeFast', 0.4 + 2.6 * mid],
      [undefined, 2.6 - 1.2 * mid],
      ['study.think', 0.8],
      ['study.headDown', tired],
    ],
    m.chance,
  );
  return act ? { act, eyes: null, table } : listening(ctx);
}

function inLab(ctx: ActContext, desk: Desk | undefined): ActWish {
  if (desk !== 'pc') return inClass(ctx, desk);
  const table = TOPS.pc;
  const friend = partner(ctx, NEXT_SCREEN);
  if (friend) {
    const m = momentOf(ctx.id, friend.next.id, ctx.clock, 55);
    if (m.chance < 0.2 && ctx.clock < m.start + CALL)
      return m.first
        ? { act: `study.call${friend.side}`, start: m.start, eyes: null, table }
        : ctx.clock > m.start + 1.2
          ? { act: `study.peek${friend.side}`, eyes: null, table }
          : { act: 'study.mouse', eyes: null, table };
  }
  // How somebody types does not change from one minute to the next.
  const typing: ActName =
    ctx.habit < 0.16
      ? 'study.typeOne'
      : ctx.habit < 0.42
        ? 'study.typeTwo'
        : 'study.type';
  const act = share(
    [
      [typing, 5],
      ['study.mouse', 2.2],
      ['study.leanBack', 0.8],
    ],
    own(ctx, 'lab', 14 + 12 * ctx.habit).chance,
  );
  return { act: act!, eyes: null, table };
}

function inLibrary(ctx: ActContext, desk: Desk | undefined): ActWish {
  // Without a table one can still hold the book.
  if (!desk) return { act: 'study.readUp', eyes: null };
  const table = TOPS[desk];
  // The library is calm: long stretches of the same.
  const act = share(
    [
      ['study.read', 3.4],
      ['study.readHead', 2],
      ['study.finger', 1.2],
      ['study.readUp', 1.1],
      ['study.write', 1.2],
      // Some worry about the exam, others were up too late.
      ['study.worry', ctx.habit > 0.75 ? 1.8 : 0.2],
      ['study.doze', ctx.habit < 0.2 ? 1.8 : 0],
    ],
    own(ctx, 'library', 40 + 35 * ctx.habit).chance,
  )!;
  if (act === 'study.read') {
    const page = own(ctx, 'page', 24 + 10 * ctx.habit);
    if (ctx.clock < page.start + PAGE)
      return { act: 'study.page', start: page.start, eyes: null, table };
  }
  return { act, eyes: null, table };
}

function teaching(ctx: ActContext, post: Activity['post']): ActWish {
  if (post === 'board') {
    // Every now and then a step back to look at what is written.
    const m = own(ctx, 'board', 14);
    return m.chance < 0.8 ? { act: 'study.board', eyes: null } : { eyes: null };
  }
  const point = own(ctx, 'point', 17);
  if (
    post === 'front' &&
    point.chance < 0.45 &&
    ctx.clock < point.start + POINT
  )
    return { act: 'study.pointBoard', start: point.start, eyes: null };
  if (post === 'lectern' && own(ctx, 'lectern', 21).chance < 0.65)
    return { act: 'study.lectern', eyes: null };
  return { act: 'study.explain', eyes: null };
}

/** Who does an act of the pack `study`, and when. */
/** Metres to the player: farther away nobody can tell a pen, and at the gate the clips are not fetched. */
const SEEN = 30;

export const study: Picker = (ctx) => {
  if (ctx.playerDistance > SEEN) return undefined;
  const { kind } = ctx.place;
  if (kind !== 'classroom' && kind !== 'lab' && kind !== 'library')
    return undefined;
  const now = ctx.npc.day.activities[ctx.npc.index];
  if (!ctx.seated) return now?.post ? teaching(ctx, now.post) : undefined;
  if (kind === 'library') return inLibrary(ctx, ctx.chair && 'table');
  const desk = ctx.chair && now?.desk;
  return kind === 'lab' ? inLab(ctx, desk) : inClass(ctx, desk);
};
