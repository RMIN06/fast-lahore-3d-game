import { expect, test } from 'vitest';
import {
  keyCaps,
  lostLines,
  missionTitle,
  warning,
  wonText,
} from './conduct-words';

test('the words fit the numbers', () => {
  expect(missionTitle('labdebug')).toContain('CS lab debugging');
  expect(missionTitle('night-ride')).toBe('Night ride');
  expect(lostLines({ missions: [], points: 0, bombs: 0 })).toEqual([]);
  expect(lostLines({ missions: ['a'], points: 20, bombs: 2 })).toEqual([
    '1 mission',
    '20 points',
    '2 bombs',
  ]);
  const won = 'Mission done: +1 bomb';
  expect(wonText(won, { points: 10, bombs: 1 })).toBe(won);
  expect(wonText(won, { points: 10, bombs: 0 })).toBe(
    'Mission done: +10 points',
  );
  expect(warning(1, 3)).toContain('2\u00a0more letters');
  expect(warning(2, 3)).toContain('One more letter');
  expect(warning(3, 3)).toContain('last');
  expect(keyCaps('W A S D')).toEqual(['W', 'A', 'S', 'D']);
  expect(keyCaps('Left mouse')).toEqual(['Left mouse']);
});
