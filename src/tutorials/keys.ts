import { useAppStore } from '../state/app-store';
import { keepsKey } from '../ui/arrow-focus';
import { useTutorialStore } from './store';

// The keys of the tutorials. This listener is made when the game loads, so it is
// the first one that hears a key: while a tutorial is open nothing else gets any
// (not the game, not the menu under it). Letting go of a key still goes through,
// or a key that was held before would hang.

/** The open tutorial. */
let player: ((event: KeyboardEvent) => void) | undefined;
/** Buttons "Watch tutorial" that can be seen; the last one answers to T. */
const offers: (() => void)[] = [];

const isOpen = () => useTutorialStore.getState().open !== undefined;

if (typeof window !== 'undefined') {
  window.addEventListener(
    'keydown',
    (event) => {
      if (isOpen()) {
        event.stopImmediatePropagation();
        if (event.ctrlKey || event.altKey || event.metaKey) return;
        player?.(event);
        return;
      }
      const show = offers[offers.length - 1];
      if (
        !show ||
        event.code !== 'KeyT' ||
        event.repeat ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        keepsKey(event) ||
        useAppStore.getState().overlay
      )
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      show();
    },
    true,
  );
  for (const kind of ['mousedown', 'pointerdown', 'wheel', 'contextmenu'])
    window.addEventListener(
      kind,
      (event) => {
        if (isOpen()) event.stopImmediatePropagation();
      },
      { capture: true, passive: true },
    );
}

/** The player listens; returns the way to stop. */
export function listenAsPlayer(on: (event: KeyboardEvent) => void): () => void {
  player = on;
  return () => {
    if (player === on) player = undefined;
  };
}
/** A button answers to T while it can be seen. */
export function offerTutorial(show: () => void): () => void {
  offers.push(show);
  return () => {
    offers.splice(offers.indexOf(show), 1);
  };
}
