import { guestName } from '../../account/store';
import { useAppStore } from '../../state/app-store';
import { cardOf } from '../../minigames/cards';
import { keysWithFriends } from '../../minigames/futsal/card';
import { VIEWS } from '../../minigames/futsal/control';
import { MINIGAMES } from '../../minigames/registry';
import type { MiniGameId } from '../../minigames/schema';
import type { GameCard } from '../../minigames/types';
import { titleOf } from '../games';
import { callKeys } from '../games/calls';
import { isRollNumber } from '../net/notes';
import type { Member } from '../protocol';
import { NAME_LENGTH, nameSchema, PHRASE_IDS } from '../protocol';
import type { PhraseId } from '../protocol';

// Small rules of the screens, without React.

/** The name of the profile for the room, or nothing. */
export const firstName = (displayName: string | undefined): string =>
  displayName && !isRollNumber(displayName)
    ? displayName.trim().slice(0, NAME_LENGTH).trim()
    : '';

/** Your name in the room; it stays the same until the page is closed. */
export const me: { name?: string } = {};
/** A guest is called by his ID, and nobody else is called so (nameProblem). */
export const nameAtFirst = (): string =>
  guestName() ??
  me.name ??
  firstName(useAppStore.getState().profile?.displayName);

/** Why this name cannot be used, in words. */
export function nameProblem(name: string): string | undefined {
  if (isRollNumber(name)) return 'Do not use your roll number.';
  if (/^\s*guest/i.test(name) && name !== guestName())
    return 'Only guests are called so. Choose another name.';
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
  'futsal 3v3': 'Only friends',
  'futsal quick': 'Quick',
  'futsal 5v5': '5 v 5',
};
export const modeLabel = (id: MiniGameId, mode: string): string =>
  FRIENDS[`${id} ${mode}`] ??
  MINIGAMES[id].modes.find((m) => m.id === mode)?.label ??
  '';

/** Keys of the game for one that friends do not have: nothing is taken back, nobody helps. */
const NOT_HERE: Partial<Record<string, readonly string[]>> = {
  chess: ['H', 'U'],
  carrom: ['H', 'U'],
};
/** The aim of the game and its keys, for the start screen with friends. `view`: the option of that row. */
export function howTo(
  id: MiniGameId,
  mode: string,
  view = 0,
): GameCard | undefined {
  const card = cardOf(MINIGAMES[id], mode);
  // The card itself follows the last match that ran here.
  if (card && id === 'futsal')
    return {
      ...card,
      keys: [...keysWithFriends(VIEWS[view] ?? 'side'), ...callKeys(id)],
    };
  if (card && id === 'cricket')
    return { ...card, keys: [...card.keys, ...callKeys(id)] };
  const not = NOT_HERE[id];
  return card && not
    ? { ...card, keys: card.keys.filter(([key]) => !not.includes(key)) }
    : card;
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
