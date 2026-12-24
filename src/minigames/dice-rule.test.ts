import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { SOUNDS } from '../systems/audio-events';
import { MINIGAME_IDS } from './schema';
import { bestOf } from './world/best';

// The owner's rule (24 December 2026, docs/DECISIONS.md): no ludo and no other
// game of dice, because many scholars do not allow them.

const filesIn = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? filesIn(join(dir, e.name)) : [join(dir, e.name)],
  );

// Reads every file of the game: slow while the laptop does other things.
test('no game, text or sound with dice', { timeout: 30_000 }, () => {
  expect(MINIGAME_IDS).not.toContain('ludo');
  const texts = [
    ...filesIn('data').filter((f) => f.endsWith('.json')),
    ...filesIn('src').filter(
      (f) => /\.(tsx?|css)$/.test(f) && !f.includes('.test.'),
    ),
  ];
  for (const f of texts)
    expect(/\bludo\b/i.test(readFileSync(f, 'utf8')), f).toBe(false);
  for (const f of texts.filter((x) => x.startsWith('data')))
    expect(/\b(dice|die)\b/i.test(readFileSync(f, 'utf8')), f).toBe(false);
  expect(Object.keys(SOUNDS).join()).not.toMatch(/dice|token/);
});

test('an old best result of ludo does no harm to the others', () => {
  vi.stubGlobal('localStorage', {
    getItem: () => JSON.stringify({ ludo: 3, 'rain-easy': 41 }),
  });
  expect(bestOf('rain-easy')).toBe(41);
  vi.unstubAllGlobals();
});
