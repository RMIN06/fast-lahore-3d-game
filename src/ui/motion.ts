import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

/** True when the player asked their computer for less movement. */
export const prefersStill = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/**
 * Lets an object turn a little towards the mouse, like something held in the hand.
 * Sets --tilt-x and --tilt-y (-1 to 1) on the element; the styles decide how far it
 * turns. Nothing runs while the mouse rests.
 */
export function useTilt<T extends HTMLElement>(): RefObject<T> {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (prefersStill()) return;
    let frame = 0;
    const move = (event: PointerEvent) => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const x = (event.clientX / window.innerWidth) * 2 - 1;
        const y = (event.clientY / window.innerHeight) * 2 - 1;
        ref.current?.style.setProperty('--tilt-x', x.toFixed(3));
        ref.current?.style.setProperty('--tilt-y', y.toFixed(3));
      });
    };
    window.addEventListener('pointermove', move);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
    };
  }, []);
  return ref;
}
