import { z } from 'zod';
import { readKept, writeKept } from '../systems/keep';

// The mouse wheel brings the camera nearer or takes it farther away: behind the
// player, behind a vehicle, at a table and in the games that lead the camera
// themselves. Every one remembers its own. 1 is the usual view, more is farther.

/** Nearest and farthest. */
const LIMITS = {
  walk: [0.5, 2.2],
  drive: [0.65, 2],
  board: [0.42, 1.7],
  game: [0.68, 1.5],
} as const;
/** Games whose camera takes a lens: it never leaves its place, so it meets no wall. */
export const LENS_GAMES: ReadonlySet<string> = new Set([
  'cricket',
  'futsal',
  'basketball',
  'badminton',
  'tabletennis',
  'streetcricket',
  'armwrestling',
  'parkingpuzzle',
]);
/** One notch of the wheel, and half of the way is gone after (s). */
const NOTCH = 1.1,
  HALF = 0.07;
/** Never wider than this from top to bottom (degrees). */
export const WIDEST = 86;

const limits = (key: string): readonly [number, number] =>
  key in LIMITS ? LIMITS[key as keyof typeof LIMITS] : LIMITS.game;
const schema = z.record(z.string(), z.number().min(0.1).max(10));

interface One {
  goal: number;
  now: number;
}
const all = new Map<string, One>();
let kept: Record<string, number> | undefined;
let later: ReturnType<typeof setTimeout> | undefined;

function one(key: string): One {
  let it = all.get(key);
  if (!it) {
    kept ??= readKept('zoom', schema, {});
    const [least, most] = limits(key);
    const goal = Math.min(most, Math.max(least, kept[key] ?? 1));
    it = { goal, now: goal };
    all.set(key, it);
  }
  return it;
}
/** Where it goes. */
export const zoomGoal = (key: string): number => one(key).goal;

/** So many notches: positive is farther away. */
export function zoomBy(key: string, notches: number): number {
  const it = one(key),
    [least, most] = limits(key);
  it.goal = Math.min(most, Math.max(least, it.goal * NOTCH ** notches));
  // Back near the usual view it is exactly the usual view.
  if (Math.abs(it.goal - 1) < 0.035) it.goal = 1;
  clearTimeout(later);
  later = setTimeout(() => {
    kept = { ...kept, [key]: it.goal };
    writeKept('zoom', kept);
  }, 400);
  return it.goal;
}
/** For this picture: softly on the way there. */
export function zoomStep(key: string, dt: number): number {
  const it = one(key);
  if (it.now === it.goal) return it.goal;
  it.now += (it.goal - it.now) * (1 - Math.exp((-Math.LN2 * dt) / HALF));
  if (Math.abs(it.now - it.goal) < 0.001) it.now = it.goal;
  return it.now;
}
/** For tests: nothing is remembered. */
export function forgetZoom(): void {
  all.clear();
  kept = undefined;
  clearTimeout(later);
}

/** What `camera.zoom` becomes for a lens of `fov` degrees. */
export function lensOf(zoom: number, fov: number): number {
  const half = Math.tan((fov * Math.PI) / 360),
    wide = Math.tan((WIDEST * Math.PI) / 360);
  return 1 / Math.max(0.1, Math.min(zoom, Math.max(1, wide / half)));
}

/** Notches of one event: a mouse gives big steps, a touchpad many small ones. */
export function notchesOf(e: { deltaY: number; deltaMode: number }): number {
  const px = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 100 : 1);
  return Math.max(-2, Math.min(2, px / 100));
}

/** The wheel over a list or a dialog scrolls that. */
export function scrolls(target: EventTarget | null): boolean {
  for (
    let at = target instanceof Element ? target : null;
    at && at !== document.body;
    at = at.parentElement
  ) {
    if (at.matches('dialog, [role="dialog"], input, select, textarea'))
      return true;
    if (
      at.scrollHeight > at.clientHeight + 1 &&
      /auto|scroll/.test(getComputedStyle(at).overflowY)
    )
      return true;
  }
  return false;
}
