import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useAppStore } from '../state/app-store';
import { watchKeys } from './keys-press';

// The caps light with the real keys. No page here: a few plain objects stand
// in for the caps, and an event target for the window.

interface Cap {
  dataset: Record<string, string | undefined>;
  closest: () => Cap | null;
}
const cap = (codes: string, line?: Cap): Cap => ({
  dataset: { codes },
  closest: () => line ?? null,
});
/** A bar with these caps; knows only the questions keys-press.ts asks. */
const bar = (...list: Cap[]) =>
  ({
    querySelectorAll: (ask: string) => {
      const code = /^\[data-codes~="(\w+)"\]$/.exec(ask)?.[1];
      if (code)
        return list.filter((c) => c.dataset.codes!.split(' ').includes(code));
      return ask === '[data-down]'
        ? list.filter((c) => c.dataset.down !== undefined)
        : [];
    },
  }) as unknown as HTMLElement;
const lit = (c: Cap) => c.dataset.down !== undefined;
const key = (type: 'keydown' | 'keyup', code: string, repeat = false) =>
  window.dispatchEvent(Object.assign(new Event(type), { code, repeat }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    'window',
    Object.assign(new EventTarget(), {
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
    }),
  );
});
afterEach(() => {
  useAppStore.setState({ overlay: null });
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test('a key held through the pause menu lights the new bar again', () => {
  const before = cap('KeyF');
  let stop = watchKeys(bar(before));
  key('keydown', 'KeyF');
  expect(lit(before)).toBe(true);
  stop();
  // The menu is closed and the bar is drawn anew; the hand never let go.
  const used = vi.fn(),
    told = vi.fn();
  const line = cap('');
  const after = cap('KeyF', line),
    other = cap('KeyE', line);
  stop = watchKeys(bar(after, other), { onUse: used, onKey: told });
  key('keydown', 'KeyF', true);
  expect([lit(after), lit(other)]).toEqual([true, false]);
  // It is no new press: nothing is counted and no key of the bar works twice.
  expect(used).not.toHaveBeenCalled();
  expect(told).not.toHaveBeenCalled();
  key('keyup', 'KeyF');
  vi.advanceTimersByTime(200);
  expect(lit(after)).toBe(false);
  stop();
});

test('caps that come while the key is down light as well, an arrow with its letter', () => {
  const list = [cap('KeyW')];
  const stop = watchKeys(bar(...list), { id: 'ghostrace' });
  key('keydown', 'ArrowUp');
  expect(lit(list[0]!)).toBe(true);
  // The same cap, drawn again.
  delete list[0]!.dataset.down;
  key('keydown', 'ArrowUp', true);
  expect(lit(list[0]!)).toBe(true);
  key('keyup', 'ArrowUp');
  vi.advanceTimersByTime(200);
  expect(lit(list[0]!)).toBe(false);
  stop();
});

test('keys held in the pause menu light nothing behind it', () => {
  const c = cap('KeyF');
  const stop = watchKeys(bar(c));
  useAppStore.setState({ overlay: 'pause' });
  key('keydown', 'KeyF', true);
  expect(lit(c)).toBe(false);
  useAppStore.setState({ overlay: null });
  key('keydown', 'KeyF', true);
  expect(lit(c)).toBe(true);
  stop();
});
