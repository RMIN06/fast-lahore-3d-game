import { afterEach, expect, test, vi } from 'vitest';
import { freedOnPurpose, freeMouse, OneEsc, takeMouse } from './mouse-lock';

afterEach(() => vi.unstubAllGlobals());

test('a mouse given back on purpose is not taken for Esc, once', () => {
  const exitPointerLock = vi.fn();
  vi.stubGlobal('document', { pointerLockElement: {}, exitPointerLock });
  expect(freedOnPurpose()).toBe(false);
  freeMouse();
  expect(exitPointerLock).toHaveBeenCalledOnce();
  expect([freedOnPurpose(), freedOnPurpose()]).toEqual([true, false]);
  vi.stubGlobal('document', { pointerLockElement: null, exitPointerLock });
  freeMouse(); // nothing to give back: the next Esc counts
  expect(freedOnPurpose()).toBe(false);
});

test('one press of Esc counts once, whichever report comes first', () => {
  const esc = new OneEsc();
  expect(esc.first('mouse', 1000)).toBe(true);
  expect(esc.first('key', 1004)).toBe(false);
  expect(esc.first('key', 1200)).toBe(true); // pressed again at once
  expect(esc.first('mouse', 1202)).toBe(false);
  expect(esc.first('key', 3000)).toBe(true);
  expect(esc.first('key', 3100)).toBe(true);
});

test('a browser that refuses the mouse raises no error', async () => {
  const refuse = async () => Promise.reject(new Error('just after Esc'));
  takeMouse({ requestPointerLock: refuse } as unknown as HTMLElement);
  takeMouse({} as HTMLElement);
  await new Promise((done) => setTimeout(done));
});
