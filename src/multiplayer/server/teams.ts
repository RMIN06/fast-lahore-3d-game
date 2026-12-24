import { seeded } from '../../realism/plants-lod';
import type { Member, Sides } from '../protocol';

/**
 * Who plays with whom. 'each': all in the first team. 'two': the seed deals the
 * players out; with an odd number the computer adds one player to the second team.
 */
export function makeTeams(
  joined: readonly string[],
  sides: Sides,
  seed: number,
): [Member[], Member[]] {
  if (sides === 'each') return [joined.map((id) => ({ id })), []];
  const random = seeded(seed);
  const left = [...joined];
  const teams: [Member[], Member[]] = [[], []];
  for (let i = 0; left.length; i += 1) {
    const [id] = left.splice(Math.floor(random() * left.length), 1);
    teams[i % 2 ? 1 : 0].push({ id: id! });
  }
  if (joined.length % 2) teams[1].push({ bot: 1 });
  return teams;
}

export const playersOf = (teams: readonly Member[][]): string[] =>
  teams.flat().flatMap((m) => ('id' in m ? [m.id] : []));

/** `id` is out of the match: with two teams the computer takes the place. */
export function withoutPlayer(
  teams: readonly [Member[], Member[]],
  id: string,
  sides: Sides,
): [Member[], Member[]] {
  const bots = teams.flat().flatMap((m) => ('bot' in m ? [m.bot] : []));
  const bot = Math.max(0, ...bots) + 1;
  const out = (team: Member[]): Member[] =>
    team.flatMap((m) =>
      'id' in m && m.id === id ? (sides === 'two' ? [{ bot }] : []) : [m],
    );
  return [out(teams[0]), out(teams[1])];
}
