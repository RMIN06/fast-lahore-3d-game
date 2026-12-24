import { z } from 'zod';

// Shape of data/mystery/*.json. Read once, when the mystery is loaded; a fault
// stops loading with the path of the wrong value.

const step = {
  /** Metres to the right of, in front of and above the thing it points at. */
  right: z.number().min(-6).max(6).optional(),
  out: z.number().min(-6).max(6).optional(),
  up: z.number().min(-1).max(9).optional(),
  /** Extra turn in degrees. */
  turn: z.number().optional(),
};
/** A spot, told by a thing that other data already describes. */
export const atSchema = z.union([
  z.strictObject({
    plan: z.enum(['north', 'courtyard', 'cafe', 'south', 'extras']),
    path: z.string().min(1),
    ...step,
  }),
  z.strictObject({ fixture: z.string().min(1), ...step }),
  z.strictObject({
    /** A room id, or "block/floor" for halls and corridors. */
    item: z.string().min(1),
    model: z.string().min(1),
    n: z.number().int().min(0).optional(),
    ...step,
  }),
  z.strictObject({
    room: z.string().min(1),
    u: z.number().min(0).max(1),
    v: z.number().min(0).max(1),
    ...step,
  }),
]);
export type At = z.infer<typeof atSchema>;

const text = z.string().min(1);

/** What one does at a clue. */
export const DEEDS = [
  /** Pick it up. */
  'take',
  /** Stand on the spot and look straight up. */
  'look',
  /** Stand still on the spot. */
  'still',
  /** Walk once around the thing. */
  'circle',
  /** Knock three times. */
  'knock',
  /** Count something and tell the number. */
  'count',
] as const;
export type Deed = (typeof DEEDS)[number];
export const SHOWN = [
  'note',
  'tag',
  'envelope',
  'chalk',
  'star',
  'book',
  'chair',
] as const;
export type Shown = (typeof SHOWN)[number];

export const clueSchema = z
  .strictObject({
    id: text,
    /** Where it is, in the words of a helper. */
    area: text,
    at: atSchema,
    show: z.enum(SHOWN),
    do: z.enum(DEEDS),
    /** For `circle`: how far from the middle still counts (m). */
    radius: z.number().min(2).max(12).optional(),
    /** For `count`: the list or number in the world data that is the answer. */
    count: z.strictObject({ plan: text, path: text }).optional(),
    ask: text.optional(),
    riddles: z.array(text.min(20)).min(2),
    easy: text,
    found: text,
  })
  .refine((c) => (c.do === 'count') === Boolean(c.count && c.ask), {
    message: 'counting clues, and only they, need `count` and `ask`',
  })
  .refine((c) => (c.do === 'circle') === (c.radius !== undefined), {
    message: 'walking-round clues, and only they, need `radius`',
  });
export type Clue = z.infer<typeof clueSchema>;

export const boxSchema = z.strictObject({
  id: text,
  area: text,
  at: atSchema,
  riddle: text,
});
export type BoxPlace = z.infer<typeof boxSchema>;

const fixedHunt = z.strictObject({
  title: text,
  box: text,
  message: text.optional(),
  steps: z
    .array(
      z.strictObject({
        clue: text,
        riddle: text,
        digit: z.number().int().min(0).max(9),
        letter: text,
      }),
    )
    .length(4),
  riddle: text,
  prize: z.strictObject({ title: text, text }),
});
export type FixedHunt = z.infer<typeof fixedHunt>;

export const personSchema = {
  id: text,
  name: text,
  body: z.enum(['male', 'female']),
  role: z.enum(['student', 'shopkeeper', 'librarian']).optional(),
  at: atSchema,
  hello: text,
};
export const helperSchema = z.strictObject({
  ...personSchema,
  tells: z.enum(['area', 'way', 'level', 'wrong']),
  lines: z.array(text).min(2),
});
export type Helper = z.infer<typeof helperSchema>;

export const storySchema = z.strictObject({
  note: text,
  message: z.strictObject({ from: text, text }),
  intro: z.array(text).min(1),
  hunt: fixedHunt,
  final: fixedHunt,
  helpers: z.array(helperSchema).min(3),
});

export const WHEN = ['any', 'night', 'rain', 'fog'] as const;
export type When = (typeof WHEN)[number];
export const itemSchema = z.strictObject({
  id: text,
  name: text,
  when: z.enum(WHEN),
  at: atSchema,
  area: text,
  /** One line that leads there. */
  whisper: text,
  story: text,
});
export type Item = z.infer<typeof itemSchema>;

export const catSchema = z.strictObject({
  note: text,
  name: text,
  places: z.array(
    z.strictObject({
      id: text,
      at: atSchema,
      area: text,
      pose: z.enum(['sit', 'lie']),
      diary: text,
    }),
  ),
});
export type CatPlace = z.infer<typeof catSchema>['places'][number];

/** "who was at place during slot" (or was not). `*` means everybody. */
export const claimSchema = z.strictObject({
  who: text,
  slot: text,
  place: text,
  not: z.literal(true).optional(),
});
export type Claim = z.infer<typeof claimSchema>;
export const caseSchema = z.strictObject({
  id: text,
  title: text,
  where: text,
  intro: text,
  slots: z.record(z.string(), text),
  places: z.record(z.string(), text),
  crime: z.strictObject({ slot: text, place: text }),
  facts: z
    .array(
      z.strictObject({
        id: text,
        title: text,
        at: atSchema,
        text,
        claims: z.array(claimSchema),
      }),
    )
    .min(1),
  suspects: z
    .array(
      z.strictObject({
        ...personSchema,
        /** Where to find them, if the map has no name for the place. */
        area: text.optional(),
        says: z
          .array(
            z.strictObject({
              id: text,
              ask: text,
              text,
              claims: z.array(claimSchema),
            }),
          )
          .min(2),
        /** What they answer when they are accused. The culprit's is the ending. */
        accused: text,
      }),
    )
    .length(5),
  culprit: text,
});
export type Case = z.infer<typeof caseSchema>;
