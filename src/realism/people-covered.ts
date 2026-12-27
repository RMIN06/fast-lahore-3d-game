import { Color } from 'three';
import type { MeshStandardMaterial } from 'three';
import type { PersonAsset, PersonId } from './people';
import { hairOf, headCloth, withVeil } from './people-socks';
import type { VeilSet } from './people-socks';

// Every woman of the game has her head covered: always, everywhere (owner's
// rule, 27 December 2026). A body leaves the loader only with the scarf on it
// and the hair cut out, or not at all. Everything else in the game gets its
// bodies from there, so nothing has to remember this rule.

/**
 * How each female body is covered: `veil` from public/world/people/veils.glb, `own`
 * when the scarf is in its own file. A body that is not in this table is refused.
 */
export const COVERED_BODIES: Readonly<Record<string, 'veil' | 'own'>> = {
  student_f1: 'veil',
  student_f2: 'veil',
  student_f3: 'veil',
  student_f4: 'own',
};
/** Takes the place of a woman whose scarf could not be loaded: hers is in her own file. */
export const STAND_BY: PersonId = 'student_f4';

export const isWoman = (id: string): boolean => id.startsWith('student_f');

/** What the fourth number of `mask` is for a scarf from the body's own file (out of 255). */
export const OWN_SCARF = 102;

/** Said by the material, because every copy of a body, also one cut for sport, keeps it. */
const FLAG = 'covered';
export const markCovered = (material: MeshStandardMaterial): void => {
  material.userData[FLAG] = true;
};
export const isCovered = (asset: Pick<PersonAsset, 'material'>): boolean =>
  asset.material.userData[FLAG] === true;

/**
 * The body as the game may show it. Men come back as they are; a woman gets her scarf.
 * Throws when that is not possible, so that she is never seen without.
 */
export function covered(
  id: PersonId,
  raw: PersonAsset,
  veils?: VeilSet,
): PersonAsset {
  if (!isWoman(id)) return { ...raw, person: id };
  const way = COVERED_BODIES[id];
  if (!way) throw new Error(`${id} has no entry in COVERED_BODIES`);
  let body: PersonAsset = raw;
  if (way === 'veil') {
    const own = veils?.get(id);
    if (own?.length !== raw.ranges.length || own.some((v) => !v.index.length))
      throw new Error(`no scarf for ${id}`);
    body = { ...raw, ...withVeil(raw, own) };
  } else {
    const isScarf = headCloth(raw.geometry);
    const mask = raw.geometry.getAttribute('mask').array;
    const index = raw.geometry.getIndex()!.array;
    for (const { start, count } of raw.ranges) {
      let found = 0;
      for (let i = start; i < start + count; i += 1)
        if (isScarf(index[i]!)) {
          mask[index[i]! * 4 + 3] = OWN_SCARF;
          found += 1;
        }
      if (!found) throw new Error(`no scarf on ${id}`);
    }
  }
  const isHair = hairOf(body.geometry);
  if (body.geometry.getIndex()!.array.some((v) => isHair(v)))
    throw new Error(`${id} shows hair`);
  markCovered(body.material);
  return { ...body, person: id };
}

/** Quiet colours of the scarves. */
export const SCARVES = [
  '#d8cdb8', // sand
  '#7f8a96', // grey blue
  '#39445a', // navy
  '#8a6067', // old rose
  '#66786a', // sage
  '#b3937a', // clay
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
 * clothes, and never the colour of the kameez.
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
    if (apart(colour, outfit) > APART) return colour;
  }
  return LINEAR[from]!;
}
