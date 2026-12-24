import {
  greetedAt,
  haveMet,
  metBefore,
  pairOf,
} from '../../state/greeting-store';
import { hash } from '../npc';
import type { Vec3 } from '../npc';
import { momentOf } from './moment';
import type { ActContext, ActWish, Neighbour, Picker } from './types';

// Who greets, laughs and talks with the hands, and when. Friends who meet greet
// once and then talk in turns; a group laughs now and then; somebody who notices
// the player waves or puts a hand on the heart. Hands are only shaken between men
// or between women, and nobody does any of this where people pray, read or learn.

/** Places where people may be lively. */
const LIVELY: readonly string[] = [
  'outdoors',
  'lawn',
  'court',
  'path',
  'ground',
  'water_feature',
  'parking',
  'shop',
  'cafe',
  'corridor',
  'common_room',
  'student_centre',
  'open_seating',
  'recreation',
];
/** Busy with something that a wave would interrupt. */
const QUIET_WORK: readonly string[] = ['class', 'library', 'prayer', 'leave'];

/** People who stand this close are a group (m). */
export const CIRCLE = 1.75;
/** Arms reach from this near to this far, leaning in a little (m). */
export const HANDS = [0.68, 1.3] as const;
/** Half a step in needs this distance (m). */
const CLOSE = [0.78, 1.12] as const;
/** Whoever came within this time greets all the friends there, one after the other (s). */
const JUST_CAME = 30;
/** Whoever goes soon says goodbye: from this long before it, and not later than that (s). */
const GOES = [13, 5.6] as const;
/** Time to turn to each other before the hands go out (s). */
const TURN = 0.9;
/** Somebody has the word for about this long (s). */
const WORD = 11;
/** A group may laugh once in this time (s) … */
const FUN = 48;
/** … and does so with this chance. */
const FUNNY = 0.6;
/** Somebody alone looks up at the player once in this time (s), with this chance. */
const LOOK_UP = 26,
  GREETS = 0.45;
/** The player is waved at from this far (m): nearer it is a nod or the hand on the heart. */
const NEAR = 3.4,
  FAR = 7,
  TOO_FAR = 15;

/** Longest act of each kind, with the time to come back to rest (s). */
const LONGEST = 5;
/** Acts that begin and end by themselves: whoever has begun one finishes it. */
const ONCE: readonly string[] = [
  'social.shake',
  'social.shakeWarm',
  'social.clap',
  'social.heart',
  'social.nod',
  'social.waveNear',
  'social.waveFar',
  'social.giggle',
  'social.belly',
  'social.laughHand',
  'social.slap',
  'social.point',
  'social.sitLaugh',
];

const dice = (text: string) => (hash(text) % 1000) / 1000;
const eyesOf = ([x, y, z]: Vec3): Vec3 => [x, y + 1.6, z];
const far = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** May people wave, laugh and shake hands here? */
export const isLively = (ctx: ActContext): boolean =>
  LIVELY.includes(ctx.place.kind) &&
  !ctx.queue &&
  !QUIET_WORK.includes(ctx.doing ?? '');

/** Free for company: not on the way, in a line or behind a counter. */
const atEase = (n: Neighbour) =>
  n.free &&
  n.npc.status === 'dwell' &&
  !n.npc.queue &&
  n.npc.day.archetype !== 'cafe_staff';
const standing = (n: Neighbour) => atEase(n) && !n.seated;
/** Does this neighbour look at the one who asks? */
const facesMe = (n: Neighbour) =>
  Math.cos(n.heading - n.bearing - Math.PI) > 0.75;

interface Person {
  id: string;
  at: Vec3;
  body: 'male' | 'female';
  /** Came a moment ago, or goes in a moment. */
  greets: boolean;
  /** Is not in the middle of a greeting or a laugh. */
  idle: boolean;
}

/** Everybody who could be greeted, with the asking person first. */
function peopleOf(ctx: ActContext): Person[] {
  const second = ctx.minuteSeconds ?? 60;
  const moves = (npc: ActContext['npc']) => {
    const since =
      (ctx.minutes - (npc.arrivals.at(-1)?.at ?? -Infinity)) * second;
    const left = (npc.departAt - ctx.minutes) * second;
    return since < JUST_CAME || (left < GOES[0] && left > GOES[1]);
  };
  return [
    {
      id: ctx.id,
      at: ctx.npc.position,
      body: ctx.body,
      greets: moves(ctx.npc),
      idle: !ONCE.includes(ctx.last?.act ?? ''),
    },
    ...ctx.neighbours.filter(standing).map((n) => ({
      id: n.id,
      at: n.npc.position,
      body: n.body,
      greets: moves(n.npc),
      idle: !ONCE.includes(n.act ?? ''),
    })),
  ];
}

/**
 * Whom somebody greets now. Whoever comes or goes turns to the nearest friend not yet
 * greeted; whoever stays answers the nearest of those who turn to them. Both work this
 * out alone and come to the same answer: a hand is never held out to nobody.
 */
export function greets(
  id: string,
  people: readonly Person[],
  clock: number,
): string | undefined {
  const me = people.find((p) => p.id === id);
  if (!me?.idle || !people.some((p) => p.greets)) return undefined;
  /** The nearest free friend of p whom p has not greeted, of those who pass the test. */
  const nearest = (p: Person, test: (q: Person) => boolean = () => true) => {
    let best: Person | undefined;
    for (const q of people)
      if (
        q !== p &&
        q.idle &&
        far(p.at, q.at) <= CIRCLE &&
        (!best || far(p.at, q.at) < far(p.at, best.at)) &&
        test(q) &&
        !metBefore(p.id, q.id, clock)
      )
        best = q;
    return best;
  };
  const answers = (p: Person) =>
    nearest(p, (q) => q.greets && nearest(q) === p);
  if (!me.greets) return answers(me)?.id;
  const other = nearest(me);
  if (!other) return undefined;
  const back = other.greets ? nearest(other) : answers(other);
  return back === me ? other.id : undefined;
}

/** How two people greet: both get the same answer, except for hearts and nods. */
export function greeting(
  ctx: Pick<ActContext, 'id' | 'body' | 'habit' | 'npc'>,
  friend: Pick<Neighbour, 'id' | 'body' | 'distance' | 'npc'>,
  chance: number,
): NonNullable<ActWish['act']> {
  const apart = friend.distance;
  const hands =
    ctx.body === friend.body && apart >= HANDS[0] && apart <= HANDS[1];
  if (!hands) return ctx.habit < 0.7 ? 'social.heart' : 'social.nod';
  const young =
    ctx.npc.day.archetype === 'student' &&
    friend.npc.day.archetype === 'student';
  if (
    young &&
    ctx.body === 'male' &&
    chance > 0.68 &&
    apart >= CLOSE[0] &&
    apart <= CLOSE[1]
  )
    return 'social.clap';
  return chance < 0.4 ? 'social.shakeWarm' : 'social.shake';
}

/** Friends who meet: turn to each other, greet once. */
function meet(ctx: ActContext): ActWish | undefined {
  const heard = greetedAt.get(ctx.id);
  const called =
    heard && ctx.clock - heard.at < 1.5
      ? ctx.neighbours.find(
          (n) =>
            n.id === heard.with &&
            standing(n) &&
            // Not while they greet somebody else: nobody would take the hand.
            (!ONCE.includes(n.act ?? '') || metBefore(ctx.id, n.id, ctx.clock)),
        )
      : undefined;
  const id = called?.id ?? greets(ctx.id, peopleOf(ctx), ctx.clock);
  const friend = ctx.neighbours.find((n) => n.id === id);
  if (!friend || friend.distance > CIRCLE) return undefined;
  haveMet(ctx.id, friend.id, ctx.clock);
  const chance = dice(pairOf(ctx.id, friend.id));
  // Both are asked in the same moment; pairs that come together do not move in step.
  const start = (called ? heard!.at : ctx.clock) + TURN + chance * 0.8;
  return {
    act: greeting(ctx, friend, chance),
    start,
    yaw: friend.bearing,
    eyes: eyesOf(friend.npc.position),
    with: friend.id,
  };
}

/** Finish what was begun, looking at the same friend. */
function goOn(ctx: ActContext): ActWish | undefined {
  const { last } = ctx;
  if (!last?.act || ctx.ended || !ONCE.includes(last.act)) return undefined;
  // It never came to it (the pack is not there): do not wait for ever.
  if (ctx.clock > (last.start ?? ctx.since) + LONGEST) return undefined;
  if (!last.with) return last;
  const friend = ctx.neighbours.find((n) => n.id === last.with && n.free);
  return friend && friend.distance <= CIRCLE ? last : undefined;
}

/** Answers the player's salam: also in the library or behind a counter, but quietly. */
function answers(ctx: ActContext): ActWish | undefined {
  if (ctx.seated || ctx.doing === 'prayer' || ctx.doing === 'class')
    return undefined;
  const heard = greetedAt.get(ctx.id);
  const said = heard?.with === 'player' ? ctx.clock - heard.at : Infinity;
  const since = Math.min(ctx.sinceTalk, said);
  if (since > 1.5 || ctx.playerDistance > 5) return undefined;
  return {
    act: ctx.habit < 0.65 ? 'social.heart' : 'social.nod',
    start: Math.round((ctx.clock - since) * 100) / 100 + 0.15,
    yaw: ctx.playerBearing,
  };
}

/** Now and then somebody notices the player first. */
function seesPlayer(ctx: ActContext, alone: boolean): ActWish | undefined {
  const d = ctx.playerDistance;
  if (d > TOO_FAR) return undefined;
  const m = momentOf(ctx.id, 'player', ctx.clock, LOOK_UP);
  if (ctx.clock > m.start + 1 || m.chance > (alone ? GREETS : GREETS / 3))
    return undefined;
  const near =
    ctx.body === 'female' || m.chance / GREETS < 0.5 || ctx.doing === 'work'
      ? 'social.heart'
      : 'social.nod';
  return {
    act: d < NEAR ? near : d < FAR ? 'social.waveNear' : 'social.waveFar',
    start: m.start + TURN,
    yaw: ctx.playerBearing,
  };
}

/** Everybody within arm's reach of a conversation, in an order all of them know. */
function circleOf(ctx: ActContext): string[] {
  if (ctx.npc.day.archetype === 'cafe_staff') return [];
  const near = ctx.neighbours.filter(
    (n) => n.distance <= CIRCLE && atEase(n) && n.seated === ctx.seated,
  );
  return near.length ? [ctx.id, ...near.map((n) => n.id)].sort() : [];
}

/** Something was funny: one laughs loudest, the others a moment later. */
function laugh(
  ctx: ActContext,
  circle: readonly string[],
): ActWish | undefined {
  const m = momentOf(circle[0]!, 'fun', ctx.clock, FUN);
  if (m.chance > FUNNY) return undefined;
  const loud = circle[Math.floor((m.chance / FUNNY) * circle.length)]!;
  const own = dice(`${ctx.id}|${m.round}`);
  const later = ctx.id === loud ? 0 : 0.45 + own * 0.8;
  // Without a `start` it runs at the pace of the person: slower for the heavier ones.
  if (ctx.clock < m.start + later || ctx.clock > m.start + later + 1)
    return undefined;
  if (ctx.seated) return { act: 'social.sitLaugh' };
  const friend = ctx.neighbours.find((n) => circle.includes(n.id))!;
  const yaw = friend.bearing;
  const eyes = eyesOf(friend.npc.position);
  if (ctx.id !== loud)
    return own < 0.5
      ? { act: 'social.giggle' }
      : { act: ctx.body === 'female' ? 'social.laughHand' : 'social.giggle' };
  if (
    own < 0.4 &&
    friend.body === ctx.body &&
    facesMe(friend) &&
    friend.distance >= CLOSE[0] &&
    friend.distance <= CLOSE[1]
  )
    return { act: 'social.slap', yaw, eyes, with: friend.id };
  return own < 0.7
    ? { act: 'social.belly', yaw, eyes: null }
    : { act: 'social.laughHand', yaw };
}

/** Somebody has the word, the others listen, each in their own way. */
function talkInTurns(
  ctx: ActContext,
  circle: readonly string[],
): ActWish | undefined {
  const m = momentOf(circle[0]!, 'word', ctx.clock, WORD);
  const speaker = circle[Math.floor(m.chance * circle.length)]!;
  const own = dice(`${ctx.id}|word|${m.round}`);
  if (speaker !== ctx.id) {
    const who = ctx.neighbours.find((n) => n.id === speaker);
    if (!who) return undefined;
    // Not everybody changes the pose with every speaker.
    const habit = dice(`${ctx.id}|pose|${Math.floor(m.round / 3)}`);
    const look = { yaw: who.bearing, eyes: eyesOf(who.npc.position) };
    return habit < 0.4
      ? { act: 'social.listen', ...look }
      : habit < 0.72
        ? { act: 'social.folded', ...look }
        : own < 0.4 && ctx.clock < m.start + 5 && ctx.clock > m.start + 3
          ? { act: 'social.nod', ...look }
          : look;
  }
  // The eyes go round the listeners.
  const others = ctx.neighbours.filter((n) => circle.includes(n.id));
  const to = others[Math.floor(ctx.clock / 3.5 + own) % others.length]!;
  const look = { yaw: others[0]!.bearing, eyes: eyesOf(to.npc.position) };
  if (own < 0.14 && ctx.clock < m.start + 1.5)
    return { act: 'social.point', yaw: look.yaw, eyes: null };
  return own < 0.55
    ? { act: 'social.explain', ...look }
    : { act: 'social.explainOne', ...look };
}

/** Who does an act of the pack `social`, and when. */
export const social: Picker = (ctx) => {
  const going = goOn(ctx);
  if (going) return going;
  const answer = answers(ctx);
  if (answer) return answer;
  if (!isLively(ctx)) return undefined;
  const circle = circleOf(ctx);
  if (ctx.seated)
    return circle.length && !ctx.last?.act?.startsWith('cafe.')
      ? laugh(ctx, circle)
      : undefined;
  const met = meet(ctx);
  if (met) return met;
  const seen = seesPlayer(ctx, circle.length === 0);
  if (seen) return seen;
  if (!circle.length) return undefined;
  return laugh(ctx, circle) ?? talkInTurns(ctx, circle);
};
