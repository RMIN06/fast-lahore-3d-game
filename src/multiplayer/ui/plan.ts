import type { Offer } from '../protocol';
import { playersOf } from '../server/teams';
import type { Plan } from '../server/teams';

// What the leader does with the teams of an offer, without React.

export type Place = 0 | 1 | 'spare';

/** The teams on the screen, as the leader sends them. */
export function planOf({
  teams,
  captains,
  second,
}: Pick<Offer, 'teams' | 'captains' | 'second'>): Plan {
  const [a, b] = second ?? [[], []];
  return {
    teams: [playersOf([teams[0]]), playersOf([teams[1]])],
    captains,
    // In turns, as they were dealt: then the pairs of that court stay.
    spare: playersOf([a.flatMap((m, i) => (b[i] ? [m, b[i]] : [m]))]),
  };
}

/** Puts a friend somewhere else; in a full team he changes places with the last one. */
export function moved(plan: Plan, id: string, to: Place, most: number): Plan {
  const lists = {
    0: [...plan.teams[0]],
    1: [...plan.teams[1]],
    spare: [...plan.spare],
  };
  const from = ([0, 1, 'spare'] as const).find((p) => lists[p].includes(id));
  if (from === undefined || from === to) return plan;
  lists[from] = lists[from].filter((other) => other !== id);
  if (to !== 'spare' && lists[to].length >= most)
    lists[from].push(lists[to].pop()!);
  lists[to].push(id);
  return { ...plan, teams: [lists[0], lists[1]], spare: lists.spare };
}

export function led(plan: Plan, id: string): Plan {
  const captains: Plan['captains'] = [...plan.captains];
  captains[plan.teams[0].includes(id) ? 0 : 1] = id;
  return { ...plan, captains };
}
