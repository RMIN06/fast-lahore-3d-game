import { useLayoutEffect } from 'react';
import type { RefObject } from 'react';
import { prefersStill } from '../motion';
import { silence } from '../side';
import { archPath, between, openArch, pictureIn } from './arch';
import type { Rect } from './arch';

/** The arch of the menu that was in front last, and when: the next page opens out of it. */
const last: { rect?: Rect; at: number } = { at: -Infinity };
export const rememberArch = (el: Element | null) => {
  const box = el?.getBoundingClientRect();
  if (!box?.width) return;
  last.rect = { x: box.x, y: box.y, w: box.width, h: box.height };
  last.at = performance.now();
};
const JUST_NOW_MS = 400;
export const archJustLeft = () =>
  performance.now() - last.at < JUST_NOW_MS ? last.rect : undefined;

/** Any key or click ends a movement at once; the page under it answers already. */
function skippable(end: () => void): () => void {
  const key = (event: Event) => {
    if (!(event instanceof KeyboardEvent && event.repeat)) end();
  };
  window.addEventListener('keydown', key, true);
  window.addEventListener('pointerdown', key, true);
  return () => {
    window.removeEventListener('keydown', key, true);
    window.removeEventListener('pointerdown', key, true);
  };
}

/** Opens (or closes) the arch over an element; returns the way to end it early. */
export function travel(
  el: HTMLElement,
  arch: Rect,
  way: 'open' | 'close',
  ms: number,
  done?: () => void,
): () => void {
  const screen = { w: window.innerWidth, h: window.innerHeight };
  const wide = openArch(screen.w, screen.h);
  let frame = 0,
    began: number | undefined,
    over = false;
  const show = (k: number) => {
    const rect = between(arch, wide, k),
      { s, x, y } = pictureIn(rect, screen);
    el.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
    el.style.clipPath = `path('${archPath({
      x: (rect.x - x) / s,
      y: (rect.y - y) / s,
      w: rect.w / s,
      h: rect.h / s,
    })}')`;
  };
  const end = () => {
    if (over) return;
    over = true;
    cancelAnimationFrame(frame);
    stop();
    el.style.removeProperty('transform');
    el.style.removeProperty('clip-path');
    el.style.removeProperty('transform-origin');
    done?.();
  };
  const stop = skippable(end);
  const step = (now: number) => {
    began ??= now;
    const t = Math.min(1, (now - began) / ms);
    // Off quickly, and a clear stop at the end.
    const eased = way === 'open' ? t * t * (3 - 2 * t) : 1 - (1 - t) ** 3;
    show(way === 'open' ? eased : 1 - eased);
    if (t < 1) frame = requestAnimationFrame(step);
    else end();
  };
  el.style.transformOrigin = '0 0';
  show(way === 'open' ? 0 : 1);
  frame = requestAnimationFrame(step);
  return end;
}

/** A page that comes out of the arch of the menu grows until one stands in it. */
export function useArrival(ref: RefObject<HTMLElement>, ms = 620) {
  useLayoutEffect(() => {
    const arch = archJustLeft(),
      el = ref.current;
    if (!arch || !el || prefersStill()) return;
    return travel(el, arch, 'open', ms);
  }, [ref, ms]);
}

/**
 * The picture of a page that is closed plays its last movement over (or under) the next
 * one. For the game, the keys and the screen reader it is gone at once.
 */
export function useFarewell(
  ref: RefObject<HTMLElement>,
  /** Class of the movement; without it the page is simply gone. */
  name: string | undefined,
  ms: number,
  /** Instead of the styles of `name`: moves it itself and says when it is over. */
  play?: (el: HTMLElement, gone: () => void) => void,
) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !name) return;
    return () => {
      const seen = el.checkVisibility({ visibilityProperty: true });
      queueMicrotask(() => {
        // Still there: React only tries the effect twice in development.
        if (el.isConnected || !seen || prefersStill() || document.hidden)
          return;
        silence(el);
        el.classList.add('going', name);
        document.body.append(el);
        for (const video of el.querySelectorAll('video'))
          void video.play().catch(() => undefined);
        const gone = () => {
          clearTimeout(timer);
          stop();
          el.remove();
        };
        const timer = setTimeout(gone, ms);
        const stop = skippable(gone);
        play?.(el, gone);
      });
    };
  }, [ref, name, ms, play]);
}
