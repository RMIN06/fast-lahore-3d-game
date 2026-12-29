import { readFileSync } from 'node:fs';
import { Color } from 'three';
import { describe, expect, test } from 'vitest';
import { SKIN_TONES } from '../systems/save';
import {
  hsvToRgb,
  OUTFIT_COLORS,
  SCARF_COLORS,
  toHex,
} from '../systems/wardrobe';
import { apart, APART, likeSkin } from './people-covered';
import { colours, WEAR_FRAGMENT_HEAD } from './people-wear';

/** Colours all over the wheel, light and dark, and every kind of skin itself. */
const FREE = [
  ...SKIN_TONES,
  ...Array.from({ length: 12 }, (_, i) => i * 30).flatMap((h) =>
    [0.15, 0.4, 0.7, 1].flatMap((s) =>
      [0.25, 0.6, 0.95].map((v) => toHex(hsvToRgb({ h, s, v }))),
    ),
  ),
];
const woman = (outfit: string, skin: string, scarf?: string) =>
  colours({
    person: 'student_f1',
    outfit: new Color(outfit),
    skin: new Color(skin),
    own: true,
    wear: { ...(scarf && { scarf }), legs: outfit },
  });

describe('free colours on a woman', () => {
  test('dress, shalwar and scarf never look like skin', () => {
    for (const tone of SKIN_TONES)
      for (const c of FREE) {
        const skin = new Color(tone);
        const { cloth, legs, veil } = woman(c, tone, c);
        for (const [what, x] of Object.entries({ cloth, legs, veil })) {
          const name = `${what} ${c} on ${tone}`;
          expect(apart(x!, skin), name).toBeGreaterThan(APART);
          expect(likeSkin(x as Color), name).toBe(false);
        }
      }
  });

  test('a scarf never looks like the dress, whatever was chosen', () => {
    for (const tone of SKIN_TONES)
      for (const dress of [
        ...OUTFIT_COLORS,
        ...FREE.filter((_, i) => i % 5 === 0),
      ])
        for (const scarf of [undefined, dress, ...SCARF_COLORS]) {
          const { cloth, veil } = woman(dress, tone, scarf);
          expect(
            apart(veil!, cloth),
            `${scarf} over ${dress} on ${tone}`,
          ).toBeGreaterThan(APART);
        }
  });

  test('a colour that is good is worn as it was chosen', () => {
    const { cloth, veil } = woman('#2050c0', SKIN_TONES[1]!, '#f4f1ea');
    expect(`#${cloth.getHexString()}`).toBe('#2050c0');
    expect(`#${veil!.getHexString()}`).toBe('#f4f1ea');
  });
});

test('powder and ink are laid over the same shader: no name is used twice', () => {
  const names = (text: string) =>
    [...text.matchAll(/varying \w+ (\w+);/g)].map((m) => m[1]!);
  const stains = names(readFileSync('src/stories/live/stains.ts', 'utf8'));
  expect(stains).toContain('vRest');
  for (const name of names(WEAR_FRAGMENT_HEAD))
    expect(stains).not.toContain(name);
});
