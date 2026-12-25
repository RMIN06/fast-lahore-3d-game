import { expect, test } from 'vitest';
import { MINIGAMES } from '../../minigames/registry';
import { SHARED_GAMES } from './index';

test('every game that friends are offered exists, with its modes, once', () => {
  for (const { id, modes } of SHARED_GAMES) {
    const known = MINIGAMES[id].modes.map((m) => m.id);
    for (const mode of modes) expect(known, `${id} ${mode}`).toContain(mode);
  }
  const ids = SHARED_GAMES.map((g) => g.id);
  expect(new Set(ids).size).toBe(ids.length);
});
test('no game is left out', () => {
  const ids: string[] = SHARED_GAMES.map((g) => g.id);
  const missing = Object.keys(MINIGAMES).filter((id) => !ids.includes(id));
  // Comes with its match.
  expect(missing).toEqual(['kites']);
});
