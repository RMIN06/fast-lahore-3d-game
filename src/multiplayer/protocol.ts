import { z } from 'zod';
import { BODIES, HAIR_STYLES, SKIN_TONES } from '../systems/save';
import type { Avatar } from '../systems/save';
import { FIRST_COLORS } from '../systems/wardrobe';

// The words that a game and the room server say to each other. Both sides
// check what they get with these schemas; whatever does not fit is dropped.
// Nothing in here is a roll number, a department or anything of a saved game.

export const PROTOCOL = 2;

/** The leader picks one when the room is made. */
export const GROUP_SIZES = [5, 8] as const;
export type GroupSize = (typeof GROUP_SIZES)[number];

/** Letters of a room code: none that look or sound alike. */
export const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
export const CODE_LENGTH = 5;
export const codeSchema = z
  .string()
  .regex(new RegExp(`^[${CODE_LETTERS}]{${CODE_LENGTH}}$`));

export const NAME_LENGTH = 20;
export const nameSchema = z
  .string()
  .transform((s) =>
    s
      .normalize('NFC')
      .replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '')
      .replace(/\s+/g, ' ')
      .trim(),
  )
  .pipe(z.string().min(1).max(NAME_LENGTH));

/** As it goes through the room server, which knows six colours; the rest follows in a note (net/wear.ts). */
export const lookSchema = z.strictObject({
  body: z.enum(BODIES),
  skinTone: z.enum(SKIN_TONES),
  hair: z.enum(HAIR_STYLES),
  outfitColor: z.enum(FIRST_COLORS),
});
/** What the server knows of a look. */
export type LineLook = z.infer<typeof lookSchema>;
/** What a game draws: any colour, and all that is worn. */
export type PeerLook = Avatar;

/** Order matters: the number is what travels. */
export const POSE_STATES = [
  'idle',
  'walk',
  'run',
  'jump',
  'sit',
  'kick',
  'swing',
  'pray',
  // At the wheel: the place and direction are those of the vehicle.
  'bike',
  'hatch',
  'sedan',
  'van',
  'suv',
] as const;
export type PoseState = (typeof POSE_STATES)[number];

const metres = z.number().min(-2000).max(2000);
/**
 * One moment of a player: milliseconds since the sender joined, feet x y z (m),
 * the way the body faces (radians), index into POSE_STATES, and at the wheel the
 * colour of the vehicle.
 */
export const sampleSchema = z.tuple([
  z.number().int().min(0),
  metres,
  metres,
  metres,
  z.number().min(-7).max(7),
  z
    .number()
    .int()
    .min(0)
    .max(POSE_STATES.length - 1),
  z.number().int().min(0).max(0xffffff).optional(),
]);
export type Sample = z.infer<typeof sampleSchema>;

/** Samples are taken ten times a second and sent in bundles, four a second. */
export const SAMPLE_MS = 100;
export const BUNDLE_MS = 250;
export const MAX_BUNDLE = 6;

export const PHRASES = {
  salam: 'Assalam o Alaikum',
  wasalam: 'Wa Alaikum Assalam',
  come: 'Come here',
  wait: 'Wait for me',
  follow: 'Follow me',
  where: 'Where are you?',
  cafe: 'Let’s go to the cafe',
  library: 'Let’s go to the library',
  yes: 'Yes',
  no: 'No',
  thanks: 'Thank you',
  bye: 'Allah Hafiz',
} as const;
export type PhraseId = keyof typeof PHRASES;
export const PHRASE_IDS = Object.keys(PHRASES) as [PhraseId, ...PhraseId[]];

export const playerIdSchema = z.string().regex(/^p\d{1,6}$/);

/** A member of a team: a friend, or a player the computer moves. */
export const memberSchema = z.union([
  z.strictObject({ id: playerIdSchema }),
  z.strictObject({ bot: z.number().int().min(1).max(32) }),
]);
export type Member = z.infer<typeof memberSchema>;

const gameId = z.string().regex(/^[a-z0-9]{1,32}$/);
const modeId = z.string().regex(/^[a-z0-9-]{1,32}$/);

/** Two teams against each other, or everybody for the same score table. */
export const SIDES = ['two', 'each'] as const;
export type Sides = (typeof SIDES)[number];

const teams = z.tuple([z.array(memberSchema), z.array(memberSchema)]);
/** One of each team, or nobody where only the computer plays. */
const captains = z.tuple([
  playerIdSchema.nullable(),
  playerIdSchema.nullable(),
]);

/**
 * The leader proposed a game. It starts when all have answered or the time is
 * up; with two teams the leader puts them together and starts it.
 */
export const offerSchema = z.strictObject({
  id: z.number().int(),
  game: gameId,
  mode: modeId,
  sides: z.enum(SIDES),
  joined: z.array(playerIdSchema),
  declined: z.array(playerIdSchema),
  /** Places in a team. */
  most: z.number().int().min(1).max(8),
  /** As it would start now; with 'each' everybody is in the first one. */
  teams,
  captains,
  /** More friends than places: these play on a court of their own. */
  second: teams.optional(),
  /** Milliseconds left when it was sent. */
  left: z.number().int(),
});
export type Offer = z.infer<typeof offerSchema>;

/** A captain puts somebody in: from turn `from` on, when `n` of the team have played. */
const pickSchema = z.strictObject({
  team: z.union([z.literal(0), z.literal(1)]),
  role: z.enum(['bat', 'bowl', 'play']),
  from: z.number().int().min(0).max(400),
  n: z.number().int().min(0).max(400),
  who: z.number().int().min(0).max(7),
});
export type TurnPick = z.infer<typeof pickSchema>;
export const MAX_PICKS = 60;

export const matchSchema = z.strictObject({
  id: z.number().int(),
  game: gameId,
  mode: modeId,
  sides: z.enum(SIDES),
  /** Same luck for everybody. */
  seed: z.number().int().min(0),
  /** With 'each' everybody is in the first one. */
  teams,
  captains,
  second: teams.optional(),
  picks: z.array(pickSchema).max(MAX_PICKS).optional(),
  /** The player whose computer decides what is not decided by the rules. */
  host: playerIdSchema,
});
export type Match = z.infer<typeof matchSchema>;

export const peerSchema = z.strictObject({
  id: playerIdSchema,
  name: z.string(),
  look: lookSchema,
  /** Lost the connection a moment ago; the place is kept for a while. */
  away: z.boolean(),
  last: sampleSchema.optional(),
});
/** The same on the line to the server. */
export type LinePeer = z.infer<typeof peerSchema>;
export type Peer = Omit<z.infer<typeof peerSchema>, 'look'> & {
  look: PeerLook;
};

/** Game events are small; the games check them with schemas of their own. */
export const MAX_EVENT = 4096;
export const MAX_TEXT = 8192;
/** Sound of a voice: at most this many bytes in one packet. */
export const MAX_VOICE = 2048;

export const clientMessage = z.discriminatedUnion('t', [
  z.strictObject({
    t: z.literal('create'),
    v: z.literal(PROTOCOL),
    size: z.union([z.literal(5), z.literal(8)]),
    name: nameSchema,
    look: lookSchema,
  }),
  z.strictObject({
    t: z.literal('join'),
    v: z.literal(PROTOCOL),
    code: codeSchema,
    name: nameSchema,
    look: lookSchema,
    /** After a lost connection: back to the old place. */
    token: z.string().max(64).optional(),
  }),
  z.strictObject({
    t: z.literal('move'),
    s: z.array(sampleSchema).min(1).max(MAX_BUNDLE),
  }),
  z.strictObject({ t: z.literal('say'), phrase: z.enum(PHRASE_IDS) }),
  /** The leader takes somebody out of the room. */
  z.strictObject({ t: z.literal('remove'), id: playerIdSchema }),
  z.strictObject({ t: z.literal('lead'), id: playerIdSchema }),
  z.strictObject({
    t: z.literal('offer'),
    game: gameId,
    mode: modeId,
    sides: z.enum(SIDES),
    most: z.number().int().min(1).max(8),
  }),
  /** From a captain. */
  z.strictObject({
    t: z.literal('pick'),
    match: z.number().int(),
    pick: pickSchema,
  }),
  /** The leader puts the teams together. */
  z.strictObject({
    t: z.literal('teams'),
    offer: z.number().int(),
    teams: z.tuple([
      z.array(playerIdSchema).max(8),
      z.array(playerIdSchema).max(8),
    ]),
    captains,
    spare: z.array(playerIdSchema).max(8),
  }),
  /** Not the leader: he would like this game; the leader is told. */
  z.strictObject({ t: z.literal('wish'), game: gameId }),
  z.strictObject({
    t: z.literal('answer'),
    offer: z.number().int(),
    yes: z.boolean(),
  }),
  /** The leader does not wait for the others. */
  z.strictObject({ t: z.literal('begin'), offer: z.number().int() }),
  z.strictObject({
    t: z.literal('play'),
    match: z.number().int(),
    e: z.unknown(),
  }),
  /** Out of the game, still in the room. */
  z.strictObject({ t: z.literal('quit'), match: z.number().int() }),
  /** From the host or the leader: the game is over for everybody. */
  z.strictObject({ t: z.literal('done'), match: z.number().int() }),
  /** From the host of a match, every BEAT_MS: his computer is awake. */
  z.strictObject({ t: z.literal('here') }),
  z.strictObject({ t: z.literal('leave') }),
  /** From a student: this guest breaks the rules. */
  z.strictObject({ t: z.literal('report'), id: playerIdSchema }),
]);
export type ClientMessage = z.infer<typeof clientMessage>;

export const REFUSALS = {
  version: 'This page is older than the room. Reload it.',
  'no-room': 'There is no room with this code.',
  full: 'The room is full.',
  removed: 'The leader has taken you out of this room.',
  busy: 'The rooms are full at the moment. Try again later.',
  invalid: 'The room did not understand this game.',
  playing: 'A game is on. Wait until it is over.',
  guest: 'Guests cannot make a room. Join one of a friend with the code.',
  banned: 'You are banned: three students have reported you.',
  login: 'Your login has ended. Sign in again in the main menu.',
} as const;
export type Refusal = keyof typeof REFUSALS;

export const serverMessage = z.discriminatedUnion('t', [
  z.strictObject({
    t: z.literal('welcome'),
    you: playerIdSchema,
    code: codeSchema,
    size: z.union([z.literal(5), z.literal(8)]),
    token: z.string(),
    leader: playerIdSchema,
    peers: z.array(peerSchema),
    offer: offerSchema.optional(),
    match: matchSchema.optional(),
  }),
  z.strictObject({ t: z.literal('peer'), peer: peerSchema }),
  z.strictObject({
    t: z.literal('gone'),
    id: playerIdSchema,
    why: z.enum(['left', 'lost', 'removed']),
  }),
  z.strictObject({ t: z.literal('leader'), id: playerIdSchema }),
  z.strictObject({
    t: z.literal('moved'),
    id: playerIdSchema,
    s: z.array(sampleSchema).min(1).max(MAX_BUNDLE),
  }),
  z.strictObject({
    t: z.literal('said'),
    id: playerIdSchema,
    phrase: z.enum(PHRASE_IDS),
  }),
  /** To the leader: a friend would like this game. */
  z.strictObject({
    t: z.literal('wished'),
    id: playerIdSchema,
    game: gameId,
  }),
  /** Nobody else joined the offer in time: a game with friends needs friends. */
  z.strictObject({ t: z.literal('alone') }),
  /** Without `offer` the last one is off. */
  z.strictObject({ t: z.literal('offer'), offer: offerSchema.optional() }),
  /** Without `match` the game is over or was called off. */
  z.strictObject({ t: z.literal('match'), match: matchSchema.optional() }),
  z.strictObject({
    t: z.literal('play'),
    match: z.number().int(),
    from: playerIdSchema,
    e: z.unknown(),
  }),
  z.strictObject({
    t: z.literal('refused'),
    why: z.enum(Object.keys(REFUSALS) as [Refusal, ...Refusal[]]),
    /** True: the connection is closed after this. */
    end: z.boolean(),
  }),
]);
export type ServerMessage = z.infer<typeof serverMessage>;

// Voice travels as bytes on the same line. To the server: the sound alone.
// From the server: one byte with the number of the speaker (the digits of the
// player id, modulo 256; ids are given so that this is unique in a room), then the sound.
export const speakerByte = (id: string): number => Number(id.slice(1)) % 256;

/** How long an offer waits for answers, and a lost player's place is kept (ms). */
export const OFFER_MS = 60_000;
/** The same where the leader puts teams together. */
export const TEAMS_MS = 180_000;
export const AWAY_MS = 45_000;
/** How often the host of a match gives a sign of life (ms). */
export const BEAT_MS = 4000;
/** Nobody moved or spoke for this long: the room lets the player go (ms). */
export const ASLEEP_MS = 15 * 60_000;

/**
 * The login goes with the web socket as a second "protocol": a browser can send no
 * header there, and in the address it would be written into logs.
 */
export const LINE_NAME = 'fast-lahore';
/**
 * What the accounts say of a line: a student (with a sign that tells students apart, not
 * who it is), the ID of a guest, or why it stays out.
 * Undefined: nothing was asked, or the accounts did not answer.
 */
export type Who =
  `student:${string}` | `Guest-${string}` | 'banned' | 'login' | undefined;
