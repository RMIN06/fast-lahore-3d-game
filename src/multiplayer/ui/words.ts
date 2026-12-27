import { MINIGAMES } from '../../minigames/registry';
import type { MiniGameId } from '../../minigames/schema';
import type { GameCard } from '../../minigames/types';
import { SHARED_GAMES, titleOf } from '../games';
import type { Member } from '../protocol';
import { NAME_LENGTH, nameSchema, PHRASE_IDS } from '../protocol';
import type { PhraseId } from '../protocol';

// Small rules of the screens, without React.

/** Anything that looks like a roll number, also as in the e-mail address: never sent as a name. */
const ROLL = /\d{2}\s*[a-z]\s*-?\s*\d{4}|[a-z]\s*\d{2}\s*-?\s*\d{4}/i;

/** The name of the profile for the room, or nothing. */
export const firstName = (displayName: string | undefined): string =>
  displayName && !ROLL.test(displayName)
    ? displayName.trim().slice(0, NAME_LENGTH).trim()
    : '';

/** Why this name cannot be used, in words. */
export function nameProblem(name: string): string | undefined {
  if (ROLL.test(name)) return 'Do not use your roll number.';
  return nameSchema.safeParse(name).success
    ? undefined
    : 'Write a name for the room first.';
}

export const PHRASE_KEYS = '1234567890-=';
const CODES = [
  ...'1234567890'.split('').map((d) => `Digit${d}`),
  'Minus',
  'Equal',
];
/** The phrase of a key, also on the number pad. */
export const phraseOf = (code: string): PhraseId | undefined =>
  PHRASE_IDS[CODES.indexOf(code.replace('Numpad', 'Digit'))];

export const inviteLink = (code: string, address: string): string =>
  new URL(`/?room=${code}`, address).href;

/** Friends are not asked what a player alone is asked. */
const FRIENDS: Partial<Record<string, string>> = {
  'cricket match': 'Two overs and three wickets each',
  'chess medium': 'Two teams, partners move in turns',
  'kites day': 'Team against team in one sky (3 minutes)',
  'streetcricket three': 'Two teams, one innings each, a friend bowls',
  'carrom two': 'Two teams at one table',
  'armwrestling medium': 'Team against team, pair by pair',
  'futsal 3v3': 'Only friends (2 x 2 minutes)',
  'futsal quick': 'Only friends, quick (2 x 45 seconds)',
  'futsal 5v5': '5 v 5, filled up with computer players',
};
export const modeLabel = (id: MiniGameId, mode: string): string =>
  FRIENDS[`${id} ${mode}`] ??
  MINIGAMES[id].modes.find((m) => m.id === mode)?.label ??
  '';

/**
 * What the start card of the game says. Friends begin at the same moment and
 * so never see that card. Not for teams: their match has its own rules and help.
 */
export function howTo(id: MiniGameId, mode: string): GameCard | undefined {
  if (SHARED_GAMES.find((g) => g.id === id)?.sides !== 'each') return undefined;
  const { card } = MINIGAMES[id];
  return typeof card === 'function' ? card(mode) : card;
}

/** Title and mode of a game that came over the line; it may be unknown here. */
export function gameWords(game: string, mode: string) {
  if (!Object.hasOwn(MINIGAMES, game)) return undefined;
  const id = game as MiniGameId;
  return {
    id,
    title: titleOf(id),
    label: modeLabel(id, mode),
  };
}

export const memberName = (
  member: Member,
  nameOf: (id: string) => string,
): string => ('bot' in member ? 'Computer player' : nameOf(member.id));
