import { describe, expect, test } from 'vitest';
import { findFace, readLook, takeAfter, toneFor } from './look-from-picture';
import type { Pixels } from './look-from-picture';
import { avatarSchema, DEFAULT_AVATAR, SKIN_TONES } from './save';
import { toRgb } from './wardrobe';

/** An invented face, painted with ovals. */
function portrait({
  skin = '#c08a62',
  hair = '#1d1713',
  shirt = '#2050a0',
  beard = false,
  long = false,
  wall = '#7f98a8',
  face = true,
} = {}): Pixels {
  const width = 206,
    height = 256,
    data = new Uint8ClampedArray(width * height * 4);
  const [cx, cy, w, h] = [104, 110, 34, 46];
  const oval = (
    x: number,
    y: number,
    ox: number,
    oy: number,
    a: number,
    b: number,
  ) => ((x - ox) / a) ** 2 + ((y - oy) / b) ** 2 < 1;
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      let c = wall;
      if (face) {
        if (oval(x, y, cx, cy - 12, w * 1.22, h * 1.12)) c = hair;
        if (long && Math.abs(x - cx) < w * 1.4 && y > cy - 20 && y < cy + h)
          c = hair;
        if (Math.abs(x - cx) < 16 && y > cy && y < cy + 70) c = skin;
        if (y > cy + h * 1.35 && Math.abs(x - cx) < 85) c = shirt;
        if (oval(x, y, cx, cy, w, h)) c = skin;
        if (beard && oval(x, y, cx, cy, w, h) && y > cy + h * 0.36) c = hair;
        for (const s of [-1, 1])
          if (oval(x, y, cx + s * 13, cy - 8, 6, 3)) c = '#241a16';
      }
      const i = (y * width + x) * 4;
      toRgb(c).forEach((v, k) => {
        data[i + k] = v * 255 + ((x * 7 + y * 13) % 5) - 2;
      });
      data[i + 3] = 255;
    }
  return { width, height, data };
}
const near = (a: string, b: string) =>
  Math.max(...toRgb(a).map((v, k) => Math.abs(v - toRgb(b)[k]!)));

describe('a look from a picture', () => {
  test('finds the face, and none in a wall', () => {
    const f = findFace(portrait())!;
    expect(Math.abs(f.x - 104)).toBeLessThan(6);
    expect(Math.abs(f.y - 110)).toBeLessThan(14);
    expect(findFace(portrait({ face: false }))).toBeUndefined();
    expect(
      readLook(portrait({ face: false, wall: '#c08a62' })),
    ).toBeUndefined();
  });
  test('light and dark skin, colour of hair and shirt', () => {
    const light = readLook(portrait({ skin: '#e6bd99' }))!;
    const dark = readLook(portrait({ skin: '#7d5034', shirt: '#a3142e' }))!;
    expect(near(light.tone, '#e6bd99')).toBeLessThan(0.1);
    expect(near(dark.tone, '#7d5034')).toBeLessThan(0.1);
    expect(near(light.hair!, '#1d1713')).toBeLessThan(0.06);
    expect(near(dark.shirt!, '#a3142e')).toBeLessThan(0.06);
    expect([light.beard, light.long]).toEqual([false, false]);
  });
  test('a beard, long hair', () => {
    expect(readLook(portrait({ beard: true }))).toMatchObject({
      beard: true,
      long: false,
    });
    expect(readLook(portrait({ long: true }))).toMatchObject({ long: true });
  });
  test('whatever the lamp was, the tone is one of people', () => {
    for (const c of ['#ffffff', '#ff9050', '#102040', '#000000']) {
      const [r, g, b] = toneFor(toRgb(c));
      expect(r).toBeGreaterThan(g);
      expect(g).toBeGreaterThan(b * 0.95);
    }
  });
  test('goes onto the figure: a save can keep it, and a woman stays covered', () => {
    const seen = readLook(portrait({ beard: true, skin: '#7d5034' }))!;
    const man = takeAfter(DEFAULT_AVATAR, seen);
    expect(avatarSchema.parse(man)).toEqual(man);
    expect(man).toMatchObject({
      hair: 'long',
      wear: { tone: seen.tone, glasses: false },
    });
    expect(man.skinTone).toBe(SKIN_TONES[3]);
    // A shirt chosen by hand stays, one from an earlier picture does not.
    const own = { ...DEFAULT_AVATAR, outfitColor: '#a3142e' };
    expect(takeAfter(own, seen).outfitColor).toBe('#a3142e');
    const next = { ...seen, shirt: '#1d4a36' };
    expect(takeAfter(man, next, seen).outfitColor).toBe('#1d4a36');
    const woman = takeAfter(
      { ...DEFAULT_AVATAR, body: 'female', hair: 'tied' },
      seen,
    );
    expect(woman.hair).toBe('tied');
    expect(woman.wear?.hair).toBeUndefined();
  });
});
