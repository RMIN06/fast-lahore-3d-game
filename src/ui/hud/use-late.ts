import { useEffect, useState } from 'react';

/** The stamp of a DC notice hits the letter after this long (ms): ConductHud.tsx. */
export const STAMP_MS = 760;

/** `value`, but a rise arrives `ms` late: the stamp has to hit first. A fall is at once. */
export function useLateRise(value: number, ms = STAMP_MS): number {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (value <= shown) {
      if (value !== shown) setShown(value);
      return;
    }
    const timer = window.setTimeout(() => setShown(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, shown, ms]);
  return Math.min(value, shown);
}
