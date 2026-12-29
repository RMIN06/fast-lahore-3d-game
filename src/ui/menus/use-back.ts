import { useEffect, useRef } from 'react';

/**
 * Esc goes one step back, before the game hears it (there it would close every menu
 * at once). Off when the menu stands over the game: then the game closes it.
 */
export function useBack(back: () => void, on = true) {
  const act = useRef(back);
  act.current = back;
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) act.current();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [on]);
}
