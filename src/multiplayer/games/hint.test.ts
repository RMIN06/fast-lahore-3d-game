import { expect, it } from 'vitest';
import { notesOf } from './order';
import { LOOKS_ON } from './table';

it('the way out is a key, and no note', () => {
  expect(notesOf(LOOKS_ON)).toBe('You look on');
  expect(notesOf('You are in Team A, on the near side. Esc: leave')).toBe(
    'You are in Team A, on the near side.',
  );
});
