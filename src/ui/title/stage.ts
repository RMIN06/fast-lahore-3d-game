import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { prefersStill } from '../motion';

// The start screen is drawn on a sheet of 1600 x 900. Pictures always fill the window
// (`--c`), words always fit into it (`--k`).

export const SHEET = { width: 1600, height: 900 } as const;

export const scales = () => {
  const x = window.innerWidth / SHEET.width,
    y = window.innerHeight / SHEET.height;
  return { words: Math.min(x, y), picture: Math.max(x, y) };
};

/** For the outer element of a page: its two scales, and the mouse from -1 to 1. */
export function useSheet<T extends HTMLElement>(): RefObject<T> {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const size = () => {
      const { words, picture } = scales();
      el.style.setProperty('--k', words.toFixed(4));
      el.style.setProperty('--c', picture.toFixed(4));
    };
    let frame = 0;
    const move = (event: PointerEvent) => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const x = (event.clientX / window.innerWidth) * 2 - 1,
          y = (event.clientY / window.innerHeight) * 2 - 1;
        el.style.setProperty('--mx', x.toFixed(3));
        el.style.setProperty('--my', y.toFixed(3));
      });
    };
    size();
    window.addEventListener('resize', size);
    if (!prefersStill()) window.addEventListener('pointermove', move);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', size);
      window.removeEventListener('pointermove', move);
    };
  }, []);
  return ref;
}
