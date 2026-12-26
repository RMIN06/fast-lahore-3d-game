import type { Member, Sides } from '../protocol';

// Who plays with whom. The leader says it; whoever he has not placed yet goes to
// the smaller team, and the computer fills up until both teams are the same size.

export type Teams = [Member[], Member[]];
export type Captains = [string | null, string | null];
/** What the leader wants, by player ids. */
export interface Plan {
  teams: [string[], string[]];
  captains: Captains;
  /** Without a place in the teams, where these are small: a court of their own. */
  spare: string[];
}

/** Everybody who joined, placed; `most` places in a team. */
export function arrange(
  joined: readonly string[],
  most: number,
  wanted?: Plan,
): Plan {
  const left = new Set(joined);
  const take = (ids: readonly string[] = []) =>
    ids.filter((id) => left.delete(id));
  const first = take(wanted?.teams[0]),
    second = take(wanted?.teams[1]);
  // Only where not everybody finds a place anyway can somebody be left out.
  const few = most * 2 < joined.length;
  const spare = few ? take(wanted?.spare) : [];
  spare.push(...first.splice(most), ...second.splice(most));
  for (const id of left) {
    const team = first.length <= second.length ? first : second;
    (team.length < most ? team : spare).push(id);
  }
  const captain = (team: string[], id: string | null | undefined) =>
    id && team.includes(id) ? id : (team[0] ?? null);
  return {
    teams: [first, second],
    captains: [
      captain(first, wanted?.captains[0]),
      captain(second, wanted?.captains[1]),
    ],
    spare,
  };
}

/** Both teams the same size, with players of the computer. */
export function filled(teams: readonly [string[], string[]]): Teams {
  const size = Math.max(1, teams[0].length, teams[1].length);
  let bot = 0;
  const fill = (team: string[]): Member[] =>
    Array.from({ length: size }, (_, i) =>
      team[i] ? { id: team[i] } : { bot: (bot += 1) },
    );
  return [fill(teams[0]), fill(teams[1])];
}

/** Those without a place play each other, or the computer when there is only one. */
export const secondCourt = (spare: readonly string[]): Teams | undefined =>
  spare.length
    ? filled([
        spare.filter((_, i) => i % 2 === 0),
        spare.filter((_, i) => i % 2 === 1),
      ])
    : undefined;

export const playersOf = (teams: readonly Member[][]): string[] =>
  teams.flat().flatMap((m) => ('id' in m ? [m.id] : []));

/** `id` is out of the match: with two teams the computer takes the place. */
export function withoutPlayer(
  teams: readonly [Member[], Member[]],
  id: string,
  sides: Sides,
): Teams {
  const bots = teams.flat().flatMap((m) => ('bot' in m ? [m.bot] : []));
  const bot = Math.max(0, ...bots) + 1;
  const out = (team: Member[]): Member[] =>
    team.flatMap((m) =>
      'id' in m && m.id === id ? (sides === 'two' ? [{ bot }] : []) : [m],
    );
  return [out(teams[0]), out(teams[1])];
}
