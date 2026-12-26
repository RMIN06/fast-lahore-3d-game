import type { Slide } from './talks';
import { shuffled } from './quiz-rules';

// Presentation day as pure rules: one number, the fear, moves everything the
// player sees and hears. The right sentence at the right slide brings it down
// step by step, a wrong one or silence brings it up. Unit tested.

export interface Nerves {
  /** 0 calm … 1 cannot speak any more. */
  fear: number;
  mistakes: number;
  /** Right sentences so far. */
  told: number;
}
export const newNerves = (): Nerves => ({ fear: 0.2, mistakes: 0, told: 0 });

/** At the end of the walk to the front. */
export const FRONT = 0.78;
/** The first deep breath, in seconds of holding the key. */
export const BREATH = 1.7;
/** Seconds to choose a sentence; the silence itself is a mistake. */
export const PATIENCE = 16;
/** Right sentences bring this much back; a wrong one costs more. */
const EASE = 0.15,
  FRIGHT = 0.19;
/** That many mistakes and the class has had enough. */
export const TOO_MANY = 4;

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** `k`: how far the walk to the front has come (0..1). */
export const walkFear = (k: number) => 0.2 + (FRONT - 0.2) * clamp(k) ** 0.8;

export function breathe(n: Nerves, dt: number, least = 0.12): void {
  if (n.fear > least) n.fear = Math.max(least, n.fear - 0.085 * dt);
}
export function sayRight(n: Nerves): void {
  n.told += 1;
  n.fear = clamp(n.fear - EASE);
}
export function sayWrong(n: Nerves): void {
  n.mistakes += 1;
  n.fear = clamp(n.fear + FRIGHT);
}
/** Nothing more comes out: the paper ball is on its way. */
export const lost = (n: Nerves) => n.fear >= 1 || n.mistakes >= TOO_MANY;

export const starsOf = (n: Nerves) =>
  lost(n) ? 0 : n.mistakes === 0 ? 3 : n.mistakes === 1 ? 2 : 1;

/** Beats a minute; 0: nobody hears it. */
export const pulse = (fear: number) => (fear < 0.24 ? 0 : 58 + fear * 92);

/**
 * The room gets long: a wider lens and a step into the picture. The front row
 * keeps its size and everything behind it runs away.
 */
export function stretch(fear: number): { fov: number; forward: number } {
  const k = clamp((fear - 0.12) / 0.88);
  return { fov: 54 + 38 * k ** 1.15, forward: 0.3 * k };
}

/** How many words the heart covers (0..1); a breath lets them come back. */
export function fogOf(fear: number, beat: number, breath: number): number {
  const base = clamp((fear - 0.3) / 0.7);
  return clamp((base * 0.55 + base * beat * 0.35) * (1 - breath * 0.9));
}

export interface Choice {
  text: string;
  right: boolean;
}
export const choicesOf = (s: Slide, random: () => number): Choice[] =>
  shuffled(
    [
      { text: s.right, right: true },
      ...s.wrong.map((text) => ({ text, right: false })),
    ],
    random,
  );

/** Chalk goes where one looks; so close to the head it hits (rad). */
export const AIM = 0.085;
