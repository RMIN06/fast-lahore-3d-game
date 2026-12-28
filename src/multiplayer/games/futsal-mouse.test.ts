import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { SharedContext } from '../contract';
import { MouseAsk } from './futsal-mouse';

const requestPointerLock = vi.fn(() => Promise.resolve());
const page = Object.assign(new EventTarget(), {
  pointerLockElement: null as unknown,
});
const room = (more: Partial<SharedContext> = {}) =>
  ({ renderer: { domElement: { requestPointerLock } }, ...more }) as never;
const press = (code: string, more = {}, type = 'keydown') =>
  page.dispatchEvent(Object.assign(new Event(type), { code, ...more }));

beforeEach(() => {
  vi.stubGlobal('document', page);
  vi.stubGlobal('Element', class {});
  page.pointerLockElement = null;
  requestPointerLock.mockClear();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

test('who has no mouse when the match starts gets it with his next key', () => {
  const ask = new MouseAsk(room());
  expect(ask.missing).toBe(true);
  // Leaving, writing and other panels do not take it.
  for (const code of ['Escape', 'Enter', 'KeyT', 'Tab']) press(code);
  press('KeyW', { ctrlKey: true });
  expect(requestPointerLock).not.toHaveBeenCalled();
  press('KeyW');
  expect(requestPointerLock).toHaveBeenCalledTimes(1);
  page.pointerLockElement = {};
  expect(ask.missing).toBe(false);
  press('KeyA');
  expect(requestPointerLock).toHaveBeenCalledTimes(1);
  page.pointerLockElement = null;
  ask.dispose();
  press('KeyW');
  expect(requestPointerLock).toHaveBeenCalledTimes(1);
});

test('the browser refuses the first key: holding it or letting it go asks again', () => {
  const ask = new MouseAsk(room());
  press('KeyW');
  press('KeyW', { repeat: true });
  press('KeyW', {}, 'keyup');
  expect(requestPointerLock).toHaveBeenCalledTimes(3);
  page.pointerLockElement = {};
  press('KeyW', {}, 'keyup');
  expect(requestPointerLock).toHaveBeenCalledTimes(3);
  page.pointerLockElement = null;
  ask.dispose();
  press('KeyW', {}, 'keyup');
  expect(requestPointerLock).toHaveBeenCalledTimes(3);
});

test('who watches keeps his mouse', () => {
  const ask = new MouseAsk(room({ watching: true }));
  press('KeyW');
  expect(ask.missing).toBe(false);
  expect(requestPointerLock).not.toHaveBeenCalled();
});
