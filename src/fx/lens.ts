import { useAppStore } from '../state/app-store';

// What the lens of a film camera adds, on "high" and "ultra" only (src/realism/lens-pass.ts draws
// it): moving things smear, and what is not in focus is soft. A game or a film asks for it here;
// on other levels, or when the player does not want it, nothing happens.

export const lens = {
  /** 0..1: how long the shutter stays open. Falls back to 0 by itself when nobody asks again. */
  motion: 0,
  /** Things nearer than this move along with the camera and stay sharp (m). */
  keep: 6,
  /** Metres to what is sharp; 0: everything is. */
  focus: 0,
  /** 0..1: how soft the rest gets. */
  soft: 0,
};

const asked = { motion: 0, soft: 0 };

let still: MediaQueryList | undefined;
/** The player, or the settings of the computer, want no smeared picture. */
export function mayBlur(): boolean {
  if (useAppStore.getState().settings.motionBlur === false) return false;
  still ??= globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  return !still?.matches;
}

/** Call it in every picture that should smear. `keep`: nearer things stay sharp. */
export function smear(strength: number, keep = 6): void {
  if (!mayBlur()) return;
  asked.motion = Math.max(0, Math.min(1, strength));
  lens.keep = keep;
}

/** Call it in every picture with a soft background: metres to what is sharp. */
export function focusOn(metres: number, soft = 0.6): void {
  if (!mayBlur()) return;
  lens.focus = Math.max(0.3, metres);
  asked.soft = Math.max(0, Math.min(1, soft));
}

/** Once a picture: glides to what was asked for, or back to a plain picture. */
export function stepLens(dt: number): void {
  const k = 1 - Math.exp(-dt * 7);
  lens.motion += (asked.motion - lens.motion) * k;
  lens.soft += (asked.soft - lens.soft) * k;
  if (lens.motion < 0.01) lens.motion = 0;
  if (lens.soft < 0.01) lens.soft = lens.focus = 0;
  asked.motion = asked.soft = 0;
}
