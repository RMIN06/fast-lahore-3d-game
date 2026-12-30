import { findFace, isSkin } from './look-from-picture';
import type { Face, Pixels } from './look-from-picture';
import type { SaveStorage } from './save';
import { toRgb } from './wardrobe';
import type { Rgb } from './wardrobe';

// The player's own face on the player's own figure (owner's decision, 30 December 2026).
// The picture is laid out flat as the front of a head: eyes on the eyes of the figure,
// mouth on its mouth, chin on its chin. It is made in this browser from the kept picture
// (own-picture.ts), is seen on this screen only, and goes to no server and no friend.

/** Where things are in the picture, as shares of its width and height. */
export type Spot = readonly [x: number, y: number];
export interface Marks {
  /** The eye on the left and on the right of the picture. */
  left: Spot;
  right: Spot;
  /** The middle of the line between the lips. */
  mouth: Spot;
  chin: Spot;
  /** Half the width of the face without ears, as a share of the width of the picture. */
  half: number;
}

/** The front of the head at rest, measured from the middle between the eyes (m). */
export interface Head {
  /** From the middle to one eye. */
  eye: number;
  mouth: number;
  chin: number;
  /** Half the width of the face at the cheek bones. */
  half: number;
}
export const HEADS: Readonly<Record<'male' | 'female', Head>> = {
  male: { eye: 0.0303, mouth: 0.0725, chin: 0.119, half: 0.0745 },
  female: { eye: 0.0295, mouth: 0.064, chin: 0.103, half: 0.066 },
};
/** The part of the head the picture lies on (m): from the middle to a side, up and down from the eyes. */
export const SHEET = { side: 0.09, up: 0.075, down: 0.135 } as const;
/** Points of the sheet on each side. */
export const SHEET_SIZE = 512;

const clamp = (x: number, lo = 0, hi = 1) => Math.min(Math.max(x, lo), hi);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lightAt = (p: Pixels, x: number, y: number): number => {
  const i =
    (clamp(Math.round(y), 0, p.height - 1) * p.width +
      clamp(Math.round(x), 0, p.width - 1)) *
    4;
  return (
    (p.data[i]! * 0.299 + p.data[i + 1]! * 0.587 + p.data[i + 2]! * 0.114) / 255
  );
};
/** Mean light of a small box. */
const box = (p: Pixels, x: number, y: number, w: number, h: number): number => {
  let sum = 0;
  for (let i = -2; i <= 2; i += 1)
    for (let k = -2; k <= 2; k += 1)
      sum += lightAt(p, x + (w * i) / 2, y + (h * k) / 2);
  return sum / 25;
};

/** A dark round thing with lighter skin beside and under it: not a brow, which goes on to both sides. */
function eyeNear(p: Pixels, x0: number, y0: number, w: number): Spot {
  const r = w * 0.085;
  let best = -Infinity,
    at: Spot = [x0, y0];
  for (let dy = -0.06; dy <= 0.06; dy += 0.02)
    for (let dx = -0.14; dx <= 0.14; dx += 0.02) {
      const x = x0 + dx * w,
        y = y0 + dy * w;
      const around =
        (box(p, x - 2.1 * r, y, r * 0.5, r * 0.5) +
          box(p, x + 2.1 * r, y, r * 0.5, r * 0.5) +
          2 * box(p, x, y + 2.3 * r, r, r * 0.5)) /
        4;
      const score =
        around - box(p, x, y, r * 0.8, r * 0.8) - 0.35 * Math.hypot(dx, dy);
      if (score > best) {
        best = score;
        at = [x, y];
      }
    }
  return at;
}

/** Two eyes: their middle, half the way between them and how far the head leans (px, rad). */
interface Pair {
  x: number;
  y: number;
  half: number;
  lean: number;
}

/**
 * Looks everywhere for two eyes as a face has them: dark on both sides of a light
 * bridge, brows over them, light cheeks under them, the mouth further down. The colour
 * of a wall or a dark brow cannot be taken for them. Runs on a small copy.
 */
function findEyes(p: Pixels, f: Face | undefined): Pair | undefined {
  const rough = searchEyes(p, f, 96);
  return rough && (searchEyes(p, f, 288, rough) ?? rough);
}
function searchEyes(
  p: Pixels,
  f: Face | undefined,
  w: number,
  near?: Pair,
): Pair | undefined {
  const k = p.width / w,
    h = Math.round(p.height / k);
  // Sums over all above and to the left: the mean of any box is four look-ups.
  const sums = [0, 1].map(() => new Float64Array((w + 1) * (h + 1)));
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1) {
      let [l, r] = [0, 0];
      for (const [dx, dy] of [
        [0.25, 0.25],
        [0.75, 0.25],
        [0.25, 0.75],
        [0.75, 0.75],
      ] as const) {
        const c = colourAt(p, (x + dx) * k, (y + dy) * k);
        l += (c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114) / 4;
        r += red(c) / 4;
      }
      const at = (y + 1) * (w + 1) + x + 1;
      [l, r].forEach((v, i) => {
        const s = sums[i]!;
        s[at] = v + s[at - 1]! + s[at - w - 1]! - s[at - w - 2]!;
      });
    }
  const mean = (i: number, x: number, y: number, rx: number, ry: number) => {
    const x0 = clamp(Math.round(x - rx), 0, w - 1),
      x1 = clamp(Math.round(x + rx), x0 + 1, w),
      y0 = clamp(Math.round(y - ry), 0, h - 1),
      y1 = clamp(Math.round(y + ry), y0 + 1, h),
      s = sums[i]!,
      row = w + 1;
    return (
      (s[y1 * row + x1]! -
        s[y0 * row + x1]! -
        s[y1 * row + x0]! +
        s[y0 * row + x0]!) /
      ((x1 - x0) * (y1 - y0))
    );
  };
  let best = 0.25,
    found: Pair | undefined;
  const spread = (middle: number, by: number, n: number) =>
    Array.from({ length: 2 * n + 1 }, (_, i) => middle + (by * (i - n)) / n);
  const halves = near
    ? spread(near.half / k, (near.half / k) * 0.12, 3)
    : Array.from({ length: 19 }, (_, i) => w * 0.05 * 1.09 ** i);
  const leans = near ? spread(near.lean, 0.08, 2) : [-0.2, -0.1, 0, 0.1, 0.2];
  for (const half of halves)
    for (const lean of leans) {
      const [c, s] = [Math.cos(lean), Math.sin(lean)];
      const step = Math.max(1, half * (near ? 0.05 : 0.12));
      const [x0, x1, y0, y1] = near
        ? [
            near.x / k - half * 0.25,
            near.x / k + half * 0.25,
            near.y / k - half * 0.25,
            near.y / k + half * 0.25,
          ]
        : [half * 1.7, w - half * 1.7, half * 2, h - half * 2.6];
      for (let y = y0; y < y1; y += step)
        for (let x = x0; x < x1; x += step) {
          /** Mean at a place of this face, in halves of the way between the eyes. */
          const at = (i: number, a: number, d: number, rx = 0.3, ry = 0.17) =>
            mean(
              i,
              x + (a * c - d * s) * half,
              y + (a * s + d * c) * half,
              rx * half,
              ry * half,
            );
          const cheeks = [at(0, -0.95, 1.15), at(0, 0.95, 1.15)];
          const skin = (cheeks[0]! + cheeks[1]!) / 2;
          if (skin < 0.06 || at(1, 0, 1, 0.9, 0.3) < skin * 0.05) continue;
          const eyes = [at(0, -1, 0), at(0, 1, 0)];
          // Hair and brows go on from one side to the other; between eyes is the light nose,
          // and between the brows over it the light forehead.
          const nose = at(0, 0, 0.1, 0.2, 0.25);
          const front = Math.min(skin, at(0, 0, -0.85, 0.2, 0.2));
          const dark = 1 - Math.max(...eyes) / Math.min(skin, nose);
          if (dark < 0.06 || nose < skin * 0.62 || front < skin * 0.5) continue;
          const under = Math.min(at(0, -1, 0.55), at(0, 1, 0.55)) / skin;
          const brows = [at(0, -1.05, -0.78, 0.5), at(0, 1.05, -0.78, 0.5)];
          const brow = 1 - Math.max(...brows) / front;
          const bridge = nose / skin;
          const lips = at(1, 0, 2.45, 0.5, 0.25) - at(1, 0, 1.0, 0.5, 0.25);
          const uneven =
            Math.abs(cheeks[0]! - cheeks[1]!) + Math.abs(eyes[0]! - eyes[1]!);
          let score =
            Math.min(dark, 0.45) * 1.6 +
            clamp(brow, -0.2, 0.5) * 0.7 +
            clamp(under - 0.8, -0.4, 0.2) * 1.6 +
            clamp(bridge - 0.8, -0.4, 0.3) * 1.2 +
            clamp(lips / skin, -0.1, 0.12) * 1.5 -
            (uneven / skin) * 0.5 -
            Math.abs(lean) * 0.3;
          // Where the skin is counts as well, but a wall can look like skin.
          if (f)
            score -=
              Math.min(
                Math.hypot(x * k - f.x, y * k - (f.y - 0.18 * f.h)) / f.w,
                1,
              ) * 0.12;
          if (score > best) {
            best = score;
            found = { x: x * k, y: y * k, half: half * k, lean };
          }
        }
    }
  return found;
}

const colourAt = (p: Pixels, x: number, y: number): Rgb => {
  const i =
    (clamp(Math.round(y), 0, p.height - 1) * p.width +
      clamp(Math.round(x), 0, p.width - 1)) *
    4;
  return [p.data[i]! / 255, p.data[i + 1]! / 255, p.data[i + 2]! / 255];
};
/** Not as a share of the light: else the dark hair of a small beard is redder than lips. */
const red = ([r, g]: Rgb) => r - g;

/** How far under the eyes the lips meet (px): the middle of what is redder than the skin above and below. */
function lipsAt(
  p: Pixels,
  mid: Spot,
  down: Spot,
  long: number,
  usual: number,
): number {
  const rows: { d: number; red: number }[] = [];
  for (let k = 0.72; k <= 1.22; k += 0.0125) {
    const d = usual * k;
    let sum = 0;
    for (let i = -4; i <= 4; i += 1) {
      const a = (i / 4) * long * 0.17;
      sum += red(
        colourAt(
          p,
          mid[0] + down[0] * d + down[1] * a,
          mid[1] + down[1] * d - down[0] * a,
        ),
      );
    }
    rows.push({ d, red: sum / 9 });
  }
  const order = rows.map((r) => r.red).sort((a, b) => a - b);
  const [plain, most] = [order[order.length >> 1]!, order.at(-1)!];
  if (most - plain < 0.02) return usual;
  const top = rows.reduce((a, b) => (b.red > a.red ? b : a));
  // Only the piece round the reddest row: a red collar or nose is another one.
  const lip = rows.filter(
    (r) =>
      Math.abs(r.d - top.d) < usual * 0.16 &&
      r.red > plain + (most - plain) / 2,
  );
  const weight = lip.reduce((n, r) => n + r.red - plain, 0);
  return lip.reduce((n, r) => n + r.d * (r.red - plain), 0) / weight;
}

/** Half the width of the face (px): from outside in, at the height of the upper lip where no ear is. */
function halfOf(
  p: Pixels,
  mid: Spot,
  down: Spot,
  long: number,
  mouth: number,
): number {
  const ends: number[] = [];
  for (const k of [0.78, 0.86, 0.94])
    for (const side of [-1, 1]) {
      const at = (a: number) =>
        colourAt(
          p,
          mid[0] + down[0] * mouth * k + down[1] * a * side,
          mid[1] + down[1] * mouth * k - down[0] * a * side,
        );
      const wall = at(long * 1.6);
      let a = long * 1.55;
      while (
        a > long * 0.6 &&
        at(a).reduce((n, v, i) => n + Math.abs(v - wall[i]!), 0) < 0.35
      )
        a -= long * 0.01;
      ends.push(a);
    }
  ends.sort((a, b) => a - b);
  // The jaw is a little narrower there than the cheek bones.
  return clamp(ends[2]! / 0.93, long * 0.94, long * 1.15);
}

/** The marks as well as they can be found; the player can move them (FaceFit.tsx). */
export function findMarks(p: Pixels): Marks | undefined {
  const pair = findEyes(p, findFace(p));
  if (!pair) return undefined;
  const { half, lean } = pair;
  let [l, r] = [-1, 1].map((side) =>
    eyeNear(
      p,
      pair.x + side * half * Math.cos(lean),
      pair.y + side * half * Math.sin(lean),
      half * 2.35,
    ),
  ) as [Spot, Spot];
  // Each eye alone can be drawn to a corner or a lash: the two together must still fit.
  const apart = Math.hypot(r[0] - l[0], r[1] - l[1]) / 2;
  const turn = Math.atan2(r[1] - l[1], r[0] - l[0]);
  if (Math.abs(apart / half - 1) > 0.16 || Math.abs(turn - lean) > 0.12)
    [l, r] = [-1, 1].map((side): Spot => [
      pair.x + side * half * Math.cos(lean),
      pair.y + side * half * Math.sin(lean),
    ]) as [Spot, Spot];
  const mid: Spot = [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2];
  const long = Math.hypot(r[0] - l[0], r[1] - l[1]);
  // Down is at a right angle to the line of the eyes.
  const down: Spot = [-(r[1] - l[1]) / long, (r[0] - l[0]) / long];
  const usual = (long * HEADS.male.mouth) / (2 * HEADS.male.eye);
  const mouth = lipsAt(p, mid, down, long, usual);
  const spot = (d: number): Spot => [
    (mid[0] + down[0] * d) / p.width,
    (mid[1] + down[1] * d) / p.height,
  ];
  return {
    left: [l[0] / p.width, l[1] / p.height],
    right: [r[0] / p.width, r[1] / p.height],
    mouth: spot(mouth),
    chin: spot(mouth * (HEADS.male.chin / HEADS.male.mouth)),
    half: halfOf(p, mid, down, long, mouth) / p.width,
  };
}

/** Marks from outside (storage, a hand): only a face that can be one. */
export function goodMarks(m: unknown): m is Marks {
  const { left, right, mouth, chin, half } = (m ?? {}) as Partial<Marks>;
  const spot = (s: unknown): s is Spot =>
    Array.isArray(s) &&
    s.length === 2 &&
    s.every((v) => typeof v === 'number' && v >= -0.2 && v <= 1.2);
  return (
    spot(left) &&
    spot(right) &&
    spot(mouth) &&
    spot(chin) &&
    typeof half === 'number' &&
    half > 0.02 &&
    half < 0.7 &&
    right[0] - left[0] > 0.03 &&
    mouth[1] > Math.max(left[1], right[1]) + 0.02 &&
    chin[1] > mouth[1] + 0.01
  );
}

const linear = (v: number) =>
  v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const back = (v: number) =>
  v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;

/** Where a point of the head (from between the eyes, x to the right of the picture, y up) is in the picture (px). */
export function placeOf(
  p: Pick<Pixels, 'width' | 'height'>,
  m: Marks,
  head: Head,
) {
  const px = ([x, y]: Spot): [number, number] => [x * p.width, y * p.height];
  const [l, r, mouth, chin] = [
    px(m.left),
    px(m.right),
    px(m.mouth),
    px(m.chin),
  ];
  const mid = [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2] as const;
  const one = [(r[0] - l[0]) / 2, (r[1] - l[1]) / 2] as const;
  const eye = Math.hypot(...one);
  /** Beyond the eyes a wide face is pushed together, a narrow one drawn apart. */
  const rest =
    Math.max(m.half * p.width - eye, eye * 0.3) / (head.half - head.eye);
  return (x: number, y: number): [number, number] => {
    const a = Math.abs(x);
    const across =
      (Math.sign(x) *
        (a <= head.eye ? (a / head.eye) * eye : eye + (a - head.eye) * rest)) /
      eye;
    const d = -y;
    let [dx, dy] = [
      ((mouth[0] - mid[0]) * d) / head.mouth,
      ((mouth[1] - mid[1]) * d) / head.mouth,
    ];
    if (d > head.mouth) {
      const t = (d - head.mouth) / (head.chin - head.mouth);
      dx = mouth[0] - mid[0] + (chin[0] - mouth[0]) * t;
      dy = mouth[1] - mid[1] + (chin[1] - mouth[1]) * t;
    }
    return [mid[0] + one[0] * across + dx, mid[1] + one[1] * across + dy];
  };
}

/** How much of the picture is seen at a point of the head: all of it on the face, nothing at ears and hair. */
export function coverAt(x: number, y: number, head: Head): number {
  const d = -y / head.chin;
  // Cheeks, then the jaw, which gets narrow towards the chin.
  const wide =
    head.half * (d < 0.35 ? 1 : 1 - 0.52 * ((d - 0.35) / 0.65) ** 1.7);
  const side = 1 - smooth(wide * 0.72, wide, Math.abs(x));
  const top = 1 - smooth(0.036, 0.058, y);
  const below = 1 - smooth(head.chin * 0.97, head.chin * 1.09, -y);
  return side * top * below;
}

/**
 * The face as a sheet for the front of the head, RGBA, first row at the bottom as WebGL
 * wants it. Its skin gets the tone the rest of the body has, so that no edge is seen.
 */
export function layFace(
  p: Pixels,
  m: Marks,
  head: Head,
  tone: string,
  size = SHEET_SIZE,
): Uint8Array<ArrayBuffer> {
  const place = placeOf(p, m, head);
  const look = (x: number, y: number): Rgb => {
    const fx = clamp(x, 0, p.width - 1.001),
      fy = clamp(y, 0, p.height - 1.001),
      ix = Math.floor(fx),
      iy = Math.floor(fy),
      [tx, ty] = [fx - ix, fy - iy];
    const c = (k: number) => {
      const v = (dx: number, dy: number) =>
        p.data[((iy + dy) * p.width + ix + dx) * 4 + k]!;
      return (
        ((v(0, 0) * (1 - tx) + v(1, 0) * tx) * (1 - ty) +
          (v(0, 1) * (1 - tx) + v(1, 1) * tx) * ty) /
        255
      );
    };
    return [c(0), c(1), c(2)];
  };
  const cheeks: Rgb[] = [];
  for (const side of [-1, 1])
    for (let i = 0; i < 9; i += 1)
      for (let k = 0; k < 9; k += 1) {
        const c = look(
          ...place(
            side * head.half * (0.35 + 0.035 * i),
            -head.mouth * (0.3 + 0.045 * k),
          ),
        );
        if (isSkin(c)) cheeks.push(c);
      }
  const mid = (k: number) =>
    cheeks.map((c) => c[k]!).sort((a, b) => a - b)[cheeks.length >> 1];
  const skin = Math.max((mid(0) ?? 1) + (mid(1) ?? 1) + (mid(2) ?? 1), 0.1);
  const tint = [0, 1, 2].map((k) => (mid(k) ?? 1) / skin);
  const want = toRgb(tone).map(linear);
  const gain = [0, 1, 2].map((k) => {
    const seen = mid(k);
    return seen === undefined
      ? 1
      : clamp(want[k]! / Math.max(linear(seen), 0.004), 0.4, 2.5);
  });
  const out = new Uint8Array(size * size * 4);
  for (let row = 0; row < size; row += 1)
    for (let col = 0; col < size; col += 1) {
      const x = ((col + 0.5) / size - 0.5) * 2 * SHEET.side,
        y = ((row + 0.5) / size) * (SHEET.up + SHEET.down) - SHEET.down;
      const i = (row * size + col) * 4;
      const c = look(...place(x, y));
      // Over the brows the hair of the picture is left out: the figure has its own.
      const hair =
        smooth(0.03, 0.037, y) *
        (1 - smooth(0.45, 0.75, (c[0] + c[1] + c[2]) / skin));
      // At the rim a colour that neither skin nor a beard has is the wall or a scarf.
      const sum = c[0] + c[1] + c[2] + 0.03;
      const other =
        Math.abs(c[0] / sum - tint[0]!) +
        Math.abs(c[1] / sum - tint[1]!) +
        Math.abs(c[2] / sum - tint[2]!);
      const rim = Math.max(
        smooth(0.55, 0.75, Math.abs(x) / head.half),
        smooth(1.12, 1.3, -y / head.mouth),
      );
      const wall =
        rim * smooth(0.13, 0.22, other) * smooth(0.12, 0.3, sum / skin);
      for (let k = 0; k < 3; k += 1)
        out[i + k] = Math.round(clamp(back(linear(c[k]!) * gain[k]!)) * 255);
      out[i + 3] = Math.round(
        coverAt(x, y, head) * (1 - hair) * (1 - wall) * 255,
      );
    }
  return out;
}

// ---------------------------------------------------------------- what the player chose

export const FIT_KEY = 'fast-lahore.own-face.v1';
export interface Fit {
  faceOn: boolean;
  marks: Marks | undefined;
}
export function readFit(storage: SaveStorage | undefined): Fit {
  try {
    const kept = JSON.parse(
      storage?.getItem(FIT_KEY) ?? '{}',
    ) as Partial<Fit> | null;
    return {
      faceOn: kept?.faceOn !== false,
      marks: goodMarks(kept?.marks) ? kept.marks : undefined,
    };
  } catch {
    return { faceOn: true, marks: undefined };
  }
}
export function keepFit(storage: SaveStorage, fit: Fit): void {
  try {
    storage.setItem(FIT_KEY, JSON.stringify(fit));
  } catch {
    // Then it is as it was found the next time.
  }
}
