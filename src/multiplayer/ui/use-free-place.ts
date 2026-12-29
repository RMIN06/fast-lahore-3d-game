import { useLayoutEffect } from 'react';
import type { RefObject } from 'react';
import { freePlace, isFreePlace } from './free-place';
import type { Box, Size, Spot } from './free-place';

/** Everything that says something during a game. What fills the picture is no sign. */
const SIGNS = [
  '.friends-side > :not(.talk)',
  '.minigame-hud',
  '.board-panel',
  '.class-hud > *',
  '.world-hud > *',
  '.tv > :not(.tv-big)',
  '.keys-bar',
  '.conduct',
  // The words of the clock: what holds them has no height.
  '.hud-time',
  '.hud-heading',
  '.hud-location',
  '.hud-task',
  '.mini-map',
  ".panel[role='dialog']",
].join();
const FILLS = 0.6;
/** Signs come and go by themselves; while something is said, look this often (ms). */
const LOOK = 250;
/** The wide form, for places at the upper or lower edge (px before the zoom). */
const WIDE = 330;

function taken(screen: Size): Box[] {
  const boxes: Box[] = [];
  for (const el of document.querySelectorAll<HTMLElement>(SIGNS)) {
    const r = el.getBoundingClientRect();
    const area = r.width * r.height;
    if (
      area > 0 &&
      area < FILLS * screen.width * screen.height &&
      el.checkVisibility({ visibilityProperty: true })
    )
      boxes.push(r);
  }
  return boxes;
}

/**
 * The games outside have a box of their own at the left edge, as high as what it says.
 * Its lower edge is given to friends.css as `--plate`: the row begins under it.
 */
export function usePlate(
  ref: RefObject<HTMLElement | null>,
  on: boolean,
): void {
  useLayoutEffect(() => {
    const side = ref.current;
    if (!on || !side) return;
    let last = 0;
    const look = () => {
      const plate = document.querySelector('.world-plate');
      const ui =
        parseFloat(getComputedStyle(side).getPropertyValue('--ui')) || 1;
      const under = plate
        ? Math.ceil(plate.getBoundingClientRect().bottom / ui)
        : 0;
      if (under === last) return;
      last = under;
      side.style.setProperty('--plate', `${under}px`);
    };
    look();
    const timer = window.setInterval(look, LOOK);
    return () => {
      window.clearInterval(timer);
      side.style.removeProperty('--plate');
    };
  }, [ref, on]);
}

/**
 * During a game the talk stands where nothing else is. It stays there while that is
 * so, and looks for its own row again when it was closed or `what` begins anew.
 */
export function useFreePlace(
  ref: RefObject<HTMLElement | null>,
  on: boolean,
  what: string,
): void {
  useLayoutEffect(() => {
    const el = ref.current;
    const side = el?.parentElement;
    if (!on || !el || !side?.matches('.friends-side')) return;
    let spot: Spot | undefined;
    const put = () => {
      const row = side.getBoundingClientRect();
      // Behind the start screen of the game there is nothing to place.
      if (!row.width) return;
      const screen = { width: innerWidth, height: innerHeight };
      const ui = parseFloat(getComputedStyle(el).getPropertyValue('--ui')) || 1;
      const boxes = taken(screen);
      const seen = (): Size => {
        const { width, height } = el.getBoundingClientRect();
        return { width, height };
      };
      if (spot && isFreePlace(spot, seen(), boxes, screen)) return;
      let under = row.top;
      for (const other of side.children)
        if (other !== el) {
          const r = other.getBoundingClientRect();
          if (r.height > 0) under = Math.max(under, r.bottom + 7 * ui);
        }
      el.style.position = 'fixed';
      const sizes = [row.width / ui, WIDE].map((width) => {
        el.style.width = `${width}px`;
        return seen();
      });
      spot = freePlace({ left: row.left, top: under }, sizes, boxes, screen);
      el.style.left = `${spot.left / ui}px`;
      el.style.top = `${spot.top / ui}px`;
      el.style.width = `${spot.width / ui}px`;
    };
    put();
    const timer = window.setInterval(put, LOOK);
    // Its own row may be narrower or wider now.
    const again = () => {
      spot = undefined;
      put();
    };
    window.addEventListener('resize', again);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('resize', again);
      for (const name of ['position', 'left', 'top', 'width'])
        el.style.removeProperty(name);
    };
  }, [ref, on, what]);
}
