import { z } from 'zod';
import casesJson from '../../data/mystery/cases.json';
import catJson from '../../data/mystery/cat.json';
import itemsJson from '../../data/mystery/items.json';
import placesJson from '../../data/mystery/places.json';
import storyJson from '../../data/mystery/story.json';
import { signLetter } from '../world/signs';
import {
  boxSchema,
  caseSchema,
  catSchema,
  clueSchema,
  itemSchema,
  storySchema,
} from './schema';

// Everything the mystery can say and show, checked when it is first loaded.
// This module is only imported by the parts that load after the campus.

/** "{A}" in a text becomes the letter on that block's real sign. */
export const signed = (text: string): string =>
  text.replace(/\{([A-F])\}/g, (_, id: string) => signLetter(id));

const signedAll = <T>(value: T): T => {
  if (typeof value === 'string') return signed(value) as T;
  if (Array.isArray(value)) return value.map(signedAll) as T;
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, signedAll(v)]),
    ) as T;
  return value;
};

const places = z
  .strictObject({
    note: z.string(),
    clues: z.array(clueSchema),
    boxes: z.array(boxSchema),
  })
  .parse(signedAll(placesJson));

export const CLUES = places.clues;
export const BOXES = places.boxes;
export const STORY = storySchema.parse(signedAll(storyJson));
export const ITEMS = z
  .strictObject({ note: z.string(), items: z.array(itemSchema) })
  .parse(signedAll(itemsJson)).items;
export const CAT = catSchema.parse(signedAll(catJson));
export const CASES = z
  .strictObject({ note: z.string(), cases: z.array(caseSchema) })
  .parse(signedAll(casesJson)).cases;

const byId = <T extends { id: string }>(list: readonly T[]) =>
  new Map(list.map((x) => [x.id, x]));
export const clueById = byId(CLUES);
export const boxById = byId(BOXES);
export const itemById = byId(ITEMS);
