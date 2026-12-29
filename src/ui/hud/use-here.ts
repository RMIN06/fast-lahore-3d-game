import { useEffect, useRef, useState } from 'react';
import { useAppStore } from '../../state/app-store';
import { here, leavesIn, STAY_MS } from './presence';
import { useHudStore } from './store';

/**
 * Is this part of the HUD to be seen now? It comes when `what` changes, stays a
 * while and goes; `held` keeps it, and so does the key that calls everything back.
 * `first`: it also comes when it is first there.
 */
export function useHere(
  what: unknown,
  { held = false, stay = STAY_MS, first = false } = {},
): boolean {
  // The switch in the settings: everything stays, as if the key were held.
  const always = useAppStore((s) => s.settings.hudAlways ?? false);
  const recalled = useHudStore((s) => s.recalled) || always;
  const last = useRef(what);
  const changedAt = useRef<number | undefined>(
    first ? performance.now() : undefined,
  );
  if (!Object.is(last.current, what)) {
    last.current = what;
    changedAt.current = performance.now();
  }
  const [, again] = useState(0);
  const at = changedAt.current;
  const presence = { changedAt: at, held, recalled, stay };
  useEffect(() => {
    const left = leavesIn(
      { changedAt: at, held, recalled, stay },
      performance.now(),
    );
    if (left === undefined) return;
    const timer = window.setTimeout(() => again((n) => n + 1), left + 20);
    return () => window.clearTimeout(timer);
  }, [at, held, recalled, stay]);
  return here(presence, performance.now());
}
