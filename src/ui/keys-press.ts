// Lights the drawn keys while the real ones are down. It only listens (in the
// capture phase, and never stops an event) and writes `data-down` on the caps
// itself, so that a press does not draw the interface again.

import type { MiniGameId } from '../minigames/schema';
import { useAppStore } from '../state/app-store';
import { useMiniGameStore } from '../state/minigame-store';
import { Held, letterOf } from './arrow-keys';

const SHORTEST = 130;
const HELD = 280;
const MOVES_EVERY = 1200;

export interface Watch {
  /** The game: in most of them the arrows light W A S D. */
  id?: MiniGameId;
  /** A line of the bar was used: its caps were down (long enough, if it says hold). */
  onUse?: (line: HTMLElement) => void;
  onKey?: (code: string, event: KeyboardEvent) => void;
}

/**
 * Caps carry `data-codes`; a cap that means letting go carries `data-up`. A line
 * is the nearest element with `data-line`; `data-hold` on it wants a longer press.
 */
export function watchKeys(root: HTMLElement, { id, onUse, onKey }: Watch = {}) {
  const hands = new Held();
  const down = new Map<string, number>();
  const timers = new Set<number>();
  let buttons = 0,
    moved = 0;
  const later = (run: () => void, ms: number) => {
    const timer = window.setTimeout(() => {
      timers.delete(timer);
      run();
    }, ms);
    timers.add(timer);
  };
  const caps = (code: string, name = 'data-codes') =>
    root.querySelectorAll<HTMLElement>(`[${name}~="${code}"]`);
  const flash = (cap: HTMLElement, ms: number) => {
    cap.dataset.down = '';
    later(() => delete cap.dataset.down, ms);
  };
  const lineOf = (cap: HTMLElement) => cap.closest<HTMLElement>('[data-line]');
  /** "F + Shift" is used when both are down. */
  const whole = (line: HTMLElement) =>
    !line.dataset.pair ||
    [...line.querySelectorAll<HTMLElement>('[data-codes]')].every((c) =>
      c.dataset.codes!.split(' ').some((code) => down.has(code)),
    );

  const press = (code: string) => {
    if (down.has(code)) return;
    down.set(code, performance.now());
    for (const cap of caps(code)) {
      cap.dataset.down = '';
      const line = lineOf(cap);
      if (line && line.dataset.hold === undefined && whole(line)) onUse?.(line);
    }
  };
  const release = (code: string) => {
    const since = down.get(code);
    if (since === undefined) return;
    down.delete(code);
    const held = performance.now() - since;
    for (const cap of caps(code)) {
      const line = lineOf(cap);
      if (line?.dataset.hold !== undefined && held > HELD) onUse?.(line);
      later(
        () => {
          const codes = cap.dataset.codes?.split(' ') ?? [];
          if (!codes.some((c) => down.has(c))) delete cap.dataset.down;
        },
        Math.max(0, SHORTEST - held),
      );
    }
    if (held > HELD)
      for (const cap of caps(code, 'data-up')) {
        flash(cap, 320);
        const line = lineOf(cap);
        if (line) onUse?.(line);
      }
  };
  const clear = () => {
    down.clear();
    hands.clear();
    buttons = 0;
    for (const cap of root.querySelectorAll<HTMLElement>('[data-down]'))
      delete cap.dataset.down;
  };
  // A second button while the first is down comes as a move.
  const pointer = (e: PointerEvent) => {
    if (e.buttons !== buttons) {
      for (const [bit, code] of [
        [1, 'Mouse0'],
        [2, 'Mouse2'],
      ] as const)
        if ((e.buttons ^ buttons) & bit)
          (e.buttons & bit ? press : release)(code);
      buttons = e.buttons;
    }
    if (e.type !== 'pointermove' || e.timeStamp - moved < MOVES_EVERY) return;
    if (Math.abs(e.movementX) + Math.abs(e.movementY) < 3) return;
    moved = e.timeStamp;
    once('Move');
  };
  const once = (code: string) => {
    for (const cap of caps(code)) {
      flash(cap, 260);
      const line = lineOf(cap);
      if (line) onUse?.(line);
    }
  };
  let rolled = 0;
  const wheel = (e: WheelEvent) => {
    if (e.timeStamp - rolled < 300) return;
    rolled = e.timeStamp;
    once('Wheel');
  };
  /** A key that was down before these caps were drawn: lit, but not a new press. */
  const relight = (code: string) => {
    if (!down.has(code)) down.set(code, performance.now());
    for (const cap of caps(code))
      if (cap.dataset.down === undefined) cap.dataset.down = '';
  };
  const keydown = (e: KeyboardEvent) => {
    // As in PlayerRig: they turn only where the player walks freely.
    const turns =
      (useMiniGameStore.getState().active?.freeMovement ?? true) &&
      (useAppStore.getState().settings.arrowKeysTurn ?? false);
    const letter = id && letterOf(id, e.code, turns);
    if (e.repeat) {
      // The pause menu has its own keys.
      if (useAppStore.getState().overlay) return;
      hands.down(e.code, letter);
      relight(e.code);
      if (letter) relight(letter);
      return;
    }
    onKey?.(e.code, e);
    hands.down(e.code, letter).forEach(press);
  };
  const keyup = (e: KeyboardEvent) => hands.up(e.code).forEach(release);

  const quiet = { capture: true, passive: true };
  window.addEventListener('keydown', keydown, true);
  window.addEventListener('keyup', keyup, quiet);
  for (const type of ['pointerdown', 'pointerup', 'pointermove'] as const)
    window.addEventListener(type, pointer, quiet);
  window.addEventListener('wheel', wheel, quiet);
  window.addEventListener('blur', clear);
  return () => {
    window.removeEventListener('keydown', keydown, true);
    window.removeEventListener('keyup', keyup, quiet);
    for (const type of ['pointerdown', 'pointerup', 'pointermove'] as const)
      window.removeEventListener(type, pointer, quiet);
    window.removeEventListener('wheel', wheel, quiet);
    window.removeEventListener('blur', clear);
    for (const timer of timers) window.clearTimeout(timer);
  };
}
