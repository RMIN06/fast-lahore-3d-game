import type { ChatLine } from '../side';

// Rules of the typed talk between friends, without React.

/**
 * I, as in "I say". T is taken: it opens the clock on foot and at the wheel, and
 * the tutorial on every start screen; Enter plays in some games.
 */
export const CHAT_KEY = 'KeyI';
export const CHAT_LETTER = 'I';

/** Games in which a key of the friends is a key of the game. */
const TAKEN: Partial<Record<string, readonly string[]>> = {
  // I and O give back change there.
  chairush: ['KeyI', 'KeyO'],
  // O offers a draw.
  chess: ['KeyO'],
};
/** The key is free in this game; without a game it always is. */
export const isFree = (code: string, game: string | undefined): boolean =>
  !(game && TAKEN[game]?.includes(code));

/** How long a line can be read without opening the talk (ms). */
export const LINE_MS = 8000;
const LAST = 4;
/** While it is open the whole talk is there and can be scrolled. */
export function linesShown(
  chat: readonly ChatLine[],
  muted: Readonly<Record<string, boolean>>,
  now: number,
  open: boolean,
): ChatLine[] {
  const heard = chat.filter((l) => !muted[l.from]);
  return open
    ? heard
    : heard.filter((l) => Math.max(now, l.at) - l.at < LINE_MS).slice(-LAST);
}

/** What a key does while the line is open. Everything else is a letter in it. */
export const typingKey = (e: {
  code: string;
  isComposing: boolean;
}): 'send' | 'close' | 'stay' | undefined =>
  e.isComposing
    ? undefined
    : e.code === 'Enter' || e.code === 'NumpadEnter'
      ? 'send'
      : e.code === 'Escape'
        ? 'close'
        : e.code === 'Tab'
          ? 'stay'
          : undefined;
