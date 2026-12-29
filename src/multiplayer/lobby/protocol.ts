import { z } from 'zod';
import { plain } from '../net/notes';
import { codeSchema, nameSchema } from '../protocol';

// What the lobby server and the game say to each other: who is online, one open
// chat for all, and invitations to a room. A number of its own (LOBBY), so that
// the rooms (../protocol.ts) never have to change with it. docs/LOBBY.md

export const LOBBY = 1;
export const LINE_LENGTH = 160;
/** So many lines at most are known to somebody who has just come. */
export const LINES_KEPT = 40;
/** Answered by Cloudflare itself, without waking the lobby. */
export const PING = 'ping',
  PONG = 'pong';
export const PING_MS = 45_000;
/** Nothing of a line for so long: it is dead. */
export const DEAD_MS = 200_000;
/** Bytes of the longest message of a player. */
export const MOST_LOBBY = 1400;

const personId = z.string().regex(/^[0-9a-f]{16}$/);
const lineId = z.number().int().min(0);
/** Id of a game (src/minigames/schema.ts), or 'any'. */
const looksFor = z.string().regex(/^[a-z0-9]{1,32}$/);
export const ANY_GAME = 'any';

export const lobbyMessage = z.discriminatedUnion('t', [
  /** First word of everybody. Only counted, not listed. `first`: the first time today in this browser. */
  z.strictObject({
    t: z.literal('here'),
    v: z.literal(LOBBY),
    first: z.boolean(),
  }),
  /** Listed from now on under a name the player has typed. `key`: random, only for this tab. */
  z.strictObject({
    t: z.literal('enter'),
    name: nameSchema,
    key: z.string().regex(/^[0-9a-z-]{16,64}$/),
  }),
  /** Not listed any more. */
  z.strictObject({ t: z.literal('quit') }),
  z.strictObject({
    t: z.literal('say'),
    text: z.string().max(LINE_LENGTH).transform(plain).pipe(z.string().min(1)),
  }),
  z.strictObject({ t: z.literal('report'), line: lineId }),
  /** "I look for players": a sign beside the name; without `game` it is taken down. */
  z.strictObject({ t: z.literal('look'), game: looksFor.optional() }),
  z.strictObject({
    t: z.literal('invite'),
    to: personId,
    code: codeSchema,
    game: looksFor.optional(),
  }),
  z.strictObject({ t: z.literal('answer'), to: personId, yes: z.boolean() }),
]);
export type LobbyMessage = z.infer<typeof lobbyMessage>;

const person = z.strictObject({
  id: personId,
  name: z.string(),
  /** Looks for players for this game. */
  looks: looksFor.optional(),
});
export type Person = z.infer<typeof person>;
const chatLine = z.strictObject({
  id: lineId,
  from: personId,
  name: z.string(),
  text: z.string(),
});
export type LobbyLineOfChat = z.infer<typeof chatLine>;

export const WHY = {
  version: 'The game is newer or older than the lobby. Load the page again.',
  full: 'The lobby is full. Try again later.',
  name: 'Choose another name: no links, roll numbers or bad words.',
  taken: 'Somebody here has this name. Choose another one.',
  twice: 'The lobby is open in another tab.',
  link: 'No links, e-mail addresses, telephone or roll numbers here.',
  words: 'Please say it without bad words.',
  fast: 'Not so fast. Wait a moment.',
  same: 'You have just said that.',
  silent: 'Others have reported you. You cannot write for a while.',
  away: 'This player is not here any more.',
} as const;
export type Why = keyof typeof WHY;

export const lobbyServerMessage = z.discriminatedUnion('t', [
  z.strictObject({
    t: z.literal('count'),
    now: z.number().int(),
    today: z.number().int(),
  }),
  z.strictObject({
    t: z.literal('welcome'),
    you: personId,
    people: z.array(person),
    lines: z.array(chatLine),
  }),
  z.strictObject({ t: z.literal('come'), who: person }),
  z.strictObject({ t: z.literal('gone'), id: personId }),
  z.strictObject({ t: z.literal('line'), line: chatLine }),
  /** Enough different people have reported it. */
  z.strictObject({ t: z.literal('hide'), line: lineId }),
  z.strictObject({ t: z.literal('noted') }),
  z.strictObject({
    t: z.literal('look'),
    id: personId,
    game: looksFor.optional(),
  }),
  z.strictObject({
    t: z.literal('invite'),
    from: person,
    code: codeSchema,
    game: looksFor.optional(),
  }),
  z.strictObject({ t: z.literal('answer'), from: person, yes: z.boolean() }),
  z.strictObject({
    t: z.literal('no'),
    why: z.enum(Object.keys(WHY) as [Why, ...Why[]]),
    /** The line is closed. */
    end: z.boolean().optional(),
  }),
]);
export type LobbyServerMessage = z.infer<typeof lobbyServerMessage>;
