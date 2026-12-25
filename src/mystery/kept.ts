import { z } from 'zod';
import { readKept, writeKept } from '../systems/keep';
import type { Badge, Progress } from './hunt';

// What the mystery remembers in this browser between visits.

const progress = z.object({
  id: z.string(),
  step: z.number().int().min(0).max(4),
  seconds: z.number().min(0),
  hints: z.number().int().min(0).max(3),
  used: z.number().int().min(0),
  total: z.number().min(0),
});
const badge = z.enum(['gold', 'silver', 'bronze']);
const caseNotes = z.object({
  /** Ids of statements and facts in the notebook. */
  notes: z.array(z.string()),
  tries: z.number().int().min(0),
  done: z.enum(['solved', 'told']).optional(),
});
export const keptSchema = z.object({
  /** The message of the unknown number has arrived. */
  told: z.boolean(),
  /** A hunt that waits: one left it, or closed the game. */
  hunt: progress.optional(),
  /** Finished hunts by id: badge and seconds. */
  won: z.record(z.string(), z.object({ badge, seconds: z.number() })),
  items: z.array(z.string()),
  /** The case that is open, and the notes of every case. */
  caseId: z.string().optional(),
  cases: z.record(z.string(), caseNotes),
  /** One page per day that the cat was met. */
  diary: z.array(
    z.object({
      day: z.number(),
      place: z.string(),
      photo: z.string().optional(),
    }),
  ),
});
export type Kept = z.infer<typeof keptSchema>;
export type CaseNotes = z.infer<typeof caseNotes>;
export type Won = { badge: Badge; seconds: number };

const NOTHING: Kept = {
  told: false,
  won: {},
  items: [],
  cases: {},
  diary: [],
};
/** Photos are the only big thing: the oldest pages lose theirs. */
const PHOTOS = 30,
  PAGES = 200;

export const readMystery = (): Kept => readKept('mystery', keptSchema, NOTHING);

export function writeMystery(kept: Kept): boolean {
  if (writeKept('mystery', kept)) return true;
  // No room left: the words are worth more than the pictures.
  return writeKept('mystery', {
    ...kept,
    diary: kept.diary.map(({ day, place }) => ({ day, place })),
  });
}

export function addPage(
  diary: Kept['diary'],
  day: number,
  place: string,
  photo?: string,
): Kept['diary'] {
  const before = diary.find((p) => p.day === day);
  const picture = photo ?? before?.photo;
  const page = { day, place, ...(picture ? { photo: picture } : {}) };
  const all = [...diary.filter((p) => p.day !== day), page].slice(-PAGES);
  return all.map((p, i) =>
    i < all.length - PHOTOS ? { day: p.day, place: p.place } : p,
  );
}

/** Notes of sentences that a case no longer has fall away; the case itself stays. */
export const soundCases = (
  cases: Kept['cases'],
  known: (caseId: string, note: string) => boolean,
): Kept['cases'] =>
  Object.fromEntries(
    Object.entries(cases).map(([id, c]) => [
      id,
      { ...c, notes: c.notes.filter((n) => known(id, n)) },
    ]),
  );

/** Kept progress that no longer fits today's data is dropped. */
export const soundProgress = (
  p: Progress | undefined,
  known: (id: string) => boolean,
): Progress | undefined => (p && known(p.id) ? p : undefined);
