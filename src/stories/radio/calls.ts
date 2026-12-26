import { z } from 'zod';
import json from '../../../data/stories/calls.json';
import voices from './voices.json';

// The prank calls: twelve small plays. A caller speaks; while they do, the
// player picks what to say next (it changes the way of the call) and presses the
// sound button that belongs into the pause. `|` in a text is that pause.

export const CUES = [
  'buzzer',
  'crowd',
  'donkey',
  'horn',
  'thunder',
  'applause',
  'cricket',
] as const;
export type Cue = (typeof CUES)[number];

export const LINES = ['1', '2a', '2b', '3a', '3b', '4', '5a', '5b'] as const;
export type LineId = (typeof LINES)[number];
const lineId = z.enum(LINES);

const line = z.strictObject({
  text: z.string().min(1),
  cue: z.enum(CUES).optional(),
  answers: z
    .tuple([
      z.tuple([z.string().min(1).max(46), lineId]),
      z.tuple([z.string().min(1).max(46), lineId]),
    ])
    .optional(),
});
export const callSchema = z.strictObject({
  id: z.string().min(1),
  tongue: z.enum(['Urdu', 'English', 'Mixed']),
  /** Which murmur stands in when there is no recording. */
  voice: z.enum(['low', 'high']),
  /** We call them; otherwise they call us. */
  out: z.boolean(),
  who: z.string().min(1),
  tag: z.string().min(1),
  brief: z.string().min(1),
  lines: z.record(lineId, line),
});
export const callsSchema = z.strictObject({
  version: z.literal(1),
  calls: z.array(callSchema).min(12),
});
export type Call = z.infer<typeof callSchema>;

/** Recordings (assets-src/radio): where each line lies in the file of its call. */
const spoken = z.strictObject({
  from: z.number().min(0),
  long: z.number().positive(),
  /** The pause for the sound button begins here (s from the start of the line). */
  cue: z.number().min(0).optional(),
  /** How wide the mouth is open, twelve times a second: 0-9. */
  mouth: z.string().regex(/^\d+$/),
});
export const voicesSchema = z.record(
  z.string(),
  z.strictObject({ file: z.string(), lines: z.partialRecord(lineId, spoken) }),
);
export type Spoken = z.infer<typeof spoken>;

let calls: Call[] | undefined,
  recorded: z.infer<typeof voicesSchema> | undefined;
export const callData = (): Call[] => (calls ??= callsSchema.parse(json).calls);
export const recordings = () => (recorded ??= voicesSchema.parse(voices));

/** What is shown: the text without its mark. */
export const wordsOf = (text: string): string =>
  text.replace(/\s*\|\s*/g, ' ').trim();

/** Lines of a call that were recorded. */
const voiced = (c: Call): number =>
  Object.keys(recordings()[c.id]?.lines ?? {}).length;

/**
 * Three callers who wait: first one of each tongue, nobody twice, and those
 * with a voice before those who only murmur.
 */
export function waiting(
  all: readonly Call[],
  heard: ReadonlySet<string>,
  shuffle: <T>(list: readonly T[]) => T[],
): Call[] {
  const fresh = all.filter((c) => !heard.has(c.id));
  const from = fresh.length >= 3 ? fresh : [...all];
  const out: Call[] = [];
  for (const tongue of shuffle(['Urdu', 'English', 'Mixed'] as const)) {
    const [one] = shuffle(from.filter((c) => c.tongue === tongue)).sort(
      (a, b) => voiced(b) - voiced(a),
    );
    if (one) out.push(one);
  }
  for (const c of shuffle(from))
    if (out.length < 3 && !out.includes(c)) out.push(c);
  return out;
}
