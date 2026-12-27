import { describe, expect, it } from 'vitest';
import { led, moved, planOf } from '../ui/plan';
import {
  arrange,
  filled,
  playersOf,
  secondCourt,
  withoutPlayer,
} from './teams';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

describe('teams', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('%i friends: two equal teams', (n) => {
    const teams = filled(arrange(ids(n), 8).teams);
    expect(teams[0]).toHaveLength(Math.ceil(n / 2));
    expect(teams[1]).toHaveLength(Math.ceil(n / 2));
    expect(playersOf(teams).sort()).toEqual(ids(n));
  });
  it('the leader decides, and newcomers go to the smaller team', () => {
    let plan = arrange(ids(3), 8);
    plan = moved(plan, 'p1', 1, 8);
    plan = moved(plan, 'p3', 1, 8);
    plan = led(plan, 'p3');
    plan = arrange(ids(5), 8, plan);
    expect(plan).toEqual({
      teams: [
        ['p4', 'p5'],
        ['p2', 'p1', 'p3'],
      ],
      captains: ['p4', 'p3'],
      spare: [],
    });
    expect(filled(plan.teams)[0]).toEqual([
      { id: 'p4' },
      { id: 'p5' },
      { bot: 1 },
    ]);
    // Somebody who has left is not a captain any more.
    expect(arrange(['p1', 'p2'], 8, plan).captains).toEqual([null, 'p2']);
  });
  it('five friends in a game for four: the leader says who plays beside', () => {
    let plan = arrange(ids(5), 2);
    expect(plan.spare).toEqual(['p5']);
    expect(secondCourt(plan.spare)).toEqual([[{ id: 'p5' }], [{ bot: 1 }]]);
    plan = arrange(ids(5), 2, moved(plan, 'p5', 0, 2));
    expect(plan.teams[0]).toEqual(['p1', 'p5']);
    expect(plan.spare).toEqual(['p3']);
    const offer = {
      teams: filled(plan.teams),
      captains: plan.captains,
      second: secondCourt(plan.spare)!,
    };
    expect(planOf(offer)).toEqual(plan);
    // With four nobody has to stay beside.
    expect(arrange(ids(4), 2, plan).spare).toEqual([]);
  });
  it('the pairs beside stay as they are when the leader changes the rest', () => {
    const plan = { ...arrange(ids(8), 2), spare: ids(8).slice(4) };
    const second = secondCourt(plan.spare)!;
    expect(
      planOf({ teams: [[], []], captains: [null, null], second }).spare,
    ).toEqual(plan.spare);
  });
  it('the computer takes the place of a player who leaves', () => {
    const teams = withoutPlayer([[{ id: 'p1' }], [{ bot: 1 }]], 'p1', 'two');
    expect(teams).toEqual([[{ bot: 2 }], [{ bot: 1 }]]);
    expect(
      withoutPlayer([[{ id: 'p1' }, { id: 'p2' }], []], 'p1', 'each'),
    ).toEqual([[{ id: 'p2' }], []]);
  });
});
