import { Color } from 'three';
import type { MeshStandardMaterial } from 'three';
import type { PersonAsset, PersonId } from './people';
import { hsvToRgb, rgbToHsv } from '../systems/wardrobe';
import type { Rgb } from '../systems/wardrobe';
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
  'student_f5',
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

// ---------------------------------------------------------------- colours that somebody chose

const shown = (c: Color): Rgb => [picture(c.r), picture(c.g), picture(c.b)];
/** Tan, beige and brown as people have it, whoever the wearer is. */
export function likeSkin(c: Color): boolean {
  const { h, s, v } = rgbToHsv(shown(c));
  if (s < 0.17 || v < 0.27) return false;
  // Rosy and fair, or anything from fair to dark brown.
  if (h > 346 || h < 14) return s < 0.5 && v > 0.6;
  return h < 44 && s < 0.7;
}

/** Steps away from a chosen colour, in hue (degrees), saturation and brightness. */
const HUES = [0, -10, 10, -22, 22, -36, 36];
const STEPS = [
  0, -0.07, 0.07, -0.14, 0.14, -0.22, 0.22, -0.32, 0.32, -0.45, 0.45,
];
const found = new Map<string, Color>();

/**
 * The chosen colour, or the nearest one that may be worn: apart from every colour in
 * `from`, and with `strict` nothing that could pass for skin at all (all cloth of women).
 */
export function wearable(
  chosen: Readonly<Color>,
  from: readonly Readonly<Color>[],
  strict = true,
): Readonly<Color> {
  const good = (c: Color) =>
    from.every((f) => apart(c, f) > APART) && !(strict && likeSkin(c));
  if (good(chosen)) return chosen;
  const key = `${[chosen, ...from].map((c) => c.getHexString()).join()}${strict}`;
  let best = found.get(key);
  if (best) return best;
  const is = shown(chosen);
  const { h, s, v } = rgbToHsv(is);
  let least = Infinity;
  for (const dh of HUES)
    for (const ds of STEPS)
      for (const dv of STEPS) {
        const rgb = hsvToRgb({
          h: (h + dh + 360) % 360,
          s: Math.min(Math.max(s + ds, 0), 1),
          v: Math.min(Math.max(v + dv, 0.02), 1),
        });
        const far = rgb.reduce((sum, x, k) => sum + (x - is[k]!) ** 2, 0);
        if (far >= least) continue;
        const c = new Color(...rgb.map((x) => x ** 2.2));
        if (!good(c)) continue;
        least = far;
        best = c;
      }
  // Nobody's skin is this dark or this light: one of the two is always free.
  best ??= [new Color(0.01, 0.01, 0.015), new Color(0.92, 0.92, 0.9)].find(
    good,
  );
  found.set(key, (best ??= new Color(0.05, 0.08, 0.2)));
  return best;
}

/** Thread and ink on a cloth: light on dark, dark on light, and never like skin. */
export function printOn(cloth: Readonly<Color>, skin: Readonly<Color>): Color {
  const { h, s, v } = rgbToHsv(shown(cloth));
  const light = 0.3 * cloth.r + 0.6 * cloth.g + 0.1 * cloth.b > 0.3;
  const ink = light
    ? {
        h: s < 0.12 ? 212 : h,
        s: Math.min(1, Math.max(s, 0.45) + 0.2),
        v: v * 0.5,
      }
    : { h: s < 0.12 ? 205 : h, s: Math.min(s, 0.55) * 0.22, v: 0.96 };
  const c = new Color(...hsvToRgb(ink).map((x) => x ** 2.2));
  return wearable(c, [skin, cloth]).clone();
}
