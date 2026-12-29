import { appendFileSync } from 'node:fs';
import { beforeEach, describe, expect, test } from 'vitest';
import { useConductStore } from '../../state/conduct-store';
import { CARELESS, GOOD, PERFECT, odds } from './sneak-players';
import { TEACHERS } from './teachers';

// How hard "Don't get caught" is, measured: three model players against three
// teachers, in the real game. `ODDS=200` plays more and prints the table.
const MORE = Number(process.env.ODDS ?? 0);

beforeEach(() => useConductStore.setState({ notices: 0 }));

describe('nobody gets through by luck', () => {
  test.each([
    [
      'careless',
      CARELESS,
      { khansi: [0, 0.03], achanak: [0, 0.02], radar: [0, 0.02] },
      12,
    ],
    [
      'good',
      GOOD,
      { khansi: [0.05, 0.27], achanak: [0.01, 0.16], radar: [0, 0.05] },
      60,
    ],
    [
      'near perfect',
      PERFECT,
      { khansi: [0.48, 0.74], achanak: [0.28, 0.55], radar: [0.1, 0.32] },
      60,
    ],
  ] as const)(
    '%s',
    (name, who, want, count) => {
      for (const { id } of TEACHERS) {
        const o = odds(id, who, MORE || count);
        if (MORE)
          appendFileSync(
            'reference/out/odds.txt',
            `${name} ${id} ${JSON.stringify(o)}\n`,
          );
        if (MORE) continue;
        const [low, high] = want[id as keyof typeof want];
        expect(o.won, `${name} ${id}`).toBeGreaterThanOrEqual(low);
        expect(o.won, `${name} ${id}`).toBeLessThanOrEqual(high);
      }
    },
    600_000,
  );
});
