import { Color } from 'three';
import type { MeshStandardMaterial } from 'three';
import type { PersonAsset, PersonId } from './people';
import { hairOf, headCloth } from './people-socks';

// Every woman of the game has her head covered: always, everywhere (owner's
// rule, 27 December 2026). The files have a scarf and no hair at all (art/people.py);
// here every body is checked for that and marked, or it does not come in. Everything else in the game gets its
// bodies from there, so nothing has to remember this rule.

/** The female bodies that were made covered. One that is not in this list is refused. */
export const COVERED_BODIES: ReadonlySet<string> = new Set([
  'student_f1',
  'student_f2',
  'student_f3',
  'student_f4',
]);
/** Takes the place of a woman who could not be loaded. */
export const STAND_BY: PersonId = 'student_f4';

export const isWoman = (id: string): boolean => id.startsWith('student_f');

/** What the fourth number of `mask` is for a scarf (out of 255). */
export const OWN_SCARF = 102;

/** Said by the material, because every copy of a body, also one cut for sport, keeps it. */
const FLAG = 'covered';
export const markCovered = (material: MeshStandardMaterial): void => {
  material.userData[FLAG] = true;
};
export const isCovered = (asset: Pick<PersonAsset, 'material'>): boolean =>
  asset.material.userData[FLAG] === true;

/**
 * The body as the game may show it. Men come back as they are. A woman without a scarf
 * in every level, or with any hair, throws: she is never seen.
 */
export function covered(id: PersonId, raw: PersonAsset): PersonAsset {
  if (!isWoman(id)) return { ...raw, person: id };
  if (!COVERED_BODIES.has(id))
    throw new Error(`${id} is not in COVERED_BODIES`);
  const { geometry, ranges, material } = raw;
  const isScarf = headCloth(geometry);
  const isHair = hairOf(geometry);
  const mask = geometry.getAttribute('mask').array;
  const index = geometry.getIndex()!.array;
  for (const { start, count } of ranges) {
    let found = 0;
    for (let i = start; i < start + count; i += 1) {
      if (isHair(index[i]!)) throw new Error(`${id} shows hair`);
      if (!isScarf(index[i]!)) continue;
      mask[index[i]! * 4 + 3] = OWN_SCARF;
      found += 1;
    }
    if (!found) throw new Error(`no scarf on ${id}`);
  }
  markCovered(material);
  return { ...raw, person: id };
}

/** Quiet colours of the scarves; none of them may pass for skin. */
export const SCARVES = [
  '#d8cdb8', // sand
  '#7f8a96', // grey blue
  '#39445a', // navy
  '#8a6067', // old rose
  '#66786a', // sage
  '#3f6a70', // deep teal
  '#4d3b49', // plum
  '#a9b4bd', // mist
] as const;
const LINEAR = SCARVES.map((c) => new Color(c));
/** This much apart in one of the three channels of the picture, or two cloths look the same (0..1). */
export const APART = 0.16;

const picture = (v: number) => Math.min(Math.max(v, 0), 1) ** (1 / 2.2);
/** How different two colours look: the channel that differs most. */
export const apart = (a: Color, b: Color): number =>
  Math.max(
    Math.abs(picture(a.r) - picture(b.r)),
    Math.abs(picture(a.g) - picture(b.g)),
    Math.abs(picture(a.b) - picture(b.b)),
  );

/**
 * The colour of somebody's scarf: always the same one for the same person in the same
 * clothes, and never the colour of the kameez or of the skin.
 */
export function scarfOf(
  person: string,
  outfit: Color,
  skin: Color,
): Readonly<Color> {
  let h = 2166136261;
  for (const c of `${person}|${outfit.getHexString()}|${skin.getHexString()}`)
    h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h ^= h >>> 15;
  const from = (h >>> 0) % LINEAR.length;
  for (let k = 0; k < LINEAR.length; k += 1) {
    const colour = LINEAR[(from + k) % LINEAR.length]!;
    if (apart(colour, outfit) > APART && apart(colour, skin) > APART)
      return colour;
  }
  return LINEAR[from]!;
}
