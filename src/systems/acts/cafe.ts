import type { Campus } from '../../types/campus';
import { SPREADS } from '../../realism/acts/cafe';
import type { CafeAct, Meal } from '../../realism/acts/cafe';
import type { ActName, HeldSpec } from '../../realism/acts/types';
import { campusFurniture } from '../fixtures';
import type { InteriorLayout } from '../interior';
import { hash } from '../npc';
import type { Seat, Vec3 } from '../npc';
import type { NpcState } from '../npc-sim';
import type { ActContext, ActWish, Picker } from './types';

// Tea and food in the cafes. A guest on a chair has tea, has food, or just
// talks, by the person and the day. Eating goes on for three quarters of the
// stay, a few bites or sips at a time with pauses of different length, and ends:
// mouth wiped, plate empty. Between the bites they talk, laugh or look at the
// phone as always. Outside, some people stand with a paper cup.

/** Until here of the stay people eat (0..1). */
const EATEN = 0.74;
/** An act that did not end by itself is given up after this (s). */
const GIVE_UP = 12;
/** Further from the player nobody sees who drinks (m). */
const SEEN = 35;
/** Close enough to talk over the table (m). */
const COMPANY = 1.8;
/** Half a cafe table, and what stands in its middle (napkins, bottles) (m). */
const HALF = 0.43,
  MIDDLE = 0.06;
/** The hands of a friend meet a shared plate this exactly (m). */
const SHARED = 0.09;

/** Where a thing stands before its owner: right, ahead, radius (m). */
type Spot = readonly [right: number, ahead: number, radius: number];
const PLATE: Spot = [0, 0.45, 0.1];
const FRIES: Spot = [0.22, 0.48, 0.092];
const SPOTS: Record<Meal, readonly Spot[]> = {
  tea: [[0.1, 0.46, 0.04]],
  stirred: [
    [0.1, 0.46, 0.04],
    [0.185, 0.47, 0.015],
  ],
  samosa: [PLATE],
  rice: [PLATE],
  roti: [PLATE],
  roll: [PLATE],
  fries: [FRIES],
};
/** Where a friend takes fries from the plate of the one at their left. */
const REACH: Spot = [-0.22, 0.48, 0];

interface Sitting {
  /** The part of the day's plan it belongs to. */
  index: number;
  meal: Meal | 'share' | 'nothing';
  /** Whose fries. */
  host?: NpcState;
  /** What stands on the table: x, z in the world, radius. */
  spots: [number, number, number][];
  stage: number;
  /** Bites or sips so far. */
  count: number;
  wiped: boolean;
  act?: CafeAct | undefined;
  start: number;
  /** The next one not before this (clock). */
  next: number;
}
/**
 * How far everybody is with their meal. Unlike a greeting this cannot be worked
 * out from the clock alone: a clock that runs faster must not swallow bites.
 */
const sittings = new WeakMap<NpcState, Sitting>();

/** 0..1, another one for every `what`, always the same for a person on a day. */
const chance = (ctx: ActContext, what: string) =>
  (hash(`${ctx.id}|${ctx.day}|${ctx.npc.index}|${what}`) % 1009) / 1009;

const place = ({ position, yaw }: Seat, [right, ahead]: Spot) => {
  const s = Math.sin(yaw),
    c = Math.cos(yaw);
  return [
    position[0] + right * c - ahead * s,
    position[2] - right * s - ahead * c,
  ] as const;
};

/** How much of the stay is over (0..1). */
function progress({ npc, minutes }: ActContext): number {
  const served = npc.servedAt ?? minutes;
  const plan = npc.day.activities[npc.index];
  // Someone who was put on the chair when the player came sits there since the plan says so.
  const put = npc.arrivals.at(-1)?.at === served;
  const from = put && plan ? Math.min(plan.from, served) : served;
  return Math.min(
    1,
    Math.max(0, (minutes - from) / Math.max(1, npc.departAt - from)),
  );
}

/** World places of a meal on this table; undefined if something would hang over the edge or in a neighbour's plate. */
function lay(ctx: ActContext, meal: Meal): Sitting['spots'] | undefined {
  const { chair, table } = ctx;
  if (!chair || !table) return undefined;
  const s = Math.sin(table.yaw),
    c = Math.cos(table.yaw);
  const others = ctx.neighbours.flatMap(({ npc, seated }) => {
    const other = seated ? sittings.get(npc) : undefined;
    return other && other.index === npc.index ? other.spots : [];
  });
  const spots: Sitting['spots'] = [];
  for (const spot of SPOTS[meal]) {
    const r = spot[2];
    const [x, z] = place(chair, spot);
    const dx = x - table.position[0],
      dz = z - table.position[2];
    if (
      Math.max(Math.abs(dx * c - dz * s), Math.abs(dx * s + dz * c)) >
      HALF - r * 0.8
    )
      return undefined;
    if (Math.hypot(dx, dz) < r + MIDDLE) return undefined;
    if (others.some(([a, b, q]) => Math.hypot(x - a, z - b) < r + q))
      return undefined;
    spots.push([x, z, r]);
  }
  return spots;
}

const FOOD: readonly (readonly [Meal, number])[] = [
  ['rice', 0.28],
  ['roti', 0.22],
  ['samosa', 0.2],
  ['fries', 0.18],
  ['roll', 0.12],
];

/** What this guest would like, best first. */
function wants(ctx: ActContext): Meal[] {
  const { npc, minutes } = ctx;
  const u = chance(ctx, 'meal');
  // A second time at the table, or late: tea.
  const teaTime =
    minutes > 15.5 * 60 || npc.day.activities[npc.index - 1]?.kind === 'lunch';
  const tea: Meal[] =
    chance(ctx, 'spoon') < 0.45 ? ['stirred', 'tea'] : ['tea'];
  if (u < (teaTime ? 0.55 : 0.36)) return tea;
  if (u > 0.68) return [];
  if (teaTime) return ['samosa', ...tea];
  let v = chance(ctx, 'food');
  const first = FOOD.findIndex(([, share]) => (v -= share) < 0);
  return FOOD.map((_, i) => FOOD[(Math.max(first, 0) + i) % FOOD.length]![0]);
}

/** The friend whose fries are in reach. */
function hostOf(ctx: ActContext): NpcState | undefined {
  if (!ctx.chair) return undefined;
  const [x, z] = place(ctx.chair, REACH);
  return ctx.neighbours.find(({ npc, seated }) => {
    const other = seated ? sittings.get(npc) : undefined;
    if (other?.meal !== 'fries' || other.index !== npc.index) return false;
    const [a, b] = other.spots[0]!;
    return Math.hypot(a - x, b - z) < SHARED;
  })?.npc;
}

function sitDown(ctx: ActContext): Sitting {
  const { npc, clock } = ctx;
  const p = progress(ctx);
  const sitting: Sitting = {
    index: npc.index,
    meal: 'nothing',
    spots: [],
    stage: 0,
    count: 0,
    wiped: p > EATEN,
    start: 0,
    next: clock + 0.6 + chance(ctx, 'first') * 7,
  };
  for (const meal of wants(ctx)) {
    const spots = lay(ctx, meal);
    if (!spots) continue;
    sitting.meal = meal;
    sitting.spots = spots;
    // Already here when the player came: some of it is gone.
    if (meal === 'samosa' || meal === 'roll') sitting.count = p > 0.35 ? 1 : 0;
    break;
  }
  sittings.set(npc, sitting);
  return sitting;
}

/** What is left on the plate. */
function stageOf({ meal, count }: Sitting, p: number): number {
  if (meal === 'samosa') return p > EATEN ? 2 : Math.min(count, 2);
  if (p > EATEN) return 2;
  if (meal === 'roll') return Math.min(count, 1);
  return p > 0.4 ? 1 : 0;
}

const SIPS: readonly CafeAct[] = [
  'cafe.sip',
  'cafe.slurp',
  'cafe.gulp',
  'cafe.warm',
  'cafe.tell',
];

function nextAct(
  ctx: ActContext,
  now: Sitting,
  p: number,
): CafeAct | undefined {
  const { meal, count } = now;
  if (meal === 'nothing') return undefined;
  if (p > EATEN && meal !== 'tea' && meal !== 'stirred') {
    if (now.wiped || meal === 'share' || chance(ctx, 'wipe') > 0.7)
      return undefined;
    now.wiped = true;
    return 'cafe.wipe';
  }
  switch (meal) {
    case 'tea':
    case 'stirred': {
      if (p > 0.92) return undefined;
      if (meal === 'stirred' && count === 0 && p < 0.5) return 'cafe.stir';
      // Everybody has a way of drinking, and leaves it now and then.
      const own = chance(ctx, `way ${count}`) < 0.5;
      const way = chance(ctx, own ? 'way' : `other ${count}`);
      const act = SIPS[Math.floor(way * SIPS.length)]!;
      const company = ctx.neighbours.some(
        (n) => n.seated && n.distance < COMPANY,
      );
      return act === 'cafe.tell' && !company ? 'cafe.sip' : act;
    }
    case 'samosa':
      return count < 2 && p >= count * 0.35 ? 'cafe.samosa' : undefined;
    case 'roll':
      return count ? 'cafe.roll-on' : 'cafe.roll';
    default:
      return `cafe.${meal}`;
  }
}

function atTable(ctx: ActContext): ActWish | undefined {
  const { npc, clock } = ctx;
  const known = sittings.get(npc);
  const now = known?.index === npc.index ? known : sitDown(ctx);
  const p = progress(ctx);
  if (now.act) {
    const over =
      (ctx.ended && ctx.last?.act === now.act) || clock > now.start + GIVE_UP;
    if (!over) return { act: now.act, start: now.start, eyes: null };
    now.act = undefined;
    now.count += 1;
    const tea = now.meal === 'tea' || now.meal === 'stirred';
    now.next =
      clock +
      (tea ? 3 : 1.8) +
      chance(ctx, `pause ${now.count}`) * (tea ? 9 : 6);
  }
  now.stage = stageOf(now, p);
  if (now.meal === 'nothing' || now.meal === 'share') {
    now.host = chance(ctx, 'share') < 0.6 ? hostOf(ctx) : undefined;
    now.meal = now.host ? 'share' : 'nothing';
  }
  // Nobody lifts a cup in the middle of a talk with the player, or far away.
  if (clock < now.next || ctx.sinceTalk < 8 || ctx.playerDistance > SEEN)
    return undefined;
  now.act = nextAct(ctx, now, p);
  if (!now.act) {
    now.next = clock + 1;
    return undefined;
  }
  now.start = clock;
  return { act: now.act, start: clock, eyes: null };
}

/** Two rounds of holding the cup, one sip (s). */
const HOLD = 12,
  SIP = 5.6;

/** Standing with a paper cup. */
function standing(ctx: ActContext): ActWish | undefined {
  const all = HOLD + SIP;
  const shift = ctx.habit * all;
  const start = Math.floor((ctx.clock + shift) / all) * all - shift;
  if (ctx.clock - start >= HOLD)
    return { act: 'cafe.paper-sip', start: start + HOLD, eyes: null };
  const talks = ctx.neighbours.some((n) => n.free && n.distance < COMPANY);
  return { act: talks ? 'cafe.paper-talk' : 'cafe.paper', start };
}

/** Who does an act of the pack `cafe`, and when. Owned by the branch of that pack. */
export const cafe: Picker = (ctx) => {
  const { doing, seated, queue, place: at } = ctx;
  if (seated)
    return ctx.table && at.kind === 'cafe' && doing !== 'work'
      ? atTable(ctx)
      : undefined;
  if (queue === 'cafe')
    return chance(ctx, 'paper') < 0.16 ? standing(ctx) : undefined;
  // Lunch outside, on a terrace or the lawn.
  return doing === 'lunch' &&
    !queue &&
    !at.indoors &&
    chance(ctx, 'paper') < 0.34
    ? standing(ctx)
    : undefined;
};

/** What each act needs on the table, for people who are told to act. */
const NEEDS: Partial<Record<ActName, Meal>> = {
  'cafe.sip': 'tea',
  'cafe.slurp': 'tea',
  'cafe.gulp': 'tea',
  'cafe.warm': 'tea',
  'cafe.tell': 'tea',
  'cafe.stir': 'stirred',
  'cafe.samosa': 'samosa',
  'cafe.rice': 'rice',
  'cafe.roti': 'roti',
  'cafe.fries': 'fries',
  'cafe.roll': 'roll',
  'cafe.roll-on': 'roll',
};

/** The things on the table before somebody who sits there; nothing for all others. */
export function spreadOf(
  npc: NpcState,
  act?: ActName,
): readonly HeldSpec[] | undefined {
  const now = sittings.get(npc);
  const meal =
    now && now.index === npc.index && now.meal in SPREADS
      ? (now.meal as Meal)
      : undefined;
  const need = act && NEEDS[act];
  if (need && need !== meal && !(need === 'tea' && meal === 'stirred'))
    return SPREADS[need][0];
  return meal && (SPREADS[meal][now!.stage] ?? SPREADS[meal][0]);
}

/** Finds the cafe table before a chair. */
export function tableFinder(
  campus: Campus,
  layouts: InteriorLayout[],
): (chair: Seat | undefined) => Seat | undefined {
  let tables: Seat[] | undefined;
  const found = new Map<Vec3, Seat | undefined>();
  return (chair) => {
    if (!chair) return undefined;
    const { position: at } = chair;
    if (!found.has(at)) {
      tables ??= campusFurniture(campus, layouts).filter(
        (i) => i.model === 'table_cafe',
      );
      const near = (t: Seat) =>
        Math.hypot(t.position[0] - at[0], t.position[2] - at[2]);
      found.set(
        at,
        tables.find(
          (t) => near(t) < 1.1 && Math.abs(t.position[1] - at[1]) < 1,
        ),
      );
    }
    return found.get(at);
  };
}
