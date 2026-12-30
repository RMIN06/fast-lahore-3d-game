import type { Face, Pixels } from './look-from-picture';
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
  return { x: (l + r) / 2, y: y + 0.18 * h, w: ((r - l) / 2) * 0.96, h, score: 1 };
}

/**
 * The face as a sheet for the front of the head, RGBA, first row at the bottom as WebGL
 * wants it. `head` are the points on the body (m, from between its eyes, x to the right
 * of the picture, y up). The skin gets the tone of the rest of the body: no edge is seen.
 */
export function layFace(
  p: Pixels,
  points: readonly number[],
  head: readonly number[],
  triangles: readonly number[],
  tone: string,
  size = SHEET_SIZE,
): Uint8Array<ArrayBuffer> {
  const { width, height, data } = p;
  const want = toRgb(tone).map(linear);
  const cheek = [0, 1, 2].map((k) => {
    const seen: number[] = [];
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
          seen.push(data[(y * width + x) * 4 + k]! / 255);
        }
    return seen.sort((a, b) => a - b)[seen.length >> 1]!;
  });
  /** What every value of the picture becomes, for each colour. */
  const table = cheek.map((c, k) => {
    const gain = clamp(want[k]! / Math.max(linear(c), 0.004), 0.35, 3);
    return Float32Array.from({ length: 256 }, (_, v) =>
      clamp(back(linear(v / 255) * gain) * 255, 0, 255),
    );
  });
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
      }
  }
  // Towards the edge the face goes over into the skin of the figure.
  for (let y = 0; y < size; y += 1)
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4 + 3;
      if (!out[i]) continue;
      const hx = ((x + 0.5) / size - 0.5) * 2 * SHEET.side,
        hy = ((y + 0.5) / size) * (SHEET.up + SHEET.down) - SHEET.down;
      let near = Infinity;
      for (let k = 0; k < OVAL.length; k += 1) {
        const [a, b] = [OVAL[k]! * 2, OVAL[(k + 1) % OVAL.length]! * 2];
        const [ax, ay] = [head[a]!, head[a + 1]!],
          [bx, by] = [head[b]! - ax, head[b + 1]! - ay];
        const s = clamp(
          ((hx - ax) * bx + (hy - ay) * by) / (bx * bx + by * by || 1),
        );
        near = Math.min(near, Math.hypot(hx - ax - s * bx, hy - ay - s * by));
      }
      // The hair of the picture is not wanted on the forehead: the figure has its own.
      const sum = out[i - 3]! + out[i - 2]! + out[i - 1]!;
      const hair =
        smooth(0.03, 0.04, hy) *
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

// ---------------------------------------------------------------- what is kept

export const FIT_KEY = 'fast-lahore.own-face.v1';
/** Kept points are whole numbers: ten thousandths of the picture. */
const FINE = 10_000;
export interface Fit {
  /** The player wants the own face on the figure. */
  faceOn: boolean;
  /** Where the face is in the kept picture, so that the finder is loaded only once. */
  points: number[] | undefined;
}
export function readFit(storage: SaveStorage | undefined): Fit {
  try {
    const kept = JSON.parse(storage?.getItem(FIT_KEY) ?? '{}') as {
      faceOn?: unknown;
      points?: unknown;
    } | null;
    const points = Array.isArray(kept?.points)
      ? kept.points.map((v) => Number(v) / FINE)
      : undefined;
    return {
      faceOn: kept?.faceOn !== false,
      points: goodPoints(points) ? points : undefined,
    };
  } catch {
    return { faceOn: true, points: undefined };
  }
}
export function keepFit(storage: SaveStorage, { faceOn, points }: Fit): void {
  try {
    storage.setItem(
      FIT_KEY,
      JSON.stringify({
        faceOn,
        points: points?.map((v) => Math.round(v * FINE)),
      }),
    );
  } catch {
    // Then the face is looked for again the next time.
  }
}
