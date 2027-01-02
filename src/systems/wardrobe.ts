import { z } from 'zod';

// What a player can put on beside the body: colours, prints, scarf, trousers and
// sunglasses. Only names and colours; how they look is in src/realism/people-wear.ts,
// and that no colour passes for skin is seen to in src/realism/people-covered.ts.

/** The six colours that every version of the game knows, also the room server. */
export const FIRST_COLORS = [
  '#3a6ea5',
  '#2f7d5b',
  '#a5473a',
  '#6b4fa0',
  '#d9d4c7',
  '#2d2f33',
] as const;
/** Shirts and dresses; the first six keep their places. */
export const OUTFIT_COLORS = [
  ...FIRST_COLORS,
  '#f4f1ea', // white cotton
  '#8f98a3', // cloud grey
  '#16294d', // midnight
  '#1f4fc4', // cobalt
  '#6fb1dc', // sky
  '#12868c', // peacock
  '#5cc4b4', // aqua
  '#8fbf9a', // pistachio
  '#1d4a36', // bottle green
  '#6f7a2c', // olive
  '#e8b51f', // marigold
  '#de6a1c', // saffron
  '#e2573f', // coral
  '#a3142e', // crimson
  '#5c1a30', // maroon
  '#e08aa8', // rose
  '#c22f79', // magenta
  '#a99bd6', // lilac
] as const;
/** Scarves: the same families, a little quieter. */
export const SCARF_COLORS = [
  '#f2efe9', // white
  '#d8d2c4', // pearl
  '#a9b4bd', // mist
  '#7f8a96', // grey blue
  '#24262b', // black
  '#39445a', // navy
  '#23407e', // royal
  '#5f8fbf', // sky
  '#9cc3d9', // ice
  '#2c6f78', // deep teal
  '#63aca4', // aqua
  '#66786a', // sage
  '#9db89a', // mint
  '#2f5a41', // forest
  '#7b7f3a', // olive
  '#dba920', // mustard
  '#8a6067', // old rose
  '#d99bad', // blush
  '#b54f76', // raspberry
  '#8d1f38', // ruby
  '#571d33', // wine
  '#4d3b49', // plum
  '#75569c', // violet
  '#b3a6d4', // lilac
] as const;
/** Trousers and shalwar. */
export const LEG_COLORS = [
  '#f0ede6', // white
  '#d3cdbf', // stone
  '#9a9f8a', // khaki green
  '#7c828b', // grey
  '#4a4f57', // slate
  '#1f2126', // black
  '#1d2b4a', // navy
  '#3f6190', // denim
  '#86a5c4', // washed denim
  '#4c5530', // olive
  '#24473a', // bottle green
  '#4a1f2c', // maroon
] as const;

/** Hair of men; no choice leaves it as it grew. */
export const HAIR_COLORS = [
  '#17130f', // black
  '#2f2018', // dark brown
  '#54382a', // brown
  '#7a4a2c', // henna
  '#6d6a66', // grey
  '#b9b6b0', // white
] as const;

/** Shirts of men and dresses of women. */
export const CLOTHS = [
  'plain',
  'stripes',
  'checks',
  'polo',
  'block',
  'flowers',
  'border',
] as const;
export type Cloth = (typeof CLOTHS)[number];
export const CLOTHS_FOR: Record<'male' | 'female', readonly Cloth[]> = {
  male: ['plain', 'stripes', 'checks', 'polo', 'border'],
  female: ['plain', 'block', 'flowers', 'border'],
};
export const SCARF_PRINTS = ['plain', 'flowers', 'dots', 'border'] as const;
export type ScarfPrint = (typeof SCARF_PRINTS)[number];

/** Any colour, written as `#rrggbb` in small letters. */
export const hexColour = z.string().regex(/^#[0-9a-f]{6}$/);

/** All of it may be missing: older saves and older players know nothing of it. */
export const wearSchema = z.object({
  cloth: z.enum(CLOTHS).optional().catch(undefined),
  legs: hexColour.optional().catch(undefined),
  scarf: hexColour.optional().catch(undefined),
  print: z.enum(SCARF_PRINTS).optional().catch(undefined),
  shades: z.boolean().optional().catch(undefined),
  /** Clear glasses: put on, or (false) taken off somebody who has his own. */
  glasses: z.boolean().optional().catch(undefined),
  /** Skin between the tones of the list, from the player's own picture. */
  tone: hexColour.optional().catch(undefined),
  hair: hexColour.optional().catch(undefined),
  /** Fine clothes: a two-piece suit for men, a long maxi for women. */
  suit: z.boolean().optional().catch(undefined),
});
export type Wear = z.infer<typeof wearSchema>;
/** The skin as it is drawn. */
export const skinOf = (look: {
  skinTone: string;
  wear?: Wear | undefined;
}): string => look.wear?.tone ?? look.skinTone;

// ---------------------------------------------------------------- colours as numbers

export type Rgb = readonly [number, number, number];
/** Hue 0..360, saturation and brightness 0..1. */
export interface Hsv {
  h: number;
  s: number;
  v: number;
}
const clamp = (x: number) => Math.min(Math.max(x, 0), 1);
export const toRgb = (hex: string): Rgb =>
  [1, 3, 5].map(
    (i) => parseInt(hex.slice(i, i + 2), 16) / 255,
  ) as unknown as Rgb;
export const toHex = (rgb: Rgb): string =>
  `#${rgb
    .map((v) =>
      Math.round(clamp(v) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
export function rgbToHsv([r, g, b]: Rgb): Hsv {
  const v = Math.max(r, g, b);
  const d = v - Math.min(r, g, b);
  if (d === 0) return { h: 0, s: 0, v };
  const h =
    v === r
      ? ((g - b) / d + 6) % 6
      : v === g
        ? (b - r) / d + 2
        : (r - g) / d + 4;
  return { h: h * 60, s: d / v, v };
}
export function hsvToRgb({ h, s, v }: Hsv): Rgb {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return [f(5), f(3), f(1)];
}

/** The nearest colour that every version of the game knows. */
export function firstColour(hex: string): (typeof FIRST_COLORS)[number] {
  const a = toRgb(hex);
  const far = (c: string) =>
    toRgb(c).reduce((sum, v, k) => sum + (v - a[k]!) ** 2, 0);
  return FIRST_COLORS.reduce((x, y) => (far(y) < far(x) ? y : x));
}

/** An embroidered hem needs a long shirt; the short ones have prints. */
export const clothsOf = (look: {
  body: 'male' | 'female';
  hair: string;
  wear?: Wear | undefined;
}): readonly Cloth[] =>
  look.body === 'male' && look.wear?.suit
    ? ['plain', 'stripes', 'checks']
    : look.body === 'male' && look.hair !== 'covered'
      ? CLOTHS_FOR.male.filter((c) => c !== 'border')
      : CLOTHS_FOR[look.body];
