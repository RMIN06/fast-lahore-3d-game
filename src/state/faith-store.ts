import { create } from 'zustand';
import { z } from 'zod';
import { readKept, writeKept } from '../systems/keep';
import { TRANSLATIONS } from '../systems/quran';
import type { TranslationId } from '../systems/quran';
import type { Heard } from '../systems/recitation';

// What the Quran, prayer and tasbeeh apps remember in this browser: bookmarks,
// the last place, how the text is shown. Nothing is counted, scored or sent.

/** "2:255" */
const key = z.string().regex(/^\d{1,3}:\d{1,3}$/);
const keptSchema = z.object({
  translation: z.enum(
    TRANSLATIONS.map((t) => t.id) as [TranslationId, ...TranslationId[]],
  ),
  /** The translation under each ayah; off: the Arabic runs on like a page. */
  translated: z.boolean(),
  /** Step of the text size, 0 the smallest. */
  size: z.number().int().min(0).max(5),
  last: key.optional(),
  marks: z.array(key).max(500),
  /** Mention Surah Al-Kahf on Fridays. */
  friday: z.boolean(),
  /** A note when a prayer begins, and with the phone's soft tone or silent. */
  remind: z.boolean(),
  tone: z.boolean(),
  reciter: z.number().int().positive(),
  tasbeeh: z.number().int().min(0),
});
export type FaithKept = z.infer<typeof keptSchema>;

export const FAITH_DEFAULTS: FaithKept = {
  translation: 'urdu',
  translated: true,
  size: 2,
  marks: [],
  friday: true,
  remind: false,
  tone: false,
  reciter: 1,
  tasbeeh: 0,
};

/** What the Quran app shows; it stays open while the phone is in the pocket. */
export type QuranPlace = ({ surah: number } | { juz: number }) & {
  /** Opens at this ayah, "2:255"; follows the reader as they go on. */
  at?: string;
};

interface FaithState extends FaithKept {
  place: QuranPlace | undefined;
  /** The large page instead of the phone's screen. */
  large: boolean;
  /** Sitting under the big tree. */
  quiet: boolean;
  heard: Heard | undefined;
  keep: (change: Partial<FaithKept>) => void;
  open: (place: QuranPlace | undefined) => void;
  toggleMark: (ayah: string) => void;
}

export const useFaithStore = create<FaithState>((set, get) => ({
  ...readKept('faith', keptSchema, FAITH_DEFAULTS),
  place: undefined,
  large: false,
  quiet: false,
  heard: undefined,
  keep: (change) => {
    set(change);
    // Unknown keys (what is open) are left out by the schema.
    writeKept('faith', keptSchema.parse(get()));
  },
  open: (place) => set({ place }),
  toggleMark: (ayah) => {
    const { marks, keep } = get();
    keep({
      marks: marks.includes(ayah)
        ? marks.filter((m) => m !== ayah)
        : [...marks, ayah].slice(-500),
    });
  },
}));
