import { rng } from '../../systems/npc';
import type { Arrow, Registration } from './courses';
import { ARROWS } from './courses';
import type { Exposure, Watcher } from './exposure';
import { BRIGHT } from './exposure';
import type { Move } from './cunning';
import { SHOE, SneakGame } from './sneak';
import type { TeacherActor } from './teacher';
import { roomContext } from './testing';

// Model players for "Don't get caught", for tests only. They play the real
// game, with the real body of the teacher, and know only what a person can hear
// and see: the marker, the shoe, the creak of the chair, a body that turns, the
// phone in their hand. Nobody looks into the plan.

type Range = readonly [number, number];
export interface Player {
  /** From a sound to the hand (s). */
  reaction: Range;
  /** Share of sounds that are missed: then only the body tells it. */
  misses: number;
  /** From the marker that writes again to the phone (s). */
  back: Range;
  /** For an arrow (s), and the share that is wrong. */
  arrow: Range;
  wrong: number;
  /** Hides at this much light, until this much is left. */
  light: number;
  dims: number;
  /** Knows that a sign without a shoe is a bluff. */
  shoe: boolean;
  /** Share of the creaks that are missed. */
  deafToCr: number;
}

/** Hides only when the face is already there. */
export const CARELESS: Player = {
  reaction: [0.7, 1.2],
  misses: 0.45,
  back: [0.2, 0.6],
  arrow: [0.6, 1.2],
  wrong: 0.15,
  light: 2,
  dims: 0,
  shoe: false,
  deafToCr: 0.7,
};
/** Somebody who has played it often and pays attention. */
export const GOOD: Player = {
  reaction: [0.3, 0.52],
  misses: 0.08,
  back: [0.35, 0.8],
  arrow: [0.45, 0.8],
  wrong: 0.05,
  light: 0.8,
  dims: 0.35,
  shoe: false,
  deafToCr: 0.12,
};
/** 220 ms, hears nearly everything and knows every rule. */
export const PERFECT: Player = {
  reaction: [0.2, 0.24],
  misses: 0.012,
  back: [0.22, 0.7],
  arrow: [0.34, 0.48],
  wrong: 0.01,
  light: 0.9,
  dims: 0.45,
  shoe: true,
  deafToCr: 0.02,
};

interface Inside {
  phase: string;
  t: number;
  left: number;
  ring: number;
  page: Registration;
  exposure: Exposure;
  cr: Watcher;
  step: Move | undefined;
  teacher: TeacherActor;
  reports: { short: string }[];
  stage: {
    fresh: Set<string>;
    frame: { updateMatrixWorld(): void };
    athletes: { update(dt: number): void }[];
  };
}
const CODE: Record<Arrow, string> = {
  up: 'ArrowUp',
  right: 'ArrowRight',
  down: 'ArrowDown',
  left: 'ArrowLeft',
};

export interface Played {
  saved: number;
  caught: number;
  won: number;
  /** Seconds that were left. */
  left: number;
  why: string[];
}

const DT = 1 / 30;

/** Plays one class to its end. */
export function playSneak(mode: string, seed: number, who: Player): Played {
  const luck = rng(seed * 7919 + 13);
  const some = ([a, b]: Range) => a + (b - a) * luck();
  const ctx = roomContext('C-1-CS1', seed);
  const game = new SneakGame(ctx, mode);
  const g = game as unknown as Inside;
  // Places, turns and eyes stay; only the joints, which nobody sees here, rest.
  const nothing = () => {};
  g.stage.frame.updateMatrixWorld = nothing;
  const moves = g.stage.athletes.map((a) => a.update.bind(a));
  const rest = (on: boolean) =>
    g.stage.athletes.forEach((a, i) => {
      a.update = on ? nothing : moves[i]!;
    });
  let now = 0,
    down = false,
    rests = false;
  // ---- what goes on in the head
  /** Until this moment the hand waits (reaction running), then hides. */
  let hideIn = Infinity,
    outIn = Infinity,
    last = '',
    lastStep: Move | undefined,
    lastCr = 'calm',
    askIn = Infinity,
    asked: unknown,
    dimming = false,
    ringIn = Infinity;
  const danger = () =>
    g.teacher.doing !== 'write' || (g.cr.state !== 'calm' && !crMissed);
  let crMissed = false;
  ctx.input.frame(now, 0);
  for (let i = 0; i < 30 * 400 && !game.result(); i += 1) {
    const { phase, teacher, cr, page, exposure } = g;
    if (rests !== (phase !== 'caught')) rest((rests = phase !== 'caught'));
    if (phase === 'class') {
      const { doing } = teacher;
      if (doing !== last || g.step !== lastStep) {
        const began = doing !== 'write' && (last === 'write' || last === '');
        if (began) hideIn = luck() < who.misses ? Infinity : some(who.reaction);
        else if (last === 'tell' && doing !== 'write' && down)
          // The sound was missed, or the hand is slow: now a body turns.
          hideIn = Math.min(hideIn, 0.12 + some(who.reaction));
        if (doing === 'write' && last !== 'write') outIn = some(who.back);
        last = doing;
        lastStep = g.step;
      }
      if (cr.state !== lastCr) {
        if (cr.state === 'creak') {
          crMissed = luck() < who.deafToCr;
          if (!crMissed) hideIn = Math.min(hideIn, some(who.reaction));
        } else if (cr.state === 'round' && crMissed && who.deafToCr < 0.5) {
          // Then the head that comes round is seen, but later.
          crMissed = false;
          hideIn = Math.min(hideIn, 0.2 + some(who.reaction));
        } else if (cr.state === 'calm') outIn = Math.min(outIn, some(who.back));
        lastCr = cr.state;
      }
      // A sign without a shoe: only a bluff.
      const bluff =
        who.shoe &&
        doing === 'tell' &&
        g.step?.do === 'tell' &&
        !g.step.honest &&
        teacher.t > SHOE + who.reaction[1];
      if (exposure.light > Math.max(who.light, BRIGHT)) dimming = true;
      if (exposure.light <= who.dims) dimming = false;
      hideIn -= DT;
      outIn -= DT;
      let want: boolean = down;
      if (down && (hideIn <= 0 || dimming)) want = false;
      else if (
        !down &&
        !dimming &&
        ((!danger() && outIn <= 0) || (bluff && cr.state === 'calm'))
      ) {
        want = true;
        hideIn = Infinity;
      }
      if (want !== down) {
        down = want;
        if (down) ctx.input.down('Space', now);
        else ctx.input.up('Space', now);
      }
      if (page.ask !== asked) {
        asked = page.ask;
        askIn = asked ? some(who.arrow) : Infinity;
      }
      askIn -= DT;
      if (page.ask && askIn <= 0) {
        askIn = Infinity;
        const right = page.ask.arrow;
        const arrow =
          luck() < who.wrong
            ? ARROWS[(ARROWS.indexOf(right) + 1) % ARROWS.length]!
            : right;
        g.stage.fresh.add(CODE[arrow]);
      }
      if (g.ring >= 0) {
        if (ringIn === Infinity) ringIn = 0.3 + some(who.reaction);
        ringIn -= DT;
        if (ringIn <= 0) {
          ctx.input.down('KeyE', now);
          ctx.input.up('KeyE', now);
        }
      } else ringIn = Infinity;
    } else {
      if (down) ctx.input.up('Space', now);
      down = false;
      last = lastCr = '';
      outIn = 0.6;
      hideIn = Infinity;
      dimming = false;
      if (phase === 'told') game.act('go');
      ctx.input.down('KeyE', now);
      ctx.input.up('KeyE', now);
    }
    // The dark scenes need no fine steps.
    const dt = phase === 'caught' ? DT * 2 : DT;
    now += dt * 1000;
    ctx.input.frame(now, dt);
    game.update(dt);
  }
  const { score } = game.result()!;
  const { left } = g;
  const why = g.reports.map((r) => r.short);
  game.dispose();
  const { saved = 0, caught = 0, won = 0 } = score as Record<string, number>;
  return { saved, caught, won, left, why };
}

export function odds(mode: string, who: Player, count: number, from = 1) {
  const why: Record<string, number> = {};
  let won = 0,
    caught = 0,
    saved = 0,
    late = 0,
    left = 0;
  for (let seed = from; seed < from + count; seed += 1) {
    const one = playSneak(mode, seed, who);
    won += one.won;
    caught += one.caught;
    saved += one.saved;
    left += one.won ? one.left : 0;
    if (!one.won && one.caught < 2) late += 1;
    for (const w of one.why) why[w] = (why[w] ?? 0) + 1;
  }
  return {
    won: won / count,
    caught: caught / count,
    saved: saved / count,
    /** The bell was faster. */
    late: late / count,
    /** Seconds left when it was won. */
    left: won ? left / won : 0,
    why,
  };
}
