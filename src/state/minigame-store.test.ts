import { expect, test } from 'vitest';
import { gameInput, useMiniGameStore } from './minigame-store';

test('a number typed before Esc does not answer the menu', () => {
  gameInput.setContext('minigame');
  gameInput.down('Digit3');
  gameInput.up('Digit3');
  useMiniGameStore.getState().openMenu();
  expect(useMiniGameStore.getState().menu).toBe(true);
  expect(gameInput.consume('choice3')).toBe(false);
  gameInput.down('Digit3');
  expect(gameInput.consume('choice3')).toBe(true);
  useMiniGameStore.getState().closeMenu();
  gameInput.setContext('explore');
});
