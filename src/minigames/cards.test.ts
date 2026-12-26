import { describe, expect, it } from 'vitest';
import { rowsOf } from '../ui/keys-parse';
import { cardOf } from './cards';
import { MINIGAMES } from './registry';

// Nobody has to guess the keys: every game says them before it starts.

/** Their first screen is their own and has the keys (minigames/world/flow.ts). */
const OWN_SCREEN = new Set(['photohunt', 'fogfriend', 'ghostrace', 'kites']);

describe('the controls before a game', () => {
  it.each(Object.values(MINIGAMES).map((def) => [def.id, def] as const))(
    '%s',
    (id, def) => {
      if (OWN_SCREEN.has(id)) {
        expect(def.card).toBeUndefined();
        return;
      }
      for (const mode of [...def.modes.map((m) => m.id), 'ask']) {
        const card = cardOf(def, mode);
        expect(card?.goal.length, mode).toBeGreaterThan(10);
        expect(card!.keys.length, mode).toBeGreaterThan(0);
        for (const { id: key, does, caps } of rowsOf(card!.keys)) {
          expect(does, key).not.toBe('');
          expect(caps.length, key).toBeGreaterThan(0);
        }
      }
    },
  );
});
