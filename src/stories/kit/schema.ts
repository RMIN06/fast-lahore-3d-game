import { z } from 'zod';

// Shapes every story's data shares: people and places.

/** Somebody in a story. All of them are invented. */
export const personSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  body: z.enum(['male', 'female']),
  /** Who they are: "third year, Civil". */
  about: z.string().optional(),
  role: z
    .enum([
      'student',
      'faculty',
      'guard',
      'cafe_staff',
      'librarian',
      'shopkeeper',
    ])
    .optional(),
});
export type PersonInfo = z.infer<typeof personSchema>;

/** A place by the names of the campus data, never by coordinates. */
export const placeSchema = z
  .strictObject({
    /** How people call it: "the Library". */
    label: z.string().min(1),
    space: z.string().optional(),
    area: z.string().optional(),
    gate: z.string().optional(),
    kind: z
      .enum(['seat', 'pc', 'lectern', 'shelf', 'counter', 'desk', 'bench'])
      .optional(),
    /** Which of them, as a share of the list: 0 the first, 1 the last. */
    pick: z.number().min(0).max(1).optional(),
  })
  .refine(
    (p) => [p.space, p.area, p.gate].filter(Boolean).length === 1,
    'A place names exactly one of space, area or gate',
  );
export type PlaceRef = z.infer<typeof placeSchema>;
