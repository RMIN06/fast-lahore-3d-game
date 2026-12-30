import type { Face, Pixels } from './look-from-picture';
import { maskAt } from './own-head';
import type { Found, Mask } from './own-head';
import type { SaveStorage } from './save';
import { toRgb } from './wardrobe';

// The player's own face on the player's own figure (owner's decision, 30 December 2026).
// The same 468 points are known in the picture (src/world/face-finder.ts) and on the
// head of every body (src/realism/face-points.json). Each small triangle of the picture
// goes to its place on the head: eye on eye, lips on lips, jaw on jaw. It is made in
// this browser, is seen on this screen only, and goes to no server and no friend.

/** Points of one face; behind them the finder has some of the iris, which are not needed. */
export const FACE_POINTS = 468;

/** The part of the head the picture lies on (m): from the middle to a side, up and down from the eyes. */
export const SHEET = { side: 0.1, up: 0.1, down: 0.14 } as const;
/** Points of the sheet on each side. */
export const SHEET_SIZE = 512;

/** The edge of the face, once around. */
export const OVAL = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378,
  400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21,
  54, 103, 67, 109,
] as const;
/** Rings without triangles in them, from corner to corner and back: two eyes and the lips. */
const HOLES = [
  [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246],
  [
    263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388,
    466,
  ],
  [
    78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13,
    82, 81, 80, 191,
  ],
] as const;
/** Cheeks beside the nose, for the tone of the skin. */
const CHEEKS = [50, 101, 118, 117, 205, 280, 330, 347, 346, 425] as const;
/** The upper edge of the face as places in OVAL, from one temple to the other. */
const BROW = [31, 32, 33, 34, 35, 0, 1, 2, 3, 4, 5] as const;
/** The forehead goes on so far beyond the points of the finder, from between the eyes. */
const HIGHER = 1.42;
/** Between the eyes. */
const ROOT = 168;
/** Corners of the eyes, chin. */
const CORNERS = [33, 133, 362, 263] as const;
const CHIN = 152;

/** The triangles of the finder and those that close the eyes and the mouth. */
export function closed(triangles: readonly number[]): number[] {
  const out = [...triangles];
  for (const ring of HOLES) {
    const n = ring.length;
    for (let i = 0; i < n / 2; i += 1) {
      const [a, b] = [ring[i]!, ring[i + 1]!],
        [c, d] = [ring[(n - i) % n]!, ring[n - i - 1]!];
      if (a !== c) out.push(a, b, c);
      if (b !== d) out.push(b, d, c);
    }
  }
  return out;
}

const clamp = (x: number, lo = 0, hi = 1) => Math.min(Math.max(x, lo), hi);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const linear = (v: number) =>
  v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const back = (v: number) =>
  v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;

/** Points from outside (storage): only those of one face that is large enough to be seen. */
export function goodPoints(points: unknown): points is number[] {
  if (
    !Array.isArray(points) ||
    points.length !== FACE_POINTS * 2 ||
    !points.every((v) => typeof v === 'number' && v > -0.5 && v < 1.5)
  )
    return false;
  const p = points as number[];
  return (
    p[263 * 2]! - p[33 * 2]! > 0.03 && p[CHIN * 2 + 1]! - p[33 * 2 + 1]! > 0.03
  );
}

/** The oval look-from-picture.ts reads the look in. */
export function ovalOf(
  points: readonly number[],
  { width, height }: Pick<Pixels, 'width' | 'height'>,
): Face {
  const at = (i: number) =>
    [points[i * 2]! * width, points[i * 2 + 1]! * height] as const;
  const eyes = CORNERS.map(at);
  const y = eyes.reduce((s, e) => s + e[1], 0) / 4;
  const h = (at(CHIN)[1] - y) / 1.08;
  const [l, r] = [at(234)[0], at(454)[0]];
  return {
    x: (l + r) / 2,
    y: y + 0.18 * h,
    w: ((r - l) / 2) * 0.96,
    h,
    score: 1,
  };
}

/**
 * The face as a sheet for the front of the head, RGBA, first row at the bottom as WebGL
 * wants it. `head` are the points on the body (m, from between its eyes, x to the right
 * of the picture, y up). The skin gets the tone of the rest of the body: no edge is seen.
 */
export function layFace(
  p: Pixels,
  seen: readonly number[],
  onHead: readonly number[],
  corners: readonly number[],
  tone: string,
  size = SHEET_SIZE,
  mask?: Mask,
): Uint8Array<ArrayBuffer> {
  const { width, height, data } = p;
  const points = [...seen],
    head = [...onHead],
    triangles = [...corners],
    edge: number[] = [...OVAL];
  if (mask) {
    // With the hair known, the forehead is taken from the picture right up to it.
    BROW.forEach((o, k) => {
      const i = OVAL[o]!,
        far = FACE_POINTS + k;
      for (const list of [points, head])
        for (const a of [0, 1])
          list[far * 2 + a] =
            list[ROOT * 2 + a]! +
            (list[i * 2 + a]! - list[ROOT * 2 + a]!) *
              (1.001 +
                (HIGHER - 1) *
                  Math.sin((k / (BROW.length - 1)) * Math.PI) ** 0.7);
      edge[o] = far;
      if (!k) return;
      const before = OVAL[BROW[k - 1]!]!;
      triangles.push(before, i, far - 1, i, far, far - 1);
    });
  }
  const want = toRgb(tone).map(linear);
  const cheek = [0, 1, 2].map((k) => {
    const list: number[] = [];
    for (const i of CHEEKS)
      for (let dy = -2; dy <= 2; dy += 1)
        for (let dx = -2; dx <= 2; dx += 1) {
          const x = clamp(
              Math.round(points[i * 2]! * width) + dx,
              0,
              width - 1,
            ),
            y = clamp(
              Math.round(points[i * 2 + 1]! * height) + dy,
              0,
              height - 1,
            );
          list.push(data[(y * width + x) * 4 + k]! / 255);
        }
    return list.sort((a, b) => a - b)[list.length >> 1]!;
  });
  // Haze and a bright sky make brows and eyes grey: what is darkest in the face is dark again.
  const dark = [0, 1, 2].map((k) => {
    const list: number[] = [];
    for (let i = 0; i < FACE_POINTS; i += 1) {
      const x = clamp(Math.round(points[i * 2]! * width), 0, width - 1),
        y = clamp(Math.round(points[i * 2 + 1]! * height), 0, height - 1);
      list.push(data[(y * width + x) * 4 + k]! / 255);
    }
    const low = list.sort((a, b) => a - b)[Math.floor(list.length * 0.015)]!;
    return Math.min(linear(low) * 0.9, linear(cheek[k]!) * 0.4);
  });
  /** What every value of the picture becomes, for each colour. */
  const table = cheek.map((c, k) => {
    const gain = clamp(
      want[k]! / Math.max(linear(c) - dark[k]!, 0.003),
      0.1,
      6,
    );
    return Float32Array.from({ length: 256 }, (_, v) =>
      clamp(
        back(
          Math.max(linear(v / 255) - dark[k]!, 0) * gain + want[k]! * 0.015,
        ) * 255,
        0,
        255,
      ),
    );
  });
  const hairy = mask && new Float32Array(size * size);
  const out = new Uint8Array(size * size * 4);
  const plain = toRgb(tone).map((v) => Math.round(v * 255));
  for (let i = 0; i < out.length; i += 4) out.set(plain, i);
  const col = (x: number) => ((x / SHEET.side + 1) / 2) * size - 0.5,
    row = (y: number) =>
      ((y + SHEET.down) / (SHEET.up + SHEET.down)) * size - 0.5;
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [triangles[t]!, triangles[t + 1]!, triangles[t + 2]!];
    const [ax, ay, bx, by, cx, cy] = [a, b, c].flatMap((i) => [
      col(head[i * 2]!),
      row(head[i * 2 + 1]!),
    ]) as [number, number, number, number, number, number];
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-6) continue;
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))),
      y1 = Math.min(size - 1, Math.floor(Math.max(ay, by, cy))),
      x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
      x1 = Math.min(size - 1, Math.floor(Math.max(ax, bx, cx)));
    for (let y = y0; y <= y1; y += 1)
      for (let x = x0; x <= x1; x += 1) {
        const v = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area,
          w = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area,
          u = 1 - v - w;
        if (u < -1e-4 || v < -1e-4 || w < -1e-4) continue;
        const sx = clamp(
            (u * points[a * 2]! + v * points[b * 2]! + w * points[c * 2]!) *
              width -
              0.5,
            0,
            width - 1.001,
          ),
          sy = clamp(
            (u * points[a * 2 + 1]! +
              v * points[b * 2 + 1]! +
              w * points[c * 2 + 1]!) *
              height -
              0.5,
            0,
            height - 1.001,
          );
        const ix = Math.floor(sx),
          iy = Math.floor(sy),
          tx = sx - ix,
          ty = sy - iy,
          from = (iy * width + ix) * 4,
          to = (y * size + x) * 4;
        for (let k = 0; k < 3; k += 1)
          out[to + k] =
            table[k]![
              Math.round(
                (data[from + k]! * (1 - tx) + data[from + 4 + k]! * tx) *
                  (1 - ty) +
                  (data[from + width * 4 + k]! * (1 - tx) +
                    data[from + width * 4 + 4 + k]! * tx) *
                    ty,
              )
            ]!;
        out[to + 3] = 255;
        if (hairy)
          hairy[to / 4] = maskAt(mask, (sx + 0.5) / width, (sy + 0.5) / height);
      }
  }
  even(out, size, want);
  /** The brows are no hair of the head. */
  const brows =
    Math.max(...[105, 334, 66, 296].map((i) => head[i * 2 + 1]!)) + 0.006;
  // Towards the edge the face goes over into the skin of the figure.
  for (let y = 0; y < size; y += 1)
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4 + 3;
      if (!out[i]) continue;
      const hx = ((x + 0.5) / size - 0.5) * 2 * SHEET.side,
        hy = ((y + 0.5) / size) * (SHEET.up + SHEET.down) - SHEET.down;
      let near = Infinity;
      for (let k = 0; k < edge.length; k += 1) {
        const [a, b] = [edge[k]! * 2, edge[(k + 1) % edge.length]! * 2];
        const [ax, ay] = [head[a]!, head[a + 1]!],
          [bx, by] = [head[b]! - ax, head[b + 1]! - ay];
        const s = clamp(
          ((hx - ax) * bx + (hy - ay) * by) / (bx * bx + by * by || 1),
        );
        near = Math.min(near, Math.hypot(hx - ax - s * bx, hy - ay - s * by));
      }
      // The hair of the picture is not wanted on the forehead: the figure has its own.
      const sum = out[i - 3]! + out[i - 2]! + out[i - 1]!;
      const hair = hairy
        ? smooth(0.3, 0.65, hairy[(i - 3) / 4]!) * smooth(0.012, 0.03, hy)
        : smooth(brows, brows + 0.01, hy) *
          (1 -
            smooth(
              0.45,
              0.75,
              sum / Math.max(plain[0]! + plain[1]! + plain[2]!, 30),
            ));
      out[i] = Math.round(255 * smooth(0.001, 0.013, near) * (1 - hair));
    }
  return out;
}

/** Points along the jaw below the ears, and the corners of the mouth on the same side. */
const JAWS = [
  [172, 61],
  [136, 61],
  [150, 61],
  [397, 291],
  [365, 291],
  [379, 291],
] as const;
/** Whether the face on this sheet has a beard along the jaw. */
export function bearded(
  sheet: Uint8Array,
  onHead: readonly number[],
  tone: string,
  size = SHEET_SIZE,
): boolean {
  const light = (r: number, g: number, b: number) =>
    linear(r) * 0.3 + linear(g) * 0.59 + linear(b) * 0.11;
  const [r, g, b] = toRgb(tone);
  const skin = light(r!, g!, b!);
  let dark = 0;
  for (const [jaw, mouth] of JAWS) {
    const at = (a: number) =>
      onHead[jaw * 2 + a]! * 0.82 + onHead[mouth * 2 + a]! * 0.18;
    const x = Math.round(((at(0) / SHEET.side + 1) / 2) * size),
      y = Math.round(((at(1) + SHEET.down) / (SHEET.up + SHEET.down)) * size);
    let [sum, n] = [0, 0];
    for (let dy = -3; dy <= 3; dy += 1)
      for (let dx = -3; dx <= 3; dx += 1) {
        const i =
          (clamp(y + dy, 0, size - 1) * size + clamp(x + dx, 0, size - 1)) * 4;
        sum += light(sheet[i]! / 255, sheet[i + 1]! / 255, sheet[i + 2]! / 255);
        n += 1;
      }
    if (sum / n < skin * 0.45) dark += 1;
  }
  return dark >= 4;
}

/** Lamp and sun of the picture go: the light on the figure is that of the game. */
const EVEN = 0.8,
  CELLS = 32;
function even(out: Uint8Array, size: number, want: readonly number[]): void {
  const bright = (r: number, g: number, b: number) =>
    r * 0.3 + g * 0.59 + b * 0.11;
  const goal = bright(want[0]!, want[1]!, want[2]!);
  const sum = new Float32Array(CELLS * CELLS),
    n = new Float32Array(CELLS * CELLS);
  const cell = (v: number) => Math.floor((v / size) * CELLS);
  for (let y = 0; y < size; y += 2)
    for (let x = 0; x < size; x += 2) {
      const i = (y * size + x) * 4;
      if (!out[i + 3]) continue;
      const l = bright(
        linear(out[i]! / 255),
        linear(out[i + 1]! / 255),
        linear(out[i + 2]! / 255),
      );
      // Brows, eyes, a beard and hair are dark by themselves.
      // Under the mouth it is mostly the shade of the chin.
      const low = y < size * 0.4 ? 0.12 : 0.4;
      if (l < goal * low || l > goal * 2.6) continue;
      const c = cell(y) * CELLS + cell(x);
      sum[c]! += l;
      n[c]! += 1;
    }
  const gain = new Float32Array(CELLS * CELLS).fill(1);
  for (let y = 0; y < CELLS; y += 1)
    for (let x = 0; x < CELLS; x += 1) {
      let [s, w] = [goal * 0.5, 0.5];
      for (let b = -7; b <= 7; b += 1)
        for (let a = -7; a <= 7; a += 1) {
          const [cx, cy] = [x + a, y + b];
          if (cx < 0 || cy < 0 || cx >= CELLS || cy >= CELLS) continue;
          const g = Math.exp(-(a * a + b * b) / 14);
          s += g * sum[cy * CELLS + cx]!;
          w += g * n[cy * CELLS + cx]!;
        }
      gain[y * CELLS + x] = clamp((goal / (s / w)) ** EVEN, 0.6, 2.8);
    }
  for (let y = 0; y < size; y += 1)
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4;
      if (!out[i + 3]) continue;
      const u = clamp(((x + 0.5) / size) * CELLS - 0.5, 0, CELLS - 1.001),
        v = clamp(((y + 0.5) / size) * CELLS - 0.5, 0, CELLS - 1.001);
      const [c, r] = [Math.floor(u), Math.floor(v)];
      const at = (a: number, b: number) => gain[(r + b) * CELLS + c + a]!;
      const g =
        (at(0, 0) * (1 - u + c) + at(1, 0) * (u - c)) * (1 - v + r) +
        (at(0, 1) * (1 - u + c) + at(1, 1) * (u - c)) * (v - r);
      const c3 = [0, 1, 2].map((k) => linear(out[i + k]! / 255));
      const l = bright(c3[0]!, c3[1]!, c3[2]!);
      // The sky colours a picture, most of all where it is dark: brows and eyes are no blue.
      const plain = 0.85 - 0.55 * smooth(0.12, 0.7, l / goal);
      // Light that is given back to the skin makes brows and eyes no paler; the shade
      // under nose and lips goes.
      const own = (l / goal) * g ** (1 / EVEN),
        up = smooth(
          -0.045,
          -0.02,
          ((y + 0.5) / size) * (SHEET.up + SHEET.down) - SHEET.down,
        );
      const full =
        g ** (up * smooth(0.2, 0.65, own) + (1 - up) * smooth(0.02, 0.16, own));
      for (let k = 0; k < 3; k += 1)
        out[i + k] = clamp(
          back((c3[k]! + ((want[k]! * l) / goal - c3[k]!) * plain) * full) *
            255,
          0,
          255,
        );
    }
}

// ---------------------------------------------------------------- what is kept

export const FIT_KEY = 'fast-lahore.own-face.v2';
/** Kept points are whole numbers: ten thousandths of the picture. */
const FINE = 10_000;
export interface Fit {
  /** The player wants the own face on the figure. */
  faceOn: boolean;
  /** What was seen in the kept picture, so that the finder is loaded only once. */
  found: Found | undefined;
}
const whole = (v: readonly number[]) => v.map((x) => Math.round(x * FINE));
/** A mask of the hair as text: each point one sign. */
const packMask = ({ width, height, data }: Mask) => ({
  width,
  height,
  text: btoa(String.fromCharCode(...data)),
});
function openMask(kept: unknown): Mask | undefined {
  const { width, height, text } = (kept ?? {}) as Partial<
    ReturnType<typeof packMask>
  >;
  if (typeof width !== 'number' || typeof height !== 'number') return undefined;
  if (typeof text !== 'string' || text.length > 100_000) return undefined;
  const data = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  return width > 1 && height > 1 && data.length === width * height
    ? { width, height, data }
    : undefined;
}
export function readFit(storage: SaveStorage | undefined): Fit {
  try {
    const kept = JSON.parse(storage?.getItem(FIT_KEY) ?? '{}') as {
      faceOn?: unknown;
      points?: unknown;
      depth?: unknown;
      hair?: unknown;
    } | null;
    const list = (v: unknown) =>
      Array.isArray(v) ? v.map((x) => Number(x) / FINE) : undefined;
    const points = list(kept?.points),
      depth = list(kept?.depth);
    return {
      faceOn: kept?.faceOn !== false,
      found:
        goodPoints(points) &&
        depth?.length === FACE_POINTS &&
        depth.every((v) => Math.abs(v) < 2)
          ? { points, depth, hair: openMask(kept?.hair) }
          : undefined,
    };
  } catch {
    return { faceOn: true, found: undefined };
  }
}
export function keepFit(storage: SaveStorage, { faceOn, found }: Fit): void {
  try {
    storage.setItem(
      FIT_KEY,
      JSON.stringify({
        faceOn,
        ...(found && {
          points: whole(found.points),
          depth: whole(found.depth),
          hair: found.hair && packMask(found.hair),
        }),
      }),
    );
  } catch {
    // Then the face is looked for again the next time.
  }
}
