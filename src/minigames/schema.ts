import { z } from 'zod';

// data/minigames.json: venues (by reference, never coordinates) and the
// question banks for the class quiz and the CS lab debugging puzzle.

const question = z
  .strictObject({
    code: z.string().optional(),
    text: z.string().min(1),
    options: z.array(z.string().min(1)).min(2).max(9),
    answer: z.number().int().min(0),
    explain: z.string().optional(),
  })
  .refine((q) => q.answer < q.options.length, 'answer must index an option');

export const MINIGAME_IDS = [
  'futsal',
  'cricket',
  'basketball',
  'badminton',
  'tabletennis',
  'bookhunt',
  'labdebug',
  'quiz',
  'chess',
  'sneakphone',
  'paperthrow',
  'attendance',
  'presentation',
  'fypdemo',
  'examweek',
  'rumours',
  'radio',
  'farewell',
  'societyweek',
  'carrom',
  'chairush',
  'parkingpuzzle',
  'streetcricket',
  'bikerepair',
  'raindash',
  'photohunt',
  'fogfriend',
  'ghostrace',
  'kites',
  'afterdark',
  'armwrestling',
  'bombfblock',
] as const;
export type MiniGameId = (typeof MINIGAME_IDS)[number];
/** Games around the campus (src/minigames/world): they explain themselves and have a screen of their own. */
export const WORLD_GAMES: ReadonlySet<string> = new Set<MiniGameId>([
  'raindash',
  'photohunt',
  'fogfriend',
  'ghostrace',
  'kites',
  'afterdark',
  'bombfblock',
]);

export const minigamesSchema = z.strictObject({
  version: z.literal(1),
  games: z
    .array(
      z.strictObject({
        id: z.enum(MINIGAME_IDS),
        title: z.string().min(1),
        venue: z
          .strictObject({
            area: z.string().optional(),
            space: z.string().optional(),
            spaceKind: z.string().optional(),
            namePattern: z.string().optional(),
            /** Starts where the player stands. */
            anywhere: z.enum(['campus', 'outdoors']).optional(),
            /** The real place is not known yet (docs/OPEN_QUESTIONS.md). */
            confidence: z.literal('placeholder').optional(),
            /** A spot of its own in data/details (src/minigames/places.ts). */
            place: z.enum(['lane', 'bike-yard', 'arm-table']).optional(),
            /** Pressing E here starts the game. */
            spot: z
              .strictObject({
                label: z.string().min(1),
                verb: z.string().min(1).default('Play'),
                /** Which of the room's games tables, counting from 0. */
                table: z.number().int().min(0).optional(),
                /** More tables of the room with the same game. */
                also: z.array(z.number().int().min(0)).optional(),
                /** Which counter of the room or area, and how far beside it (m). */
                counter: z.number().int().min(0).optional(),
                beside: z.number().default(0),
                /** "E Play" shows this near to it (m); without it, in the whole room or place. */
                within: z.number().positive().optional(),
                /** In a place: metres along and across. */
                at: z.tuple([z.number(), z.number()]).optional(),
              })
              .optional(),
          })
          .refine(
            (v) =>
              [v.area, v.space, v.spaceKind, v.anywhere, v.place].filter(
                Boolean,
              ).length === 1,
            'A venue names exactly one of area, space, spaceKind, anywhere or place',
          ),
      }),
    )
    .length(MINIGAME_IDS.length),
  quiz: z.array(question).min(5),
  labdebug: z.array(question).min(4),
  bookhunt: z.strictObject({
    books: z.number().int().min(1).max(10),
    seconds: z.number().positive(),
  }),
});
export type MiniGamesData = z.infer<typeof minigamesSchema>;
export type VenueRef = MiniGamesData['games'][number]['venue'];
