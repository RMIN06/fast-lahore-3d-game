import { z } from 'zod';
import { hash } from './npc';

// The first minutes of a new student: walk, say salam to somebody close by, play
// one quick game, and know the phone. Pure rules; src/state/first-steps-store.ts
// holds where the player is in them.

export type Step = 'walk' | 'meet' | 'play' | 'phone' | 'done';
export const STEPS: readonly Step[] = ['walk', 'meet', 'play', 'phone', 'done'];

/** What the player has done since the start. */
export interface Seen {
  /** Metres walked, and how far the view was turned (rad). */
  walked: number;
  turned: number;
  talked: boolean;
  /** Played a game, or did not want to. */
  played: boolean;
  phone: boolean;
}

const WALKED = 3,
  TURNED = 0.2,
  /** This far one can walk only by knowing how. */
  WALKED_ON = 8;

/** The step after this one, or the same. The goal never holds anybody up. */
export function nextStep(step: Step, seen: Seen): Step {
  if (step === 'done' || seen.phone) return 'done';
  if (seen.played) return 'phone';
  if (step === 'phone' || step === 'play') return step;
  if (seen.talked) return 'play';
  const walks =
    (seen.walked >= WALKED && seen.turned >= TURNED) ||
    seen.walked >= WALKED_ON;
  return walks ? 'meet' : step;
}

/** The student who invites stands this far off (m). */
export const GUIDE_FROM = 4,
  GUIDE_TO = 30;

/** Who invites the player: of the same gender, rather somebody who stands, the nearest. */
export function chooseGuide(
  people: readonly {
    id: string;
    x: number;
    z: number;
    woman: boolean;
    standing: boolean;
  }[],
  from: { x: number; z: number },
  woman: boolean,
): string | undefined {
  let best: { id: string; rank: number } | undefined;
  for (const p of people) {
    const d = Math.hypot(p.x - from.x, p.z - from.z);
    if (p.woman !== woman || d < GUIDE_FROM || d > GUIDE_TO) continue;
    const rank = d + (p.standing ? 0 : GUIDE_TO);
    if (!best || rank < best.rank) best = { id: p.id, rank };
  }
  return best?.id;
}

/** The keys of each step, a few at a time. */
export const HINTS: Record<Step, readonly (readonly [string, string])[]> = {
  walk: [
    ['W A S D', 'walk'],
    ['Mouse', 'click, then look around'],
    ['Shift', 'run'],
  ],
  meet: [['E', 'say salam when you are close']],
  play: [['Y', 'play']],
  phone: [
    ['P', 'your phone: games, tasks, friends'],
    ['M', 'map'],
    ['Esc', 'menu and all keys'],
  ],
  done: [],
};

/** The first game: short, played with the mouse alone, and men play with men, women with women. */
export const firstGame = (woman: boolean) =>
  woman
    ? ({
        id: 'armwrestling',
        mode: 'easy',
        ask: 'Quick arm wrestling? Best of three.',
      } as const)
    : ({
        id: 'streetcricket',
        mode: 'three',
        ask: 'Street cricket? Three quick rounds.',
      } as const);

/** Is the goal still ahead: nobody else asks or greets meanwhile. */
export const isLearning = (step: Step): boolean =>
  step === 'walk' || step === 'meet' || step === 'play';

/** Invented first names. */
const MEN = ['Bilal', 'Hamza', 'Usman', 'Saad', 'Zain', 'Umer', 'Talha'],
  WOMEN = ['Hira', 'Maryam', 'Zainab', 'Sana', 'Iqra', 'Noor', 'Amna'];
export const nameOf = (id: string, woman: boolean): string => {
  const names = woman ? WOMEN : MEN;
  return names[hash(`name:${id}`) % names.length]!;
};

/** Kept in this browser: the first steps come once. */
export const firstStepsSchema = z.object({ done: z.boolean() });
