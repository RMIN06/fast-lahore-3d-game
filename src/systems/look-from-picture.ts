import { DEFAULT_AVATAR, SKIN_TONES } from './save';
import type { Avatar } from './save';
import { HAIR_COLORS, rgbToHsv, toHex, toRgb } from './wardrobe';
import type { Rgb, Wear } from './wardrobe';

// The figure of the player takes after the player's own picture: the tone of the
// skin, colour and length of the hair, a beard, the colour of the shirt. These are
// the same few colours that can be chosen by hand beside the card. The face itself is
// laid on the figure by own-face.ts. The picture leaves this browser with nobody.
// Whether somebody is a man or a woman is never guessed.

export interface Pixels {
  width: number;
  height: number;
  /** RGBA, as a canvas gives it. */
  data: ArrayLike<number>;
}
/** An upright oval: middle and half sizes (px). */
export interface Face {
  x: number;
  y: number;
  w: number;
  h: number;
  /** How sure it is; under SURE it is none. */
  score: number;
}
export interface Reading {
  tone: string;
  /** Nothing: no hair was seen, or it is under a cap or a scarf. */
  hair?: string;
  long: boolean;
  beard: boolean;
  shirt?: string;
}

const SURE = 0.62;
/** A face is so much higher than wide. */
const TALL = 1.34;
const LUMA = [0.299, 0.587, 0.114] as const;
const light = ([r, g, b]: Rgb) => r * LUMA[0] + g * LUMA[1] + b * LUMA[2];
const clamp = (x: number, lo = 0, hi = 1) => Math.min(Math.max(x, lo), hi);

/** Could be skin of any tone: red over green over blue, by about as much as skin has. */
export function isSkin([r, g, b]: Rgb): boolean {
  const y = light([r, g, b]);
  const cb = (b - y) * 0.564,
    cr = (r - y) * 0.713;
  return y > 0.13 && cr > 0.025 && cr < 0.19 && cb < 0.01 && cb > -0.2 && r > g;
}

const at = (p: Pixels, x: number, y: number): Rgb | undefined => {
  const px = Math.round(x),
    py = Math.round(y);
  if (px < 0 || py < 0 || px >= p.width || py >= p.height) return undefined;
  const i = (py * p.width + px) * 4;
  return [p.data[i]! / 255, p.data[i + 1]! / 255, p.data[i + 2]! / 255];
};
/** Points of a field of the oval, in its half sizes: 0, 0 is the middle, y down. */
function field(
  p: Pixels,
  f: Pick<Face, 'x' | 'y' | 'w' | 'h'>,
  [x0, x1, y0, y1]: readonly [number, number, number, number],
  many = 9,
): Rgb[] {
  const out: Rgb[] = [];
  for (let i = 0; i < many; i += 1)
    for (let k = 0; k < many; k += 1) {
      const c = at(
        p,
        f.x + f.w * (x0 + ((x1 - x0) * i) / (many - 1)),
        f.y + f.h * (y0 + ((y1 - y0) * k) / (many - 1)),
      );
      if (c) out.push(c);
    }
  return out;
}
/** The one in the middle, colour by colour; `from`..`to` are shares of the list by brightness. */
function middle(list: readonly Rgb[], from = 0, to = 1): Rgb | undefined {
  const part = [...list]
    .sort((a, b) => light(a) - light(b))
    .slice(Math.floor(list.length * from), Math.ceil(list.length * to));
  if (!part.length) return undefined;
  return [0, 1, 2].map(
    (k) => part.map((c) => c[k]!).sort((a, b) => a - b)[part.length >> 1]!,
  ) as unknown as Rgb;
}

const RING = Array.from({ length: 24 }, (_, i) => {
  const a = (i / 24) * Math.PI * 2;
  return [Math.cos(a), Math.sin(a)] as const;
});

/** Looks for the oval that is skin inside, something else beside and over it, with two dark eyes. */
export function findFace(p: Pixels): Face | undefined {
  // Brightness and skin once for each second point: the search asks for them very often.
  const W = p.width >> 1,
    H = p.height >> 1,
    skin = new Uint8Array(W * H),
    lum = new Float32Array(W * H);
  for (let y = 0; y < H; y += 1)
    for (let x = 0; x < W; x += 1) {
      const c = at(p, x * 2, y * 2)!;
      skin[y * W + x] = isSkin(c) ? 1 : 0;
      lum[y * W + x] = light(c);
    }
  const spot = (x: number, y: number) => {
    const px = Math.round(x),
      py = Math.round(y);
    return px < 0 || py < 0 || px >= W || py >= H ? -1 : py * W + px;
  };
  let best: Face | undefined;
  for (let w = Math.max(5, H * 0.055); w < W * 0.46; w *= 1.13) {
    const h = w * TALL,
      step = Math.max(1, w * 0.12);
    for (let y = h * 0.8; y < H - h * 0.7; y += step)
      for (let x = w * 0.9; x < W - w * 0.9; x += step) {
        let inside = 0,
          round = 0,
          rim = 0;
        for (const [cx, cy] of RING) {
          for (const r of [0.35, 0.72]) {
            const s = spot(x + cx * w * r, y + cy * h * r);
            inside += s < 0 ? 0 : skin[s]!;
          }
          if (cy > 0.55) continue; // the neck is skin as well
          const s = spot(x + cx * w * 1.32, y + cy * h * 1.28);
          rim += 1;
          round += s < 0 ? 0.4 : skin[s]!;
        }
        inside /= RING.length * 2;
        if (inside < 0.55) continue;
        // Eyes: darker than the cheek under them, on both sides alike.
        const dark = (side: number) => {
          let low = 1;
          for (const dy of [-0.32, -0.24, -0.16, -0.08])
            for (const dx of [0.3, 0.42]) {
              const s = spot(x + side * dx * w, y + dy * h);
              if (s >= 0) low = Math.min(low, lum[s]!);
            }
          const s = spot(x + side * 0.42 * w, y + 0.22 * h);
          const cheek = s < 0 ? 0 : lum[s]!;
          return cheek > 0.05 ? clamp((cheek - low) / cheek, 0, 0.5) : 0;
        };
        const eyes = Math.min(dark(-1), dark(1)) * 2;
        if (eyes < 0.12) continue; // a wall, an arm
        // Red hair looks like skin: but then the brow is much darker than the cheeks.
        const lit = (dy: number) => {
          const s = spot(x, y + dy * h);
          return s < 0 ? 0 : lum[s]!;
        };
        const brow = lit(-0.55),
          nose = lit(0.12);
        const uneven = Math.max(
          0,
          Math.abs(brow - nose) / Math.max(brow, nose, 0.05) - 0.18,
        );
        const off = Math.abs(x / W - 0.5) * 0.25 + uneven * 0.6;
        const score =
          inside * 0.6 + (1 - round / rim) * 0.35 + eyes * 0.3 - off;
        if (!best || score > best.score)
          best = { x: x * 2, y: y * 2, w: w * 2, h: h * 2, score };
      }
  }
  return best && best.score > SURE ? settle(p, best) : undefined;
}

/** How high over the middle of the oval the eyes are, in its half height. */
const EYES = 0.18;
/** The search is coarse: here the oval gets the width of the skin, and the eyes their place. */
function settle(p: Pixels, found: Face): Face {
  const ends: [number, number][] = [];
  for (const row of [-0.05, 0.05, 0.15, 0.25]) {
    const y = found.y + row * found.h;
    const end = (side: number) => {
      let gap = 0,
        last = 0;
      for (let d = 0; d < found.w * 1.5 && gap < found.w * 0.12; d += 1) {
        const c = at(p, found.x + side * d, y);
        if (c && isSkin(c)) {
          last = d;
          gap = 0;
        } else gap += 1;
      }
      return found.x + side * last;
    };
    ends.push([end(-1), end(1)]);
  }
  const mid = (list: number[]) => list.sort((a, b) => a - b)[list.length >> 1]!;
  const left = mid(ends.map((e) => e[0])),
    right = mid(ends.map((e) => e[1]));
  // Ears belong to the width that was measured, and not to the face.
  const w = clamp(((right - left) / 2) * 0.94, found.w * 0.65, found.w * 1.25),
    x = (left + right) / 2,
    h = w * TALL;
  let y = found.y,
    most = -1;
  for (let e = found.y - 0.45 * h; e < found.y + 0.3 * h; e += 1) {
    const dark = [-1, 1].map((side) => {
      const box = (dy: number) =>
        middle(
          field(
            p,
            { x: x + side * 0.38 * w, y: e, w, h },
            [-0.16, 0.16, dy - 0.05, dy + 0.05],
            4,
          ),
        );
      const a = box(0),
        b = box(0.3);
      return a && b
        ? clamp((light(b) - light(a)) / Math.max(light(b), 0.05))
        : 0;
    });
    // Brows are as dark as eyes: the lower of two alike is the eye.
    const now = Math.min(...dark) + ((e - found.y) / h) * 0.25;
    if (now > most) {
      most = now;
      y = e + EYES * h;
    }
  }
  return { x, y, w, h, score: found.score };
}

/** The tones of the game as one row from light to dark; anything between them is skin, too. */
export function toneFor(seen: Rgb): Rgb {
  const row = SKIN_TONES.map(toRgb);
  const l = clamp(
    light(seen),
    light(row[row.length - 1]!) * 0.8,
    light(row[0]!) * 1.03,
  );
  let k = 0;
  while (k < row.length - 2 && light(row[k + 1]!) > l) k += 1;
  const [a, b] = [row[k]!, row[k + 1]!];
  const t = (light(a) - l) / (light(a) - light(b));
  // Lamps colour a photograph: most of the hue comes from the row, a part from the picture.
  const own = l / Math.max(light(seen), 0.01);
  return [0, 1, 2].map((i) => {
    const plain = a[i]! + (b[i]! - a[i]!) * t;
    return clamp(plain + clamp((seen[i]! * own - plain) * 0.3, -0.05, 0.05));
  }) as unknown as Rgb;
}

/** What a picture tells of somebody; nothing when there is no face in it. */
export function readLook(
  p: Pixels,
  /** Where the face is, when that is known for sure (own-face.ts). */
  f: Face | undefined = findFace(p),
): Reading | undefined {
  if (!f) return undefined;
  const cheeks = [
    ...field(p, f, [-0.55, -0.25, 0.08, 0.34]),
    ...field(p, f, [0.25, 0.55, 0.08, 0.34]),
    ...field(p, f, [-0.3, 0.3, -0.58, -0.42]),
  ].filter(isSkin);
  const skin = middle(cheeks, 0.35, 0.95);
  if (!skin) return undefined;
  const shine = light(skin);
  const out: Reading = {
    tone: toHex(toneFor(skin)),
    long: false,
    beard: false,
  };

  const isHair = (c: Rgb) => light(c) < shine * 0.72;
  const crown = field(p, f, [-0.6, 0.6, -1.22, -0.92]);
  const strands = crown.filter(isHair);
  const hair = middle(strands, 0, 0.8);
  if (hair && strands.length > crown.length * 0.45) {
    const { h, s, v } = rgbToHsv(hair);
    // Hair is brown, black or grey; the rest is a lamp or a cap.
    // Black hair has the tint of the light and of the wall behind: that is no colour of its own.
    const black = v < 0.24;
    const natural = black || s < 0.25 || h < 55 || h > 330;
    if (natural) {
      const k = Math.min(1, 0.5 / Math.max(v, 0.01));
      out.hair = black
        ? HAIR_COLORS[0]
        : toHex(hair.map((c) => c * k) as unknown as Rgb);
      const like = (c: Rgb) =>
        c.reduce((sum, x, i) => sum + Math.abs(x - hair[i]!), 0) < 0.3;
      const beside = [-1, 1].map((side) => {
        // All the way down from the ear, or it is a dark collar.
        const list = field(p, f, [side * 1.1, side * 1.3, -0.1, 0.9]);
        return list.length
          ? list.filter((c) => isHair(c) && like(c)).length / list.length
          : 0;
      });
      out.long = Math.min(...beside) > 0.7;
    }
  }
  // Hair round the mouth and on the chin. The shade under a chin and a dark collar are only below.
  const dark = (y0: number, y1: number) => {
    const c = middle(field(p, f, [-0.3, 0.3, y0, y1]));
    return c ? light(c) / shine : 1;
  };
  out.beard =
    dark(0.42, 0.52) < 0.6 && Math.min(dark(0.72, 0.9), dark(0.9, 1.05)) < 0.55;

  const chest = field(p, f, [-0.9, 0.9, 1.85, 2.4]);
  const shirt = middle(chest);
  if (shirt && chest.length > 50) out.shirt = toHex(shirt);
  return out;
}

/** The look with what the picture says; what it does not say stays as it was. */
export function takeAfter(
  avatar: Avatar,
  seen: Reading,
  before?: Reading,
  /** The face of the picture is on the figure, and the beard with it: no second one under it. */
  faced = false,
): Avatar {
  const far = (tone: string) =>
    Math.abs(light(toRgb(tone)) - light(toRgb(seen.tone)));
  const skinTone = SKIN_TONES.reduce((a, b) => (far(b) < far(a) ? b : a));
  const wear: Wear = { ...avatar.wear, tone: seen.tone };
  // A colour chosen by hand stays; that of an earlier picture goes with it.
  const free = [DEFAULT_AVATAR.outfitColor, before?.shirt].includes(
    avatar.outfitColor,
  );
  const outfitColor = (free && seen.shirt) || avatar.outfitColor;
  if (avatar.body === 'female')
    return { ...avatar, skinTone, outfitColor, wear };
  const hair = seen.long ? 'tied' : seen.beard && !faced ? 'long' : 'short';
  return {
    ...avatar,
    skinTone,
    outfitColor,
    hair,
    wear: {
      ...wear,
      hair: seen.hair,
      // Who has a beard in the game has glasses, too; a picture does not tell them for sure.
      glasses: wear.glasses ?? false,
      cloth: wear.cloth === 'border' ? undefined : wear.cloth,
    },
  };
}

/** The pixels of a kept picture (own-picture.ts). */
export async function pixelsOf(picture: string): Promise<Pixels> {
  const image = new Image();
  image.src = picture;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (!pen) throw new Error('No canvas');
  pen.drawImage(image, 0, 0);
  return pen.getImageData(0, 0, canvas.width, canvas.height);
}
