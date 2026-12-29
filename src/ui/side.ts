import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { prefersStill } from './motion';

// How menus come and go. There are two families: the glass cards of the campus, which
// step in a little, and the full side of the ground games, which slides over the whole
// edge. One that follows its own kind does not come in again, only its words change. A
// screen that is closed is gone for the game and the keys at once; only its picture
// still moves away.

/** The moving part itself, also inside a larger screen. */
const CARD = '.panel, .time-panel, .start-card__plate',
  FULL = '.side, .ground__side',
  SIDE = `${CARD}, ${FULL}`;
/** The part of a screen that moves: the screen itself, or one inside it. */
const partOf = (el: Element) =>
  el.matches(SIDE) ? el : el.querySelector(SIDE);
const isFull = (el: Element) => Boolean(partOf(el)?.matches(FULL));
const OUT_MS = 190,
  CARD_OUT_MS = 150;
/** What follows in the same moment belongs together (ms). */
const SAME_MS = 60;
const EASE = 'cubic-bezier(0.5, 0, 0.9, 0.5)';

/** How a screen goes: as the side it is, out to the left, down, or only paler. */
export type Way = 'side' | 'left' | 'down' | 'fade';

const known = new WeakSet<Element>();
let left: Element | undefined;
let leftAt = -Infinity;

const sideStands = (but: Element) =>
  [...document.querySelectorAll(isFull(but) ? FULL : CARD)].some(
    (el) =>
      !but.contains(el) && !el.closest('.leaving') && el.checkVisibility(),
  );

/** Only a picture from now on: nothing finds, reads or presses it. */
export function silence(el: HTMLElement) {
  for (const part of [el, ...el.querySelectorAll('*')])
    if (!part.closest('svg'))
      for (const name of ['role', 'aria-label', 'data-testid', 'id', 'name'])
        part.removeAttribute(name);
  el.setAttribute('aria-hidden', 'true');
  el.inert = true;
  el.classList.add('leaving');
}

function leave(el: HTMLElement, way: Way, scrolled: number, ms: number) {
  silence(el);
  document.body.append(el);
  el.scrollTop = scrolled;
  const run = (on: Element, to: Keyframe, easing = EASE) =>
    on.animate([{}, to], { duration: ms, easing, fill: 'forwards' });
  const card = way === 'side' && !isFull(el);
  if (card) ms = Math.min(ms, CARD_OUT_MS);
  const out: Keyframe = card
    ? { transform: 'translateX(-20px)', opacity: 0 }
    : { transform: 'translateX(-104%)' };
  const inner = way === 'side' ? el.querySelector(SIDE) : null;
  // A side inside a larger screen goes, and what is around it only gets paler.
  if (inner) run(inner, out);
  const last = inner
    ? run(el, { opacity: 0 }, 'ease-in')
    : way === 'side' || way === 'left'
      ? run(el, out)
      : run(el, {
          opacity: 0,
          ...(way === 'down' ? { translate: '0 34vh' } : {}),
        });
  const gone = () => el.remove();
  last.onfinish = gone;
  last.oncancel = gone;
}

/**
 * For the outer element of a menu. A side that follows another one does not come in
 * again (`is-swap`), and one that is followed by nothing moves out of the picture.
 */
export function useSide<T extends HTMLElement>(
  way: Way = 'side',
  ms = OUT_MS,
  given?: RefObject<T>,
): RefObject<T> {
  const own = useRef<T>(null);
  const ref = given ?? own;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!known.has(el)) {
      known.add(el);
      const follows =
        (left &&
          left !== el &&
          isFull(left) === isFull(el) &&
          performance.now() - leftAt < SAME_MS) ||
        sideStands(el);
      if (way === 'side' && follows) el.classList.add('is-swap');
    }
    return () => {
      const scrolled = el.scrollTop,
        seen = el.checkVisibility({ visibilityProperty: true });
      if (way === 'side') {
        left = el;
        leftAt = performance.now();
      }
      queueMicrotask(() => {
        // Still there: React only tries the effect twice in development.
        if (el.isConnected) return;
        if (!seen || prefersStill() || document.hidden) return;
        if (way === 'side' && sideStands(el)) return;
        leave(el, way, scrolled, ms);
      });
    };
  }, [way, ms, ref]);
  return ref;
}
