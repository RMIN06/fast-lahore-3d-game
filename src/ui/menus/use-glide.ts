import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { prefersStill } from '../motion';

const GLIDE_MS = 170,
  EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';

/**
 * One frame for all buttons of a menu: it glides from the last one to the next.
 * Put `ref` on the box (position: relative) and an empty `<i class="glide">` as its
 * last child; buttons that are framed carry `data-glide`. The mouse takes the focus
 * along, so that keys and mouse never point at two things.
 */
export function useGlide<T extends HTMLElement>(given?: RefObject<T>) {
  const own = useRef<T>(null);
  const ref = given ?? own;
  useEffect(() => {
    const box = ref.current,
      frame = box?.querySelector<HTMLElement>(':scope > .glide');
    if (!box || !frame) return;
    const still = prefersStill();
    let at: HTMLElement | undefined;
    const put = (to: HTMLElement | undefined, glide: boolean) => {
      const was = frame.getBoundingClientRect(),
        seen = frame.classList.contains('is-on');
      at = to;
      frame.classList.toggle('is-on', Boolean(to));
      if (!to) return;
      // Measured without the size of the interface (`zoom`), as the styles count.
      const scale = box.getBoundingClientRect().width / box.offsetWidth || 1;
      const home = box.getBoundingClientRect(),
        b = to.getBoundingClientRect();
      frame.style.width = `${b.width / scale}px`;
      frame.style.height = `${b.height / scale}px`;
      frame.style.translate = `${(b.left - home.left) / scale + box.scrollLeft - box.clientLeft}px ${(b.top - home.top) / scale + box.scrollTop - box.clientTop}px`;
      frame.style.borderRadius = getComputedStyle(to).borderRadius;
      if (!glide || still || !seen || !b.width || !b.height) return;
      frame.animate(
        [
          {
            transformOrigin: '0 0',
            transform: `translate(${(was.left - b.left) / scale}px, ${(was.top - b.top) / scale}px) scale(${was.width / b.width}, ${was.height / b.height})`,
          },
          { transformOrigin: '0 0', transform: 'none' },
        ],
        { duration: GLIDE_MS, easing: EASE },
      );
    };
    const target = (e: Event) =>
      e.target instanceof Element
        ? (e.target.closest<HTMLElement>('[data-glide]') ?? undefined)
        : undefined;
    const focused = (e: Event) => put(target(e), true);
    const over = (e: PointerEvent) => {
      const to = target(e);
      if (!to || to === at || (!e.movementX && !e.movementY)) return;
      if (to.matches(':disabled')) return;
      to.focus({ preventScroll: true });
    };
    const again = () => put(at?.isConnected ? at : undefined, false);
    const sizes = new ResizeObserver(again);
    sizes.observe(box);
    box.addEventListener('focusin', focused);
    box.addEventListener('pointermove', over);
    const now = document.activeElement;
    if (now instanceof HTMLElement && box.contains(now))
      put(now.closest<HTMLElement>('[data-glide]') ?? undefined, false);
    return () => {
      sizes.disconnect();
      box.removeEventListener('focusin', focused);
      box.removeEventListener('pointermove', over);
    };
  }, [ref]);
  return ref;
}
