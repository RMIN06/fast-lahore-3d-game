import { expect, test } from 'vitest';
import { INPUT_MAP, InputState, resolveInput } from './input-map';

test('explore layer matches the GAMEPLAY_SPEC control table', () => {
  expect(resolveInput('explore', 'KeyW')).toBe('moveForward');
  expect(resolveInput('explore', 'ShiftLeft')).toBe('sprint');
  expect(resolveInput('explore', 'Space')).toBe('jump');
  expect(resolveInput('explore', 'KeyV')).toBe('toggleCamera');
  expect(resolveInput('explore', 'KeyE')).toBe('interact');
  expect(resolveInput('explore', 'Escape')).toBe('pause');
  expect(resolveInput('explore', 'Digit1')).toBeUndefined();
});

test('layers are separate: digits choose in dialogue, mouse acts in mini-games', () => {
  expect(resolveInput('dialogue', 'Digit3')).toBe('choice3');
  expect(resolveInput('dialogue', 'KeyW')).toBeUndefined();
  expect(resolveInput('minigame', 'Mouse0')).toBe('primary');
  expect(resolveInput('explore', 'Mouse0')).toBeUndefined();
});

test('every layer can always pause / exit with Escape', () => {
  for (const layer of Object.values(INPUT_MAP))
    expect(layer.Escape).toBe('pause');
});

test('held actions give movement axes; presses are edge-triggered', () => {
  const input = new InputState();
  input.down('KeyW');
  input.down('KeyD');
  expect(input.axes()).toEqual({ forward: 1, right: 1 });
  input.down('KeyS');
  expect(input.axes().forward).toBe(0);
  input.down('KeyV');
  input.down('KeyV'); // key repeat must not toggle twice
  expect(input.consume('toggleCamera')).toBe(true);
  expect(input.consume('toggleCamera')).toBe(false);
  input.up('KeyW');
  input.up('KeyS');
  expect(input.axes().forward).toBe(0);
});

test('releasing one of two keys bound to the same action keeps it held', () => {
  const input = new InputState();
  input.down('ShiftLeft');
  input.down('ShiftRight');
  input.up('ShiftLeft');
  expect(input.isHeld('sprint')).toBe(true);
  input.up('ShiftRight');
  expect(input.isHeld('sprint')).toBe(false);
});

test('changing context clears held keys so nothing leaks between layers', () => {
  const input = new InputState();
  input.down('KeyW');
  input.setContext('dialogue');
  expect(input.isHeld('moveForward')).toBe(false);
  expect(input.down('KeyW')).toBeUndefined();
});

test('arrow keys do the same as W A S D, on campus and in mini-games', () => {
  const pairs = [
    ['ArrowUp', 'KeyW'],
    ['ArrowDown', 'KeyS'],
    ['ArrowLeft', 'KeyA'],
    ['ArrowRight', 'KeyD'],
  ] as const;
  for (const layer of ['explore', 'minigame'] as const)
    for (const [arrow, letter] of pairs)
      expect(resolveInput(layer, arrow)).toBe(resolveInput(layer, letter));
  expect(resolveInput('menu', 'ArrowUp')).toBeUndefined();
  expect(resolveInput('dialogue', 'ArrowUp')).toBeUndefined();
});

test('letters and arrows mix: letting one go keeps walking', () => {
  const input = new InputState();
  input.down('KeyW');
  input.down('ArrowUp');
  input.down('ShiftLeft');
  input.up('KeyW');
  expect(input.axes().forward).toBe(1);
  expect(input.isHeld('sprint')).toBe(true);
  input.down('KeyD');
  expect(input.axes()).toEqual({ forward: 1, right: 1 });
  input.up('ArrowUp');
  expect(input.axes()).toEqual({ forward: 0, right: 1 });
  input.clear(); // the window lost the focus
  expect(input.axes()).toEqual({ forward: 0, right: 0 });
});

test('"Arrow keys turn": Left and Right turn, A and D still step sideways', () => {
  const input = new InputState();
  input.down('ArrowLeft');
  expect(input.axes().right).toBe(-1);
  expect(input.turn()).toBe(0);
  input.arrowsTurn = true; // also for a key that is already down
  expect(input.axes().right).toBe(0);
  expect(input.turn()).toBe(1);
  input.down('ArrowRight');
  expect(input.turn()).toBe(0);
  input.up('ArrowLeft');
  expect(input.turn()).toBe(-1);
  input.down('KeyA');
  input.down('ArrowUp');
  expect(input.axes()).toEqual({ forward: 1, right: -1 });
  input.setContext('menu');
  expect(input.down('ArrowLeft')).toBeUndefined();
});
