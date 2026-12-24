import { describe, expect, it } from 'vitest';
import { makeTeams, playersOf, withoutPlayer } from './teams';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

describe('teams', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('%i players: two equal teams', (n) => {
    for (let seed = 0; seed < 50; seed += 1) {
      const teams = makeTeams(ids(n), 'two', seed);
      expect(teams[0].length).toBe(Math.ceil(n / 2));
      expect(teams[1].length).toBe(Math.ceil(n / 2));
      expect(playersOf(teams).sort()).toEqual(ids(n));
      expect(teams[1].filter((m) => 'bot' in m)).toEqual(
        n % 2 ? [{ bot: 1 }] : [],
      );
    }
  });
  it('the seed decides, and not always the same', () => {
    expect(makeTeams(ids(8), 'two', 5)).toEqual(makeTeams(ids(8), 'two', 5));
    const all = new Set(
      ids(20).map((_, seed) => JSON.stringify(makeTeams(ids(8), 'two', seed))),
    );
    expect(all.size).toBeGreaterThan(10);
  });
  it("'each' has one team and no computer player", () => {
    expect(makeTeams(ids(3), 'each', 1)).toEqual([
      ids(3).map((id) => ({ id })),
      [],
    ]);
  });
  it('the computer takes the place of a player who leaves', () => {
    const teams = withoutPlayer([[{ id: 'p1' }], [{ bot: 1 }]], 'p1', 'two');
    expect(teams).toEqual([[{ bot: 2 }], [{ bot: 1 }]]);
    expect(
      withoutPlayer([[{ id: 'p1' }, { id: 'p2' }], []], 'p1', 'each'),
    ).toEqual([[{ id: 'p2' }], []]);
  });
});
