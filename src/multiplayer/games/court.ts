import type { Match, Member } from '../protocol';

// Where more friends play than a game has places, the others play on a second
// court at the same time. A game never knows of it: it gets the match of its own
// court, with the teams, captains and host of that one.

type Teams = Match['teams'];
const idsOf = (teams: Teams) =>
  teams.flat().flatMap((m: Member) => ('id' in m ? [m.id] : []));
const on = (teams: Teams | undefined, id: string | undefined) =>
  Boolean(teams && id && idsOf(teams).includes(id));

export const isIn = (match: Match, id: string | undefined) =>
  on(match.teams, id) || on(match.second, id);

/** The match as `you` play it. `here`: whose line is open. */
export function courtOf(
  match: Match,
  you: string,
  here: (id: string) => boolean,
): Match {
  const { second, picks, ...first } = match;
  const aside = second && !on(match.teams, you) && on(second, you);
  const teams = aside ? second : match.teams;
  const ids = idsOf(teams);
  const captain = (i: 0 | 1) => idsOf([teams[i], []])[0] ?? null;
  return {
    ...first,
    ...(picks && !aside ? { picks } : {}),
    teams,
    captains: aside ? [captain(0), captain(1)] : match.captains,
    host: ids.includes(match.host)
      ? match.host
      : (ids.find(here) ?? match.host),
  };
}
