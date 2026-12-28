import { z } from 'zod';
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
const words = (most: number) =>
  z
    .string()
    .max(most * 4)
    .transform((s) => plain(s).slice(0, most).trim())
    .pipe(z.string().min(1));

/** What the leader has chosen for the whole match: row of the start screen → option. */
export const settingsSchema = z.strictObject({
  rows: z.record(
    z.string().regex(/^[a-z]{1,16}$/),
    z.number().int().min(0).max(30),
  ),
  names: z.tuple([words(TEAM_NAME_LENGTH), words(TEAM_NAME_LENGTH)]),
});
export type Settings = z.infer<typeof settingsSchema>;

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
    match: matchSchema.optional(),
    s: settingsSchema.optional(),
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

/** Puts the notes of one sender together again. Packets keep their order; one may be missing. */
export class NoteReader {
  private parts: Uint8Array[] = [];
  private n = -1;

  read(bytes: Uint8Array): Note | undefined {
    const [n, i, , many] = bytes as unknown as [number, number, number, number];
    if (i === 0) {
      this.parts = [];
      this.n = n;
    } else if (n !== this.n || i !== this.parts.length) {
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
    this.n = -1;
    try {
      return noteSchema.safeParse(JSON.parse(new TextDecoder().decode(all)))
        .data;
    } catch {
      return undefined;
    }
  }
}

/** The server takes 6 KB a second of one player, voice and notes together. */
const A_SECOND = 5000;
const WHILE_TALKING = 1500;
const BURST = 6000;
/** The least that one packet counts there. */
const LEAST = 128;
const MOST_WAITING = 80;

/** Sends notes no faster than the server takes them. What is out of date by now is left out. */
export class NoteSender {
  private left = BURST;
  private at = 0;
  private n = 0;
  private waiting: { note: Note; key?: string | undefined }[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly out: (packet: Uint8Array) => void,
    private readonly talking: () => boolean,
    private readonly now: () => number = Date.now,
  ) {}

  /** `key`: a newer note with the same key takes the place of one that still waits. */
  send(note: Note, key?: string) {
    const same = key && this.waiting.find((w) => w.key === key);
    if (same) same.note = note;
    else if (this.waiting.length < MOST_WAITING)
      this.waiting.push({ note, key });
    this.flush();
  }

  clear() {
    this.waiting = [];
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  private flush = () => {
    const now = this.now();
    const speed = this.talking() ? WHILE_TALKING : A_SECOND;
    this.left = Math.min(
      BURST,
      this.left + (Math.max(0, now - this.at) / 1000) * speed,
    );
    this.at = now;
    while (this.waiting.length) {
      const packets = packNote(this.n, this.waiting[0]!.note);
      const cost = packets.reduce((c, p) => c + Math.max(LEAST, p.length), 0);
      if (cost > this.left && this.left < BURST) break;
      this.waiting.shift();
      this.n += 1;
      this.left -= cost;
      packets.forEach(this.out);
    }
    clearTimeout(this.timer);
    this.timer = this.waiting.length ? setTimeout(this.flush, 60) : undefined;
  };
}
