import { expect, test } from 'vitest';
import { Held, letterOf } from './arrow-keys';

test('arrows light the letters where they do the same', () => {
  expect(letterOf('ghostrace', 'ArrowUp')).toBe('KeyW');
  expect(letterOf('kites', 'ArrowRight')).toBe('KeyD');
  expect(letterOf('ghostrace', 'KeyW')).toBeUndefined();
});

test('"Arrow keys turn": Left and Right are no side steps', () => {
  expect(letterOf('ghostrace', 'ArrowLeft', true)).toBeUndefined();
  expect(letterOf('ghostrace', 'ArrowRight', true)).toBeUndefined();
  expect(letterOf('ghostrace', 'ArrowDown', true)).toBe('KeyS');
});

test('not where the arrows aim or choose', () => {
  expect(letterOf('carrom', 'ArrowLeft')).toBeUndefined();
  expect(letterOf('carrom', 'ArrowUp')).toBe('KeyW');
  expect(letterOf('chairush', 'ArrowUp')).toBeUndefined();
  expect(letterOf('radio', 'ArrowDown')).toBeUndefined();
});

test('a letter stays down until both keys are let go', () => {
  const held = new Held();
  expect(held.down('ArrowUp', 'KeyW')).toEqual(['ArrowUp', 'KeyW']);
  expect(held.down('ArrowUp', 'KeyW')).toEqual([]);
  expect(held.down('KeyW')).toEqual([]);
  expect(held.up('ArrowUp')).toEqual(['ArrowUp']);
  expect(held.up('KeyW')).toEqual(['KeyW']);
  expect(held.up('KeyW')).toEqual([]);
  held.down('KeyW');
  held.down('ArrowUp', 'KeyW');
  expect(held.up('KeyW')).toEqual([]);
  expect(held.up('ArrowUp')).toEqual(['ArrowUp', 'KeyW']);
});
