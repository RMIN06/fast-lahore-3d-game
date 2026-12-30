import { describe, expect, test } from 'vitest';
import { avatarSchema, DEFAULT_AVATAR } from './save';
import {
  clothsOf,
  hsvToRgb,
  LEG_COLORS,
  OUTFIT_COLORS,
  rgbToHsv,
  SCARF_COLORS,
  toHex,
  toRgb,
} from './wardrobe';

describe('colours to choose', () => {
  test('24 for the top, 24 for the scarf, no colour twice', () => {
    for (const [list, n] of [
      [OUTFIT_COLORS, 24],
      [SCARF_COLORS, 24],
      [LEG_COLORS, 12],
    ] as const) {
      expect(new Set(list).size).toBe(n);
      for (const c of list) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  test('the wheel gives back the colour it was given', () => {
    for (const c of [...OUTFIT_COLORS, ...SCARF_COLORS, '#000000', '#ffffff'])
      expect(toHex(hsvToRgb(rgbToHsv(toRgb(c))))).toBe(c);
  });
});

describe('what is kept', () => {
  test('an older save without clothes is as good as ever', () => {
    expect(avatarSchema.parse(DEFAULT_AVATAR)).toEqual(DEFAULT_AVATAR);
  });
  test('any colour, but only a colour', () => {
    const with_ = (outfitColor: string) =>
      avatarSchema.safeParse({ ...DEFAULT_AVATAR, outfitColor }).success;
    expect(with_('#12ab34')).toBe(true);
    for (const bad of ['red', '#12ab3', 'url(x)', '#12ab34;', '#12AB3G'])
      expect(with_(bad), bad).toBe(false);
  });
  test('clothes of a later version are left out, the rest stays', () => {
    const { wear } = avatarSchema.parse({
      ...DEFAULT_AVATAR,
      wear: { cloth: 'velvet', legs: '#1b2b4b', shades: true },
    });
    expect(wear?.cloth).toBeUndefined();
    expect(wear).toMatchObject({ legs: '#1b2b4b', shades: true });
  });
  test('a border needs a long shirt', () => {
    expect(clothsOf({ body: 'male', hair: 'short' })).not.toContain('border');
    expect(clothsOf({ body: 'male', hair: 'covered' })).toContain('border');
    expect(clothsOf({ body: 'female', hair: 'short' })).toContain('border');
  });
});
