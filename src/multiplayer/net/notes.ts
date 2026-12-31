import { z } from 'zod';
import { hexColour, wearSchema } from '../../systems/wardrobe';
import { matchSchema, MAX_VOICE, playerIdSchema } from '../protocol';

// Small words between all in a room, also those who are not in the match: chat,
// what the leader has set, who is ready, who plays alone, and a game for those
// who only watch. They travel on the line of the voices, which the room server
// hands to everybody as bytes, so it needs no change for a new kind of note.
// A voice has 1 to 6 in its third byte, a note 0: a page that does not know
// notes drops them.
//   number of the note, number of the part, 0, how many parts, words (UTF-8)

const HEAD = 4;
const PART = MAX_VOICE - HEAD;
const MOST_PARTS = 6;
export const MAX_NOTE = PART * MOST_PARTS;

export const CHAT_LENGTH = 200;
export const TEAM_NAME_LENGTH = 12;
/** One line of plain words: no control signs, no line breaks. */
export const plain = (text: string) =>
  text
    .normalize('NFC')
    .replace(/[\p{C}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const ROLL = /\d{2}\s*[a-z]\s*-?\s*\d{4}|[a-z]\s*\d{2}\s*-?\s*\d{4}/i;
/** Anything that looks like a roll number, also as in the e-mail address: never sent as a name. */
export const isRollNumber = (text: string) => ROLL.test(text);
const words = (most: number) =>
  z
    .string()
    .max(most * 4)
    .transform((s) => plain(s).slice(0, most).trim())
    .pipe(z.string().min(1));

/** More than any game has on its start screen. */
export const MOST_ROWS = 24;
/** More than any game has places for, the computer's players too. */
const MOST_PLAYERS = 32;
const soloMatch = matchSchema.refine(
  (m) => [...m.teams, ...(m.second ?? [])].flat().length <= MOST_PLAYERS,
);

/** What the leader has chosen for the whole match: row of the start screen → option. */
export const settingsSchema = z.strictObject({
  rows: z
    .record(z.string().regex(/^[a-z]{1,16}$/), z.number().int().min(0).max(30))
    .refine((rows) => Object.keys(rows).length <= MOST_ROWS),
  names: z.tuple([words(TEAM_NAME_LENGTH), words(TEAM_NAME_LENGTH)]),
});
export type Settings = z.infer<typeof settingsSchema>;

/** No vehicle gives anybody more speed than this (m/s). */
export const MOST_PUSH = 20;
/** Vehicles in one note, at most. */
export const MOST_CARS = 12;
/** A parking place: the same on every computer. */
const parking = z.string().regex(/^(yard|cellar):\d{1,4}$/);
const metres = z.number().min(-2000).max(2000);
/** Within a vehicle (m), or an angle (rad). */
const small = z.number().min(-7).max(7);
const FIGHT_ACTS = [
  'fight.ready',
  'fight.jab',
  'fight.cross',
  'fight.kick',
  'fight.warn',
  'fight.dodgeL',
  'fight.dodgeR',
  'fight.dodgeB',
  'fight.hit',
  'fight.stagger',
  'fight.hands',
  'fight.stepback',
  'fight.down',
  'fight.stop',
] as const;
export type FightAct = (typeof FIGHT_ACTS)[number];
/** '': nothing any more. */
const fightAct = z.enum([...FIGHT_ACTS, '']);
const seconds = z.number().min(0).max(60);
/** Lookers-on in one note, at most. */
export const MOST_LOOKERS = 12;
const somebody = z.tuple([
  z.string().regex(/^[a-z0-9:_-]{1,64}$/i),
  metres,
  metres,
  metres,
  small,
  z.enum(['idle', 'walk', 'run']),
  fightAct,
  seconds,
]);
const id = z.number().int();
export const noteSchema = z.discriminatedUnion('k', [
  /** From the leader or the host: the settings of this offer or match (the ids are the same). */
  z.strictObject({ k: z.literal('set'), id, s: settingsSchema }),
  /** Not ready yet, because he looks at the tutorial or not. */
  z.strictObject({ k: z.literal('film'), id, on: z.boolean() }),
  z.strictObject({ k: z.literal('chat'), n: id, text: words(CHAT_LENGTH) }),
  /** He plays alone and may be watched; without `match` it is over. */
  z.strictObject({
    k: z.literal('solo'),
    match: soloMatch.optional(),
    s: settingsSchema.optional(),
  }),
  /**
   * From the driver: his vehicle has run into this friend there, who is thrown up
   * a little (scene/toss.ts). Speeds in m/s, `seed` 0..1.
   */
  z.strictObject({
    k: z.literal('toss'),
    to: playerIdSchema,
    x: z.number().min(-2000).max(2000),
    z: z.number().min(-2000).max(2000),
    vx: z.number().min(-MOST_PUSH).max(MOST_PUSH),
    vz: z.number().min(-MOST_PUSH).max(MOST_PUSH),
    seed: z.number().min(0).max(1),
  }),
  /** All he wears, in his own colours (net/wear.ts). */
  z.strictObject({ k: z.literal('wear'), color: hexColour, wear: wearSchema }),
  /**
   * again.ts, new on 30 December 2026: he watches this match and wants to come in;
   * he wants one more after it; from the leader: the next one follows at once.
   */
  z.strictObject({ k: z.literal('join'), id }),
  z.strictObject({ k: z.literal('more'), id }),
  z.strictObject({ k: z.literal('next'), id }),
  /** again.ts, new on 31 December 2026: from the leader, the teams of the next match. */
  z.strictObject({
    k: z.literal('teams'),
    id,
    t: z.tuple([
      z.array(playerIdSchema).max(8),
      z.array(playerIdSchema).max(8),
    ]),
  }),
  /**
   * scene/wrecks.ts, new on 30 December 2026: vehicles that are bent, burn or are
   * burnt out; those that were pushed (`r`: they rest there); one that is whole at
   * its place again; and a crash of the one he drives.
   */
  z.strictObject({
    k: z.literal('car'),
    v: z
      .array(
        z.strictObject({
          id: z.union([parking, z.literal('')]),
          mine: z.boolean(),
          damage: z.number().min(0).max(100),
          dents: z
            .array(z.tuple([small, small, z.number().min(0).max(1), small]))
            .max(4),
          panes: z.string().regex(/^[012]{4}$/),
          state: z.union([
            z.literal(0),
            z.literal(1),
            z.literal(2),
            z.literal(3),
          ]),
          boom: z.boolean(),
        }),
      )
      .max(MOST_CARS),
  }),
  z.strictObject({
    k: z.literal('stand'),
    v: z
      .array(z.tuple([parking, metres, metres, metres, small, small]))
      .max(MOST_CARS),
    r: z.boolean(),
  }),
  /**
   * scene/harm.ts, of the same day: his health; what his body does in a fight
   * (seconds into it); and who of the campus fights with him: id, place, the way he
   * looks, how he moves, his act.
   */
  z.strictObject({
    k: z.literal('well'),
    h: z.number().int().min(0).max(100),
    down: z.boolean(),
  }),
  z.strictObject({ k: z.literal('act'), a: fightAct, t: seconds }),
  z.strictObject({ k: z.literal('bout'), v: z.array(somebody).max(4) }),
  /** … and who stands round it and looks on. */
  z.strictObject({
    k: z.literal('look'),
    v: z.array(somebody).max(MOST_LOOKERS),
  }),
  /** His fist or foot has met this friend, whose page says what it does. */
  z.strictObject({
    k: z.literal('hit'),
    to: playerIdSchema,
    b: z.enum(['punch', 'kick']),
  }),
  z.strictObject({ k: z.literal('home'), id: parking }),
  z.strictObject({
    k: z.literal('crash'),
    x: metres,
    y: metres,
    z: metres,
    nx: z.number().min(-1.01).max(1.01),
    nz: z.number().min(-1.01).max(1.01),
    v: z.number().min(0).max(MOST_PUSH),
    /** Into a wall: glass may break. */
    w: z.boolean(),
  }),
  /** He watches this match. */
  z.strictObject({ k: z.literal('view'), id }),
  /** An event of a match for those who watch it. */
  z.strictObject({
    k: z.literal('play'),
    m: id,
    from: playerIdSchema,
    e: z.unknown(),
  }),
]);
export type Note = z.infer<typeof noteSchema>;

export const isNote = (bytes: Uint8Array) =>
  bytes.length > HEAD && bytes[2] === 0;

/** The packets of a note; none when it is too long. */
export function packNote(n: number, note: Note): Uint8Array[] {
  const text = new TextEncoder().encode(JSON.stringify(note));
  const parts = Math.ceil(text.length / PART);
  if (parts > MOST_PARTS) return [];
  return Array.from({ length: parts }, (_, i) => {
    const piece = text.subarray(i * PART, (i + 1) * PART);
    const out = new Uint8Array(HEAD + piece.length);
    out.set([n % 256, i, 0, parts]);
    out.set(piece, HEAD);
    return out;
  });
}

/** So many notes back a second copy is still known as one. */
const KNOWN = 64;
const mark = (n: number, bytes: Uint8Array) =>
  `${n} ${bytes.length} ${bytes.reduce((h, b) => Math.imul(h ^ b, 16777619), 1)}`;

/**
 * Puts the notes of one sender together again. Packets keep their order; one may
 * be missing. It never holds more than one unfinished note of MAX_NOTE bytes.
 * A note that was sent once more, to be sure, is read once.
 */
export class NoteReader {
  private parts: Uint8Array[] = [];
  private n = -1;
  private many = 0;
  private known: string[] = [];

  read(bytes: Uint8Array): Note | undefined {
    const [n, i, , many] = bytes as unknown as [number, number, number, number];
    const fits = many >= 1 && many <= MOST_PARTS && bytes.length <= MAX_VOICE;
    if (fits && i === 0) {
      this.parts = [];
      this.n = n;
      this.many = many;
    } else if (
      !fits ||
      n !== this.n ||
      many !== this.many ||
      i !== this.parts.length
    ) {
      this.parts = [];
      this.n = -1;
      return undefined;
    }
    this.parts.push(bytes.slice(HEAD));
    if (this.parts.length < many) return undefined;
    const all = new Uint8Array(this.parts.reduce((l, p) => l + p.length, 0));
    let at = 0;
    for (const p of this.parts) {
      all.set(p, at);
      at += p.length;
    }
    this.parts = [];
    this.n = -1;
    const name = mark(n, all);
    if (this.known.includes(name)) return undefined;
    this.known = [...this.known, name].slice(-KNOWN);
    try {
      return noteSchema.safeParse(JSON.parse(new TextDecoder().decode(all)))
        .data;
    } catch {
      return undefined;
    }
  }
}

/** Looked up each time: a test puts its own clock there. */
const clock = () => Date.now();

/** So many are heard at once in a room: whoever sent something keeps his place for a moment. */
const PLACES = 3;
/** The server gives the place on after 400 ms; a little more for an uneven line. */
export const PLACE_MS = 450;

/**
 * Who of the others has a place on the line of the voices, by voice or by note.
 * Every page hears all that the server lets through, so it knows it without asking.
 */
export class Places {
  private readonly heard = new Map<string, number>();
  private readonly spoke = new Map<string, number>();
  constructor(private readonly now: () => number = clock) {}

  hear(id: string, voice: boolean) {
    this.heard.set(id, this.now());
    if (voice) this.spoke.set(id, this.now());
  }
  forget(id: string) {
    this.heard.delete(id);
    this.spoke.delete(id);
  }
  clear() {
    this.heard.clear();
    this.spoke.clear();
  }
  /** How many others had a place at this moment or later. */
  taken = (at = this.now()) => since(this.heard, at - PLACE_MS);
  /** How many others talk. */
  voices = () => since(this.spoke, this.now() - PLACE_MS);
  /** What is sent now would be thrown away. */
  full = () => this.taken() >= PLACES;
}

const since = (all: ReadonlyMap<string, number>, at: number) =>
  [...all.values()].filter((last) => last > at).length;

/** The server takes 6 KB a second of one player, voice and notes together. */
const A_SECOND = 5000;
const WHILE_TALKING = 1500;
const BURST = 6000;
/** The least that one packet counts there. */
const LEAST = 128;
const MOST_WAITING = 80;
/**
 * Two others talk: a watched game goes out in one piece this often. The place is
 * free again after 400 ms, so that somebody who begins to speak finds it
 * (voice/turn.ts keeps his first words until then).
 */
const PAUSE_MS = 800;
/** What is only said again waits so long for a quiet moment, then it goes like the rest. */
const PATIENCE_MS = 4000;
/** So long after a note went out it is known whether three others had the places. */
const SURE_MS = 350;
/** Not let through for this long: the sender is told. */
export const GIVE_UP_MS = 8000;

export interface HowToSend {
  /** Said before already: it does not take a place from a voice. */
  again?: boolean;
  /** Told once: it was let through, or it could not be sent. */
  done?: (sent: boolean) => void;
}
/** What goes first: new words, then what is said again, then a game to look at. */
type Rank = 0 | 1 | 2;
interface Waiting {
  note: Note;
  /** Number on the line; it stays the same when the note is sent once more. */
  n?: number;
  key: string | undefined;
  rank: Rank;
  since: number;
  done: HowToSend['done'];
}

/** Sends notes no faster than the server takes them, and lets the voices go first. */
export class NoteSender {
  private left = BURST;
  private at = 0;
  private n = 0;
  private burst = -Infinity;
  /** The last piece of a game went into the last free place: the next one waits for its fate. */
  private risky = false;
  private waiting: Waiting[] = [];
  /** Sent, but perhaps thrown away by the server. */
  private unsure: (Waiting & { sent: number })[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly out: (packet: Uint8Array) => void,
    private readonly talking: () => boolean,
    private readonly now: () => number = clock,
    private readonly places = new Places(now),
    /** The line is open. */
    private readonly ready: () => boolean = () => true,
  ) {}

  /** `key`: a newer note with the same key takes the place of an older one. */
  send(note: Note, key?: string, { again, done }: HowToSend = {}) {
    let rank: Rank = note.k === 'play' ? 2 : again ? 1 : 0;
    let since = this.now();
    const older = (w: Waiting) => key !== undefined && w.key === key;
    for (const w of [...this.waiting, ...this.unsure].filter(older)) {
      rank = Math.min(rank, w.rank) as Rank;
      since = Math.min(since, w.since);
    }
    this.waiting = this.waiting.filter((w) => !older(w));
    this.unsure = this.unsure.filter((w) => !older(w));
    this.waiting.push({ note, key, rank, since, done });
    if (this.waiting.length > MOST_WAITING) this.leaveOut();
    this.flush();
  }

  /** For the next room: nothing waits, and the server has counted nothing yet. */
  clear() {
    this.waiting = [];
    this.unsure = [];
    this.burst = -Infinity;
    this.left = BURST;
    this.at = 0;
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  /** The oldest of what matters least. */
  private leaveOut() {
    const least = Math.max(...this.waiting.map((w) => w.rank));
    const at = this.waiting.findIndex((w) => w.rank === least);
    this.waiting.splice(at, 1)[0]!.done?.(false);
  }

  private flush = () => {
    const now = this.now();
    this.check(now);
    const speed = this.talking() ? WHILE_TALKING : A_SECOND;
    this.left = Math.min(
      BURST,
      this.left + (Math.max(0, now - this.at) / 1000) * speed,
    );
    this.at = now;
    if (this.ready()) this.drain(now);
    clearTimeout(this.timer);
    this.timer =
      this.waiting.length || this.unsure.length
        ? setTimeout(this.flush, 60)
        : undefined;
  };

  private drain(now: number) {
    const others = this.places.taken(now);
    const voices = this.places.voices();
    let sent = false;
    for (;;) {
      const next = this.next(now, others, voices, sent);
      if (!next) break;
      const n = next.n ?? this.n;
      const packets = packNote(n, next.note);
      const cost = packets.reduce((c, p) => c + Math.max(LEAST, p.length), 0);
      if (cost > this.left && this.left < BURST) break;
      this.waiting.splice(this.waiting.indexOf(next), 1);
      if (!packets.length) {
        next.done?.(false);
        continue;
      }
      if (!sent)
        this.risky = others === PLACES - 1 && now - this.burst >= SURE_MS;
      sent = true;
      if (next.n === undefined) this.n += 1;
      this.left -= cost;
      packets.forEach(this.out);
      if (next.rank !== 1) this.unsure.push({ ...next, n, sent: now });
    }
    if (sent) this.burst = now;
  }

  /** `sent`: the place is taken for the next moment anyway, so all the rest goes along. */
  private next(now: number, others: number, voices: number, sent: boolean) {
    if (others >= PLACES) return undefined;
    const waited = now - this.burst;
    const mine = sent || this.talking();
    const may: Record<Rank, (w: Waiting) => boolean> = {
      0: () => true,
      1: (w) => mine || others < PLACES - 1 || now - w.since >= PATIENCE_MS,
      2: () =>
        sent ||
        ((!this.risky || waited >= SURE_MS) &&
          (this.talking() || voices < PLACES - 1 || waited >= PAUSE_MS)),
    };
    let best: Waiting | undefined;
    for (const w of this.waiting)
      if (may[w.rank](w) && (!best || w.rank < best.rank)) best = w;
    return best;
  }

  /** What was surely let through is done; the rest is sent once more, or given up. */
  private check(now: number) {
    const due = this.unsure.filter((w) => now - w.sent >= SURE_MS);
    if (due.length)
      this.unsure = this.unsure.filter((w) => now - w.sent < SURE_MS);
    const lost = due.filter((w) => {
      const sure = this.places.taken(w.sent) < PLACES;
      if (sure) w.done?.(true);
      return !sure;
    });
    this.waiting.unshift(...lost);
    const old = (w: Waiting) => w.done && now - w.since >= GIVE_UP_MS;
    const over = this.waiting.filter(old);
    if (!over.length) return;
    this.waiting = this.waiting.filter((w) => !old(w));
    for (const w of over) w.done!(false);
  }
}
