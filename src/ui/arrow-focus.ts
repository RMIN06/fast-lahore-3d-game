// Arrow keys in the phone, menus and other panels: they move the focus to the
// next button in that direction, or scroll when there is only text that way.
// `nextBox` is the rule; the rest looks at the page. Which button has the focus
// when a menu opens: first-focus.ts.

import { watchPanels } from './first-focus';

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export type Direction = 'up' | 'down' | 'left' | 'right';

const DIRECTIONS: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};
const middle = (from: number, to: number) => (from + to) / 2;

/** Index of the nearest box in a direction, or -1. Left and Right stay in the row. */
export function nextBox(
  from: Box,
  boxes: readonly Box[],
  direction: Direction,
): number {
  const sideways = direction === 'left' || direction === 'right';
  // Measured along the way we go, then across it.
  const along = (b: Box) =>
    sideways ? ([b.left, b.right] as const) : ([b.top, b.bottom] as const);
  const across = (b: Box) =>
    sideways ? ([b.top, b.bottom] as const) : ([b.left, b.right] as const);
  const back = direction === 'up' || direction === 'left';
  const [a0, a1] = along(from),
    [c0, c1] = across(from);
  let best = -1,
    bestCost = Infinity;
  boxes.forEach((box, i) => {
    const [b0, b1] = along(box),
      [d0, d1] = across(box);
    const gap = back ? a0 - b1 : b0 - a1;
    // Tilted panels make neighbours overlap a little; more is the same row.
    if (gap < -0.4 * Math.min(a1 - a0, b1 - b0)) return;
    if ((middle(b0, b1) - middle(a0, a1)) * (back ? -1 : 1) <= 0) return;
    const apart = Math.max(0, d0 - c1, c0 - d1);
    const shared = Math.min(c1, d1) - Math.max(c0, d0);
    if (sideways && shared < 0.4 * Math.min(c1 - c0, d1 - d0)) return;
    // The nearest row comes first, then the nearest place in it.
    const cost =
      Math.max(0, gap) +
      0.3 * apart +
      0.05 * Math.abs(middle(d0, d1) - middle(c0, c1));
    if (cost < bestCost) {
      best = i;
      bestCost = cost;
    }
  });
  return best;
}

/** From the last box on to the first one, and back. */
export function wrapBox(
  from: Box,
  boxes: readonly Box[],
  direction: 'up' | 'down',
): number {
  const edge =
    direction === 'down'
      ? Math.min(...boxes.map((b) => b.top)) - 1
      : Math.max(...boxes.map((b) => b.bottom)) + 1;
  // Not `{ ...from }`: a DOMRect's sides are getters, which that leaves out.
  const { left, right } = from;
  return nextBox({ left, right, top: edge, bottom: edge }, boxes, direction);
}

// ---------------------------------------------------------------- the page

const TEXT =
  'textarea, select, option, [contenteditable], input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="range"])';
const OWN = '[data-arrows="own"]';
const FOCUSABLE =
  'button, a[href], input, select, textarea, summary, [tabindex]';
/** One press on text without a button (px). */
const STEP = 80;

/** The focused element needs this key itself, so the game must not take it. */
export function keepsKey(event: KeyboardEvent): boolean {
  const { target } = event;
  if (!(target instanceof Element)) return false;
  if (target.matches(TEXT)) return true;
  return (
    event.code in DIRECTIONS &&
    (target.matches('input[type="range"]') || Boolean(target.closest(OWN)))
  );
}

/** These are the page itself; the page may scroll with them. */
const PAGES = '.screen, .panel[role="alert"]';
/** After a game: the player walks already, so it only borrows the keys. */
const RESULT = '.minigame-hud--result';
const SEAT = '.seat-menu';
/** Come by themselves in the middle of the play, maybe under a finger on Space. */
const SUDDEN = `${RESULT}, .minigame-hud__question, .class-question, .class-card, .story__talk`;
/** Everything with buttons to choose from. The later one on the page lies on top. */
const PANELS = `[role="dialog"], [role="alertdialog"], ${PAGES}, ${RESULT}, .game-menu, .ground, .minigame-hud__question, .class-question, ${SEAT}`;
/** The player walked on past this result card. */
const passed = new WeakSet<Element>();

/** The panel the arrows work in; none while the player is walking or playing. */
function openPanel(): HTMLElement | undefined {
  const open = [...document.querySelectorAll<HTMLElement>(PANELS)]
    .reverse()
    .filter(
      (el) =>
        !passed.has(el) && !el.closest('.leaving') && el.checkVisibility(),
    );
  // Back in the chair after a game its result comes first, then the next offer.
  return open.find((el) => !el.matches(SEAT)) ?? open[0];
}

/** What can be focused now. A group of radio buttons counts once. */
function stops(panel: HTMLElement): HTMLElement[] {
  const found = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) =>
      el.tabIndex >= 0 && !el.matches(':disabled') && el.checkVisibility(),
  );
  return found.filter((el) => {
    if (!(el instanceof HTMLInputElement) || el.type !== 'radio') return true;
    const group = found.filter(
      (o): o is HTMLInputElement =>
        o instanceof HTMLInputElement &&
        o.type === 'radio' &&
        o.name === el.name,
    );
    return el === (group.find((o) => o.checked) ?? group[0]);
  });
}

const scrolls = (el: Element) =>
  el.scrollHeight > el.clientHeight + 1 &&
  /auto|scroll/.test(getComputedStyle(el).overflowY);

/** "Back" stays at the lower edge while the list scrolls behind it. */
const pinned = (el: Element) => getComputedStyle(el).position === 'sticky';

/** The scrolling part of the panel an element moves with. */
function scrollerOf(el: Element, panel: Element): Element | undefined {
  if (pinned(el)) return undefined;
  for (let at: Element | null = el; at; at = at.parentElement) {
    if (scrolls(at)) return at;
    if (at === panel) return undefined;
  }
  return undefined;
}
const canScroll = (el: Element, direction: Direction) =>
  direction === 'down'
    ? el.scrollTop + el.clientHeight < el.scrollHeight - 1
    : direction === 'up' && el.scrollTop > 0;

const inside = (box: Box, view: Box): Box => ({
  left: Math.max(view.left, Math.min(view.right, box.left)),
  right: Math.max(view.left, Math.min(view.right, box.right)),
  top: Math.max(view.top, Math.min(view.bottom, box.top)),
  bottom: Math.max(view.top, Math.min(view.bottom, box.bottom)),
});
const shows = (box: Box, view: Box) => {
  const at = middle(box.top, box.bottom);
  return at > view.top && at < view.bottom;
};

/** Room for the focus ring (px). */
const RING = 14;

/** Focuses an element and scrolls its list to it, but never the page behind a menu. */
function focus(el: HTMLElement, panel: HTMLElement) {
  el.focus({ preventScroll: true });
  const view = scrollerOf(el, panel);
  if (view) {
    const box = el.getBoundingClientRect(),
      page = view.getBoundingClientRect();
    // A pinned "Back" covers the lower edge (scroll-padding in the styles).
    const covered = parseFloat(getComputedStyle(view).scrollPaddingBottom) || 0;
    // An app of the phone grows while it opens: measure it at its full size.
    const size = page.height / (view as HTMLElement).offsetHeight || 1;
    const above = (page.top - box.top) / size + RING,
      below = (box.bottom - page.bottom) / size + covered + RING;
    if (above > 0) view.scrollTop -= above;
    else if (below > 0) view.scrollTop += Math.min(below, -above);
  } else if (panel.matches(PAGES)) el.scrollIntoView({ block: 'nearest' }); // the title pages are the page
}

/** Where the arrows begin when nothing in the panel has the focus. */
function begin(
  panel: HTMLElement,
  all: HTMLElement[],
): HTMLElement | undefined {
  const start = panel.querySelector('[data-arrows="start"]');
  const visible = all.filter((el) => {
    const scroller = scrollerOf(el, panel);
    return (
      !scroller ||
      shows(el.getBoundingClientRect(), scroller.getBoundingClientRect())
    );
  });
  return (
    (start && all.find((el) => start.contains(el))) ??
    // A form begins with what still has to be filled in, not with "Start".
    visible.find((el) => el.matches('input:required:placeholder-shown')) ??
    visible.find((el) => el.matches('[role="tab"][aria-selected="true"]')) ??
    visible.find((el) => el.matches('.primary')) ??
    visible[0] ??
    all[0]
  );
}

/** Moves the focus or scrolls; false when there is nothing to do that way. */
function go(
  panel: HTMLElement,
  direction: Direction,
  repeat: boolean,
): boolean {
  const all = stops(panel);
  const now = document.activeElement as HTMLElement | null;
  const scrollers = [
    ...panel.querySelectorAll('div, section, ul, ol, form, pre'),
    panel,
  ].filter(scrolls);
  const scroll = (el: Element | undefined) => {
    if (!el || !canScroll(el, direction)) return false;
    const before = el.scrollTop;
    el.scrollTop += direction === 'down' ? STEP : -STEP;
    // The last few pixels are no step of their own.
    return Math.abs(el.scrollTop - before) > STEP / 4;
  };

  if (!now || now === panel || !panel.contains(now)) {
    const first = begin(panel, all);
    if (!first) return scroll(scrollers[0]);
    const view = scrollerOf(first, panel);
    // Only text so far (Controls, Credits): read on before the button comes.
    if (view && far(first, view, direction)) return scroll(view);
    focus(first, panel);
    return true;
  }

  const others = all.filter(
    (el) =>
      el !== now &&
      !(
        now instanceof HTMLInputElement &&
        now.type === 'radio' &&
        el instanceof HTMLInputElement &&
        el.name === now.name
      ),
  );
  const view = scrollerOf(now, panel);
  const box = now.getBoundingClientRect();
  // First in the same scrolling part, where more may be waiting out of sight …
  const near = others.filter((el) => scrollerOf(el, panel) === view);
  const next =
    near[
      nextBox(
        box,
        near.map((el) => el.getBoundingClientRect()),
        direction,
      )
    ];
  const vertical = direction === 'up' || direction === 'down';
  if (next && !view && vertical) {
    // … but a visible button of a scrolling part may be nearer still.
    const seen = others.filter((el) => near.includes(el) || inSight(el, panel));
    const boxes = seen.map((el) => el.getBoundingClientRect());
    focus(seen[nextBox(box, boxes, direction)] ?? next, panel);
    return true;
  }
  if (next) {
    if (view && vertical && far(next, view, direction) && scroll(view))
      return true;
    focus(next, panel);
    return true;
  }
  if (view && scroll(view)) return true;
  // Then out of it, to what can be seen elsewhere in the panel.
  const seen = others.filter((el) => !near.includes(el) && inSight(el, panel));
  const from = view ? inside(box, view.getBoundingClientRect()) : box;
  const boxes = seen.map((el) => el.getBoundingClientRect());
  const out = seen[nextBox(from, boxes, direction)];
  if (out) {
    focus(out, panel);
    return true;
  }
  if (!vertical) return false;
  // Into a list that way whose buttons are all out of sight: at the nearest one.
  const hidden = others
    .filter((el) => {
      const list = scrollerOf(el, panel);
      return (
        list &&
        list !== view &&
        nextBox(from, [list.getBoundingClientRect()], direction) === 0
      );
    })
    .sort((a, b) => away(a, panel) - away(b, panel))[0];
  if (hidden) {
    focus(hidden, panel);
    return true;
  }
  if (scrollers.some(scroll)) return true;
  // At the end it goes round, but not while the key is held down.
  if (repeat) return false;
  const rows = others.filter((el) => {
    const { top, bottom } = el.getBoundingClientRect();
    return bottom <= box.top || top >= box.bottom;
  });
  const round =
    rows[
      wrapBox(
        box,
        rows.map((el) => el.getBoundingClientRect()),
        direction,
      )
    ];
  if (round) focus(round, panel);
  return Boolean(round);
}

const inSight = (el: HTMLElement, panel: HTMLElement) => {
  const view = scrollerOf(el, panel);
  return (
    !view || shows(el.getBoundingClientRect(), view.getBoundingClientRect())
  );
};

/** How far an element is out of the visible part of its list (px). */
function away(el: HTMLElement, panel: HTMLElement): number {
  const box = el.getBoundingClientRect(),
    page = scrollerOf(el, panel)!.getBoundingClientRect();
  return Math.max(0, box.bottom - page.bottom, page.top - box.top);
}

/** Further out of sight than half a page: text in between would be skipped. */
function far(el: HTMLElement, view: Element, direction: Direction): boolean {
  const box = el.getBoundingClientRect(),
    page = view.getBoundingClientRect();
  const out =
    direction === 'down' ? box.bottom - page.bottom : page.top - box.top;
  return out > Math.max(160, (page.bottom - page.top) / 2);
}

const PRESSED = 'button, a[href], summary';
const WALKING = /^Key[WASD]$/;
/** A key hit for the game does not press a button that comes under it (ms). */
const SUDDEN_MS = 400;

/** Arrow keys, Enter and Space for every panel; returns the way to stop listening. */
export function listenForArrows(): () => void {
  // A key still held from walking must not run through a menu that opens.
  let held: string | undefined;
  let opened = -Infinity;
  const unwatch = watchPanels({
    selector: PANELS,
    top: openPanel,
    first: (panel) => begin(panel, stops(panel)),
    changed: () => {
      held = undefined;
      opened = performance.now();
    },
  });
  /** The key is the menu's alone: the game behind it does not hear it. */
  const take = (event: KeyboardEvent, panel: HTMLElement) => {
    event.preventDefault();
    // The apps of the phone listen for keys of their own.
    if (!panel.closest('.phone')) event.stopImmediatePropagation();
  };

  /** Enter or Space on what has the focus. */
  const press = (event: KeyboardEvent, panel: HTMLElement, space: boolean) => {
    const { target } = event;
    if (!(target instanceof HTMLElement) || !panel.contains(target)) return;
    if (
      target instanceof HTMLInputElement &&
      (target.type === 'checkbox' || target.type === 'radio')
    ) {
      // Space does this by itself.
      if (space || event.repeat) return;
      event.preventDefault();
      target.click();
      return;
    }
    if (!target.matches(PRESSED) || panel.closest('.phone')) return;
    // Space is breathing there, or a jump: the game wants it.
    if (space && panel.matches('.class-question')) return;
    // Held down it would press the first button of the next menu too.
    take(event, panel);
    if (event.repeat) return;
    if (panel.matches(SUDDEN) && performance.now() - opened < SUDDEN_MS) return;
    target.click();
  };

  const down = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const direction = DIRECTIONS[event.code];
    const enter = event.code === 'Enter' || event.code === 'NumpadEnter';
    const space = event.code === 'Space';
    const walks = WALKING.test(event.code) && !event.repeat;
    if (!direction && !enter && !space && !walks) return;
    if (event.defaultPrevented) return;
    const panel = openPanel();
    if (!panel || keepsKey(event)) return;
    const { target } = event;
    const within = target instanceof Element && panel.contains(target);
    /** The result card gives the keys back: the player walks on. */
    const walkOn = () => {
      passed.add(panel);
      if (within) (target as HTMLElement).blur();
    };
    if (walks) {
      if (panel.matches(RESULT)) walkOn();
      return;
    }
    if (enter || space) return press(event, panel, space);
    if (!direction) return;
    // A game in the phone has the arrows unless a button outside it is focused.
    if ((!within || target === panel) && panel.querySelector(OWN)) return;
    // Left and Right choose inside a group of radio buttons, as everywhere.
    if (
      within &&
      target instanceof HTMLInputElement &&
      target.type === 'radio' &&
      (direction === 'left' || direction === 'right')
    )
      return;
    if (event.repeat && held !== event.code) return take(event, panel);
    held = event.code;
    const done = go(panel, direction, event.repeat);
    if (done) return take(event, panel);
    // Forwards and backwards lead nowhere on the result card, so they walk.
    if (panel.matches(RESULT) && !event.repeat && /up|down/.test(direction))
      return walkOn();
    // The title pages may scroll as a page; in the game nothing behind moves.
    if (!panel.matches(PAGES)) take(event, panel);
  };
  const release = () => {
    held = undefined;
  };
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', release);
  window.addEventListener('blur', release);
  return () => {
    unwatch();
    window.removeEventListener('keydown', down);
    window.removeEventListener('keyup', release);
    window.removeEventListener('blur', release);
  };
}
