import { z } from 'zod';

// What the player likes about group photos (src/group-photo): poses, who is in
// it, and how the print looks. Kept with the settings on this device.

/** One pose for everybody. */
export const POSES = [
  'smile',
  'victory',
  'friends',
  'front',
  'funny',
  'jump',
] as const;
export type Pose = (typeof POSES)[number];

/** Poses that one person can do alone. */
export const OWN_POSES = [
  'smile',
  'folded',
  'proud',
  'victory',
  'thumbs',
  'heart',
  'point',
  'thinker',
  'strong',
  'ears',
  'squat',
  'jump',
] as const;
export type OwnPose = (typeof OWN_POSES)[number];

/** `turn`: another pose for every picture; `own`: everybody has one of their own. */
export const POSE_CHOICES = ['turn', ...POSES, 'own'] as const;
/** Where the player stands, as one sees it in the picture. */
export const SPOTS = ['left', 'middle', 'right'] as const;
export type Spot = (typeof SPOTS)[number];
export const LOOKS = ['natural', 'warm', 'mono', 'old'] as const;
export type Look = (typeof LOOKS)[number];
export const FRAMES = ['plain', 'blue', 'none'] as const;
export type Frame = (typeof FRAMES)[number];

/** Longest own line on the print. */
export const LINE_LENGTH = 40;
/** Letters of every language, digits and plain marks; nothing else is printed. */
export const cleanLine = (text: string): string =>
  [
    ...text
      .normalize('NFC')
      .replace(/[^\p{L}\p{M}\p{N} .,!?'’&()+#:-]/gu, '')
      .replace(/ {2,}/g, ' ')
      .trimStart(),
  ]
    .slice(0, LINE_LENGTH)
    .join('');

const id = z.string().min(1).max(24);
export const photoChoicesSchema = z.object({
  pose: z.enum(POSE_CHOICES),
  /** For `own`: by id of the friend, or `player`. */
  poses: z.record(id, z.enum(OWN_POSES)),
  /** Friends who are not in the picture. */
  away: z.array(id).max(12),
  spot: z.enum(SPOTS),
  look: z.enum(LOOKS),
  frame: z.enum(FRAMES),
  line: z.string().transform(cleanLine),
  date: z.boolean(),
});
export type PhotoChoices = z.infer<typeof photoChoicesSchema>;

export const DEFAULT_CHOICES: PhotoChoices = {
  pose: 'turn',
  poses: {},
  away: [],
  spot: 'middle',
  look: 'natural',
  frame: 'plain',
  line: '',
  date: true,
};

/** What was remembered, or the usual if it cannot be read. */
export const choicesOf = (stored: unknown): PhotoChoices => {
  const read = photoChoicesSchema.safeParse(stored);
  return read.success ? read.data : DEFAULT_CHOICES;
};
