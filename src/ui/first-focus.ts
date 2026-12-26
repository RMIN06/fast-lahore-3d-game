import './first-focus.css';

// A menu can be used with the keys from the moment it opens: its first button
// gets the focus and a ring, without a click before. One observer does it for
// every panel, so a new menu needs nothing of its own.

export interface Panels {
  /** Every panel there is; the last one on the page lies on top. */
  selector: string;
  /** The panel on top now. */
  top(): HTMLElement | undefined;
  /** What gets the focus when it opens. */
  first(panel: HTMLElement): HTMLElement | undefined;
  /** Another panel is on top, or none. */
  changed(panel: HTMLElement | undefined): void;
}

/** Shown with the ring even after a click, when the browser would leave it out. */
const RING = 'data-menu-ring';
/** Fields somebody may be typing in: they keep the focus. */
const TYPING =
  'textarea, select, [contenteditable], input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="range"])';
/** The phone has a start of its own, and its games own the keys. */
const PHONE = '.phone';

/** Gives every panel that opens its first focus; returns the way to stop. */
export function watchPanels(panels: Panels): () => void {
  const { selector } = panels;
  let now: HTMLElement | undefined;
  /** What had the focus in this panel last. */
  let had: HTMLElement | undefined;
  /** Back from the settings the focus is on "Settings" again. */
  const left = new WeakMap<HTMLElement, HTMLElement>();

  const look = () => {
    const panel = panels.top();
    if (panel !== now) {
      if (now && had) left.set(now, had);
      now = panel;
      had = panel && left.get(panel);
      panels.changed(panel);
    } else if (had?.isConnected) return; // clicked away: that is the player's wish
    if (!panel || panel.closest(PHONE)) return;
    // It takes the focus itself, for keys of its own: the film of a tutorial.
    if (panel.hasAttribute('tabindex')) return;
    const active = document.activeElement;
    if (active?.matches(TYPING)) return;
    if (active && active !== panel && panel.contains(active)) {
      // The panel below still has it when one closes; a panel on top is inside.
      if (active.closest(selector) === panel) {
        had = active as HTMLElement;
        return;
      }
    }
    const again = had?.isConnected && !had.matches(':disabled');
    const el = again ? had : panels.first(panel);
    if (!el) return;
    el.focus({ preventScroll: true });
    if (document.activeElement !== el) return;
    el.setAttribute(RING, '');
    had = el;
  };

  const holds = (nodes: NodeList) =>
    [...nodes].some(
      (n) =>
        n instanceof Element &&
        (n.matches(selector) || n.querySelector(selector)),
    );
  // The numbers of a running game change ten times a second: those records end here.
  const observer = new MutationObserver((records) => {
    if (
      records.some(
        (r) =>
          r.attributeName === 'role' ||
          (r.target as Element).closest(selector) ||
          holds(r.addedNodes) ||
          holds(r.removedNodes),
      )
    )
      look();
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['disabled', 'role'],
  });
  const moved = (event: FocusEvent) => {
    const el = event.target;
    if (el instanceof HTMLElement && el.closest(selector) === now) had = el;
  };
  const gone = (event: FocusEvent) =>
    (event.target as Element).removeAttribute?.(RING);
  document.addEventListener('focusin', moved);
  document.addEventListener('focusout', gone);
  look();
  return () => {
    observer.disconnect();
    document.removeEventListener('focusin', moved);
    document.removeEventListener('focusout', gone);
  };
}
