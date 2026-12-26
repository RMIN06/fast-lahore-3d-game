import { z } from 'zod';
import raw from '../../../data/stories/examweek.json';
import { GLYPHS } from './letters';

// Subjects, facts and rooms of the exam week. Everything one can be asked is a
// sentence that stood in the book the night before.

/** Something that can be written by hand here. */
const written = z
  .string()
  .min(1)
  .max(6)
  .refine((t) => [...t].every((c) => c === ' ' || c in GLYPHS), 'no letter');
const fact = z.object({
  title: z.string().min(2).max(20),
  /** Printed in the book; short enough for two lines. */
  line: z.string().min(10).max(44),
  ask: z.string().min(5).max(46),
  answer: written,
  wrong: z.tuple([written, written]),
});
export type Fact = z.infer<typeof fact>;
const piece = z.enum(['collide', 'reader', 'sleeper', 'copier']);
/** What happens on the way to the hall. */
export type Piece = z.infer<typeof piece>;

const schema = z.object({
  version: z.literal(2),
  library: z.string(),
  days: z
    .array(
      z.object({
        subject: z.string(),
        /** 0 Monday. */
        day: z.number().int().min(0).max(4),
        room: z.string(),
        rush: z.array(piece).min(2),
        facts: z.array(fact).length(6),
      }),
    )
    .length(3),
  endings: z
    .array(
      z.object({
        from: z.number().int().min(0).max(30),
        title: z.string(),
        text: z.string(),
      }),
    )
    .min(2),
});
export type ExamData = z.infer<typeof schema>;
export type ExamDay = ExamData['days'][number];

let data: ExamData | undefined;
export const examData = (): ExamData => (data ??= schema.parse(raw));
