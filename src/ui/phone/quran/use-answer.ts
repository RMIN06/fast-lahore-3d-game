import { useCallback, useEffect, useState } from 'react';
import fontFile from './font/amiri-quran.woff';

/** An answer that is on its way, here, or did not come. */
export type Answer<T> =
  { state: 'wait' } | { state: 'here'; value: T } | { state: 'failed' };

/** Asks again when `key` changes or on `again()`. An old answer never replaces a newer one. */
export function useAnswer<T>(
  key: string,
  ask: () => Promise<T>,
): { answer: Answer<T>; again: () => void } {
  const [kept, setKept] = useState<{ key: string; answer: Answer<T> }>();
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let live = true;
    setKept({ key, answer: { state: 'wait' } });
    ask().then(
      (value) => {
        if (live) setKept({ key, answer: { state: 'here', value } });
      },
      () => {
        if (live) setKept({ key, answer: { state: 'failed' } });
      },
    );
    return () => {
      live = false;
    };
    // `ask` is a new function each time; `key` says what it asks for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, turn]);
  return {
    answer: kept?.key === key ? kept.answer : { state: 'wait' },
    again: useCallback(() => setTurn((t) => t + 1), []),
  };
}

/** The typeface when it came with a second request. */
let second: FontFace | undefined;

/**
 * The Arabic typeface; a text in a stand-in could lose its marks, so the apps wait for
 * it. The browser asks only once for a typeface of the style sheet, so after a failed
 * download it is asked for here.
 */
export const arabicFont = async () => {
  // The failed one stays in the browser's list and would be reported again and again.
  if (second && document.fonts.has(second)) return;
  const wanted = () => document.fonts.load('24px "Amiri Quran"', '\u0628');
  const faces = await wanted().catch(() => []);
  if (faces.some((f) => f.status === 'loaded')) return;
  const again = new FontFace('Amiri Quran', `url(${fontFile})`);
  await again.load();
  document.fonts.add(again);
  second = again;
};
