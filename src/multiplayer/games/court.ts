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

type Score = Readonly<Record<string, number>>;
/**
 * The result of two teams from your own side: only so the card after the game
 * knows whether you have won. Who looked on has neither won nor lost.
 */
export function ownScore(
  score: Score,
  match: Pick<Match, 'teams' | 'sides'> | undefined,
  you: string | undefined,
): Score {
  if (match?.sides !== 'two') return score;
  const { a, b, you: own, them, ...rest } = score;
  const team = match.teams.findIndex((t) => on([t, []], you));
  if (team < 0) return rest;
  if (own !== undefined && them !== undefined) return score;
  if (a === undefined || b === undefined) return score;
  return { you: team ? b : a, them: team ? a : b, ...rest };
}
