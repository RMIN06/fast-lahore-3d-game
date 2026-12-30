import type { Pixels } from './look-from-picture';
import { FACE_POINTS, SHEET } from './own-face';

// The head of the own figure takes the measures of the player's own picture, and gets
// the hair that is seen in it. The finder also tells how deep each point of the face is:
// with that the head of the picture is turned to the front, so a picture from below or a
// little from the side does as well. What is left between it and the head of the figure
// is the difference of two faces: by so much the head is shaped (`shapeOf`). The hair is a
// shell round the skull, as high and wide as the outline in the picture (`hairOf`).
//
// Head space (m): x to the right of the picture, y up from the eyes, z out of the face.

/** How much of each point of a picture is hair, 0 to 255. */
export interface Mask {
  width: number;
  height: number;
  data: Uint8Array;
}
/** What the finder has seen in a picture. */
export interface Found {
  /** x and y in turn, as shares of the picture. */
  points: number[];
  /** Towards the camera, in shares of the width. */
  depth: number[];
  hair?: Mask | undefined;
}
/** The skin of a head in head space. */
export interface Skull {
  at: Float32Array;
  index: Uint32Array;
}

const clamp = (x: number, lo = 0, hi = 1) => Math.min(Math.max(x, lo), hi);
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
type V3 = [number, number, number];

/** How far out the skin is over each point of the front (m). */
export function depthsOf(
  head: readonly number[],
  { at, index }: Skull,
): number[] {
  const out: number[] = [];
  for (let i = 0; i < FACE_POINTS; i += 1) {
    const x = head[i * 2]!,
      y = head[i * 2 + 1]!;
    let best = -Infinity,
      near = Infinity,
      beside = 0;
    for (let t = 0; t < index.length; t += 3) {
      const a = index[t]! * 3,
        b = index[t + 1]! * 3,
        c = index[t + 2]! * 3;
      const ax = at[a]! - x,
        ay = at[a + 1]! - y,
        bx = at[b]! - x,
        by = at[b + 1]! - y,
        cx = at[c]! - x,
        cy = at[c + 1]! - y;
      const d = ax * ax + ay * ay + (at[a + 2]! > 0 ? 0 : 0.01);
      if (d < near) {
        near = d;
        beside = at[a + 2]!;
      }
      const u = bx * cy - cx * by,
        v = cx * ay - ax * cy,
        w = ax * by - bx * ay,
        sum = u + v + w;
      if (Math.abs(sum) < 1e-12) continue;
      if (u / sum < 0 || v / sum < 0 || w / sum < 0) continue;
      best = Math.max(
        best,
        (u * at[a + 2]! + v * at[b + 2]! + w * at[c + 2]!) / sum,
      );
    }
    out.push(best > -0.05 ? best : beside);
  }
  return out;
}

/** Turn, size and place that bring the face of the picture onto the head. */
export interface Pose {
  size: number;
  /** Rows of the turn. */
  turn: readonly [V3, V3, V3];
  from: V3;
  to: V3;
}

/** The best turn, size and place for these two clouds of points (Horn 1987). */
export function poseOf(a: readonly V3[], b: readonly V3[]): Pose {
  const mean = (l: readonly V3[]) =>
    [0, 1, 2].map((k) => l.reduce((s, p) => s + p[k]!, 0) / l.length) as V3;
  const from = mean(a),
    to = mean(b);
  const s = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  let wide = 0;
  a.forEach((p, i) => {
    for (let j = 0; j < 3; j += 1) {
      wide += (p[j]! - from[j]!) ** 2;
      for (let k = 0; k < 3; k += 1)
        s[j * 3 + k]! += (p[j]! - from[j]!) * (b[i]![k]! - to[k]!);
    }
  });
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = s as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const n = [
    [xx + yy + zz, yz - zy, zx - xz, xy - yx],
    [yz - zy, xx - yy - zz, xy + yx, zx + xz],
    [zx - xz, xy + yx, yy - xx - zz, yz + zy],
    [xy - yx, zx + xz, yz + zy, zz - xx - yy],
  ];
  // Largest eigenvector: the matrix is moved so far that the largest is also the strongest.
  const lift = Math.max(
    ...n.map((r) => r.reduce((m, v) => m + Math.abs(v), 0)),
  );
  let q = [1, 0.01, 0.01, 0.01];
  for (let i = 0; i < 400; i += 1) {
    const r = n.map((row, k) =>
      row.reduce((m, v, j) => m + v * q[j]!, lift * q[k]!),
    );
    const l = Math.hypot(...r) || 1;
    q = r.map((v) => v / l);
  }
  const [w, x, y, z] = q as [number, number, number, number];
  const turn: [V3, V3, V3] = [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ];
  let along = 0;
  for (let j = 0; j < 3; j += 1)
    for (let k = 0; k < 3; k += 1) along += turn[j]![k]! * s[k * 3 + j]!;
  return { size: along / (wide || 1), turn, from, to };
}
/** From the space of the picture to that of the head. */
const ahead = ({ size, turn, from, to }: Pose, p: V3): V3 =>
  turn.map(
    (r, k) =>
      to[k]! +
      size *
        (r[0] * (p[0] - from[0]) +
          r[1] * (p[1] - from[1]) +
          r[2] * (p[2] - from[2])),
  ) as V3;
/** And back: where in the picture (px) something on the head is. */
export const inPicture = (
  { size, turn, from, to }: Pose,
  x: number,
  y: number,
  z: number,
) => {
  const d = [x - to[0], y - to[1], z - to[2]];
  const back = (k: 0 | 1) =>
    (turn[0][k] * d[0]! + turn[1][k] * d[1]! + turn[2][k] * d[2]!) / size +
    from[k];
  return [back(0), -back(1)] as const;
};

/** Points of the grid of the shape, each way, over the sheet of own-face.ts. */
export const SHAPE_SIZE = 64;
export interface Shape {
  pose: Pose;
  /** By how much the head is shaped (m), four numbers for a point; row 0 is the lowest. */
  grid: Float32Array;
}
/** The most a point of the head is moved (m). */
const MOST = 0.02;
/** Both halves of a face are nearly alike: what is not comes mostly from the turn of the head. */
const ALIKE = 0.7;
/** The finder is less sure of what is near and far. */
const DEEP = 0.65;

/** The difference between the face of the picture and this head. */
export function shapeOf(
  { points, depth }: Pick<Found, 'points' | 'depth'>,
  { width, height }: Pick<Pixels, 'width' | 'height'>,
  head: readonly number[],
  deep: readonly number[],
): Shape {
  const seen: V3[] = [],
    mine: V3[] = [];
  for (let i = 0; i < FACE_POINTS; i += 1) {
    seen.push([
      points[i * 2]! * width,
      -points[i * 2 + 1]! * height,
      depth[i]! * width,
    ]);
    mine.push([head[i * 2]!, head[i * 2 + 1]!, deep[i]!]);
  }
  const pose = poseOf(seen, mine);
  const off = seen.map((p, i) => {
    const q = ahead(pose, p);
    return q.map((v, k) => v - mine[i]![k]!) as V3;
  });
  const twin = mine.map(([x, y]) => {
    let best = 0,
      near = Infinity;
    mine.forEach((q, j) => {
      const d = (q[0] + x) ** 2 + (q[1] - y) ** 2;
      if (d < near) [near, best] = [d, j];
    });
    return best;
  });
  const by = off.map((d, i) => {
    const o = off[twin[i]!]!,
      m = ALIKE / 2;
    const v: V3 = [
      d[0] * (1 - m) - o[0] * m,
      d[1] * (1 - m) + o[1] * m,
      (d[2] * (1 - m) + o[2] * m) * DEEP,
    ];
    const l = Math.hypot(...v);
    const k = l > 1e-6 ? (MOST * Math.tanh(l / MOST)) / l : 1;
    return v.map((c) => c * k) as V3;
  });
  const n = SHAPE_SIZE,
    grid = new Float32Array(n * n * 4);
  for (let r = 0; r < n; r += 1)
    for (let c = 0; c < n; c += 1) {
      const x = (((c + 0.5) / n) * 2 - 1) * SHEET.side,
        y = ((r + 0.5) / n) * (SHEET.up + SHEET.down) - SHEET.down;
      let sum = 0,
        near = Infinity;
      const v = [0, 0, 0];
      for (let i = 0; i < FACE_POINTS; i += 1) {
        const d = (mine[i]![0] - x) ** 2 + (mine[i]![1] - y) ** 2;
        near = Math.min(near, d);
        const w = Math.exp(-d / (2 * 0.006 ** 2)) + 1e-7 / (d * 1e4 + 0.01);
        sum += w;
        for (let k = 0; k < 3; k += 1) v[k]! += by[i]![k]! * w;
      }
      const fade = Math.exp(
        -((Math.max(0, Math.sqrt(near) - 0.006) / 0.032) ** 2),
      );
      for (let k = 0; k < 3; k += 1)
        grid[(r * n + c) * 4 + k] = (v[k]! / sum) * fade;
      grid[(r * n + c) * 4 + 3] = 1;
    }
  return { pose, grid };
}
/** The face is shaped wholly, the back of the head not at all; between them the sides go along (m). */
export const SHAPED = { none: -0.04, all: 0.06 } as const;

/** Shapes a head on the processor, as the shader of realism/own-face.ts does. */
export function shaped(at: Float32Array, { grid }: Shape): Float32Array {
  const out = at.slice(),
    n = SHAPE_SIZE;
  for (let i = 0; i < at.length; i += 3) {
    const c = clamp(((at[i]! / SHEET.side + 1) / 2) * n - 0.5, 0, n - 1.001),
      r = clamp(
        ((at[i + 1]! + SHEET.down) / (SHEET.up + SHEET.down)) * n - 0.5,
        0,
        n - 1.001,
      );
    const w = smooth(SHAPED.none, SHAPED.all, at[i + 2]!);
    const [c0, r0] = [Math.floor(c), Math.floor(r)];
    const [u, v] = [c - c0, r - r0];
    for (let k = 0; k < 3; k += 1) {
      const g = (a: number, b: number) =>
        grid[((r0 + b) * n + c0 + a) * 4 + k]!;
      out[i + k]! +=
        w *
        ((g(0, 0) * (1 - u) + g(1, 0) * u) * (1 - v) +
          (g(0, 1) * (1 - u) + g(1, 1) * u) * v);
    }
  }
  return out;
}

// ---------------------------------------------------------------- the hair

/** Once round the head (from the face, over the right of the picture), and from the top down. */
export const HAIR_GRID = { round: 72, down: 36 } as const;
/** The picture of the hair; the upper half is for the loose strands. */
export const HAIR_SHEET = { width: 1024, height: 512 } as const;
/** Both halves keep this far from each other: seen from afar they would mix. */
const RIM = 0.05;
/** From the top this far down (rad). */
const LOW = 2.25;
/** Middle of the skull over the eyes and behind them (m). */
const MIDDLE = { y: 0.03 } as const;
/** Loose strands lie this far over the rest (m). */
const LOOSE = 0.0035;

export interface Hair {
  /** Head space, for `round + 1` by `down + 1` points, twice: the hair and the loose strands. */
  position: Float32Array;
  uv: Float32Array;
  index: Uint16Array;
  /** Light and shade of the strands, red alone matters; alpha says where hair is. */
  sheet: Uint8Array<ArrayBuffer>;
}

/** How much hair is there, 0 to 1; x and y as shares of the picture. */
export const maskAt = (m: Mask, x: number, y: number) => {
  const c = clamp(x * m.width - 0.5, 0, m.width - 1.001),
    r = clamp(y * m.height - 0.5, 0, m.height - 1.001);
  const [c0, r0] = [Math.floor(c), Math.floor(r)];
  const [u, v] = [c - c0, r - r0];
  const g = (a: number, b: number) => m.data[(r0 + b) * m.width + c0 + a]!;
  return (
    ((g(0, 0) * (1 - u) + g(1, 0) * u) * (1 - v) +
      (g(0, 1) * (1 - u) + g(1, 1) * u) * v) /
    255
  );
};

/** Where hair ends at the side and at the back (m from the eyes), by the way round (degrees). */
const EDGE: readonly (readonly [number, number])[] = [
  [0, 0.03],
  [55, 0.026],
  [68, 0.02],
  [78, -0.012],
  [86, -0.026],
  [93, -0.02],
  [98, 0.004],
  [110, 0.008],
  [122, -0.02],
  [135, -0.045],
  [180, -0.062],
];
const edgeAt = (deg: number) => {
  let i = 0;
  while (i < EDGE.length - 2 && EDGE[i + 1]![0] < deg) i += 1;
  const [a, b] = [EDGE[i]!, EDGE[i + 1]!];
  return a[1] + (b[1] - a[1]) * smooth(a[0], b[0], deg);
};
const noise = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const soft = (x: number, seed: number) => {
  const i = Math.floor(x),
    t = x - i;
  return (
    noise(i + seed * 57) * (1 - t * t * (3 - 2 * t)) +
    noise(i + 1 + seed * 57) * t * t * (3 - 2 * t)
  );
};
const median = (l: number[]) => l.sort((a, b) => a - b)[l.length >> 1];

/** The hair of the picture round this (already shaped) head; nothing: there is none to be seen. */
export function hairOf(
  picture: Pixels,
  mask: Mask,
  pose: Pose,
  { at, index }: Skull,
): Hair | undefined {
  const { width, height, data } = picture;
  const share = (x: number, y: number, z: number) => {
    const [px, py] = inPicture(pose, x, y, z);
    return [px / width, py / height] as const;
  };
  // The middle of the skull between brow and back of the head.
  let [front, back] = [-1, 1];
  for (let i = 0; i < at.length; i += 3)
    if (Math.abs(at[i + 1]! - MIDDLE.y) < 0.02) {
      front = Math.max(front, at[i + 2]!);
      back = Math.min(back, at[i + 2]!);
    }
  const zc = (front + back) / 2;
  const { round, down } = HAIR_GRID,
    cols = round + 1,
    rows = down + 1;
  const way = (c: number, r: number): V3 => {
    const a = (c / round) * Math.PI * 2,
      p = (r / down) * LOW;
    return [Math.sin(p) * Math.sin(a), Math.cos(p), Math.sin(p) * Math.cos(a)];
  };
  /** How far out the skin is in each direction. */
  let skin = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r += 1)
    for (let c = 0; c < cols; c += 1) {
      const d = way(c, r);
      let far = 0;
      for (let t = 0; t < index.length; t += 3) {
        const [a, b, e] = [index[t]! * 3, index[t + 1]! * 3, index[t + 2]! * 3];
        const ax = at[a]!,
          ay = at[a + 1]! - MIDDLE.y,
          az = at[a + 2]! - zc;
        const e1x = at[b]! - ax,
          e1y = at[b + 1]! - MIDDLE.y - ay,
          e1z = at[b + 2]! - zc - az;
        const e2x = at[e]! - ax,
          e2y = at[e + 1]! - MIDDLE.y - ay,
          e2z = at[e + 2]! - zc - az;
        const hx = d[1] * e2z - d[2] * e2y,
          hy = d[2] * e2x - d[0] * e2z,
          hz = d[0] * e2y - d[1] * e2x;
        const det = e1x * hx + e1y * hy + e1z * hz;
        if (Math.abs(det) < 1e-12) continue;
        const u = -(ax * hx + ay * hy + az * hz) / det;
        if (u < 0 || u > 1) continue;
        const qx = -ay * e1z + az * e1y,
          qy = -az * e1x + ax * e1z,
          qz = -ax * e1y + ay * e1x;
        const v = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
        if (v < 0 || u + v > 1) continue;
        const l = (e2x * qx + e2y * qy + e2z * qz) / det;
        if (l > far && l < 0.2) far = l;
      }
      skin[r * cols + c] = far;
    }
  // Ears stick out, and a gap has no skin: the smallest of the neighbours that are there, then softened.
  const wrap = (c: number) => ((c % round) + round) % round;
  const over = (pick: (l: number[]) => number, reach: number) => {
    const next = new Float32Array(skin.length);
    for (let r = 0; r < rows; r += 1)
      for (let c = 0; c < cols; c += 1) {
        const l: number[] = [];
        for (let a = -reach; a <= reach; a += 1)
          for (let b = -1; b <= 1; b += 1) {
            const v = skin[clamp(r + b, 0, down) * cols + wrap(c + a)]!;
            if (v > 0.03) l.push(v);
          }
        next[r * cols + c] = l.length ? pick(l) : 0.09;
      }
    skin = next;
  };
  const before = skin.slice();
  over((l) => Math.min(...l), 3);
  // Only beside the ears: everywhere else the skin stays where it is, and nothing of it looks out.
  const ear = (c: number, r: number) => {
    const d = way(c, r),
      deg = (Math.atan2(Math.abs(d[0]), d[2]) * 180) / Math.PI,
      y = MIDDLE.y + d[1] * 0.08;
    return deg > 76 && deg < 128 && y < 0.035 && y > -0.075;
  };
  for (let r = 0; r < rows; r += 1)
    for (let c = 0; c < cols; c += 1) {
      const i = r * cols + c;
      if (before[i]! > 0.03 && !ear(c, r)) skin[i] = before[i]!;
    }
  // Under its hair the skull is roughly made: hair lies on it without corners, and nowhere in it.
  const firm = skin.slice();
  const mean = (l: number[]) => l.reduce((m, v) => m + v, 0) / l.length;
  for (let i = 0; i < 4; i += 1) over(mean, 2);
  const even = skin.slice();
  skin = firm.map((v, i) => 0.05 + Math.max(0, v - even[i]!));
  over((l) => Math.max(...l), 2);
  over(mean, 2);
  over(mean, 1);
  skin = skin.map((v, i) => even[i]! + v - 0.05);

  // The outline: how far out hair is seen in each direction of the picture, from the top (0) to both sides.
  const STEPS = 90,
    REACH = 2.0;
  const place = (i: number) => (i / STEPS) * 2 * REACH - REACH;
  const bare = new Float32Array(STEPS + 1),
    out: (number | undefined)[] = [];
  for (let r = 0; r < rows; r += 1)
    for (let c = 0; c < cols; c += 1) {
      const d = way(c, r),
        l = skin[r * cols + c]!;
      const i = Math.round(
        ((Math.atan2(d[0], d[1]) + REACH) / (2 * REACH)) * STEPS,
      );
      const flat = Math.hypot(d[0], d[1]) * l;
      for (let k = Math.max(0, i - 2); k <= Math.min(STEPS, i + 2); k += 1)
        bare[k] = Math.max(bare[k]!, flat);
    }
  let hits = 0;
  for (let i = 0; i <= STEPS; i += 1) {
    const a = place(i);
    let far: number | undefined = 0;
    for (let l = 0.05; l < bare[i]! + 0.085; l += 0.0015) {
      const [x, y] = share(Math.sin(a) * l, MIDDLE.y + Math.cos(a) * l, zc);
      if (x < 0.004 || x > 0.996 || y < 0.004) {
        // The picture ends before the hair does.
        if (far > l - 0.006) far = undefined;
        break;
      }
      if (maskAt(mask, x, y) > 0.5) far = l;
    }
    if (far !== undefined && far > bare[i]! - 0.02 && Math.abs(a) < 1.3)
      hits += 1;
    out.push(far === undefined ? undefined : far - bare[i]!);
  }
  if (hits < STEPS * 0.3) return undefined;
  const known = out.filter((v): v is number => v !== undefined && v > 0);
  const usual = median([...known]) ?? 0.015;
  let thick = out.map((v) => clamp(v ?? usual, 0.004, 0.075));
  thick = thick.map((_, i) => median(thick.slice(Math.max(0, i - 1), i + 2))!);
  thick = thick.map(
    (v, i) => (v * 2 + (thick[i - 1] ?? v) + (thick[i + 1] ?? v)) / 4,
  );
  const thickAt = (a: number) => {
    const f = clamp(((a + REACH) / (2 * REACH)) * STEPS, 0, STEPS - 0.001),
      i = Math.floor(f);
    return thick[i]! + (thick[i + 1]! - thick[i]!) * (f - i);
  };
  const crown =
    [-0.6, -0.3, 0, 0.3, 0.6].reduce((s, a) => s + thickAt(a), 0) / 5;

  // Where the hair begins over the forehead, for each step across.
  const LINE = 41,
    line = Array.from({ length: LINE }, (_, i) => {
      const x = ((i / (LINE - 1)) * 2 - 1) * 0.08;
      let y = 0.115;
      for (; y > 0.02; y -= 0.0015) {
        const z = front - 1.6 * x * x * 6 - Math.max(0, y - 0.03) * 0.35;
        const [u, v] = share(x, y, z);
        if (v > 0.002 && y < 0.1 && maskAt(mask, u, v) < 0.4) break;
      }
      return y;
    });
  const lineAt = (x: number) => {
    const f = clamp((x / 0.08 + 1) / 2, 0, 0.9999) * (LINE - 1),
      i = Math.floor(f);
    return line[i]! + (line[i + 1]! - line[i]!) * (f - i);
  };

  const n = cols * rows,
    position = new Float32Array(n * 2 * 3),
    uv = new Float32Array(n * 2 * 2);
  for (let r = 0; r < rows; r += 1)
    for (let c = 0; c < cols; c += 1) {
      const d = way(c, r),
        l = skin[r * cols + c]!,
        flat = Math.hypot(d[0], d[1]);
      const y = MIDDLE.y + d[1] * l;
      const rim = thickAt(Math.atan2(d[0], d[1]));
      // At the back it is about as full as on top, and thinner down to the neck.
      const behind = crown * 0.75 * smooth(-0.075, 0.03, y) + 0.003;
      const infront = Math.max(
        0.004,
        (crown * 0.55 + rim * 0.45) *
          smooth(-0.004, 0.034, y - lineAt(d[0] * l)),
      );
      const k = smooth(0.45, 0.97, flat);
      let t = rim * k + (d[2] > 0 ? infront : behind) * (1 - k);
      // Beside and under the ears it lies on the head.
      const deg =
        (Math.acos(clamp(d[2] / (Math.hypot(d[0], d[2]) || 1), -1, 1)) * 180) /
        Math.PI;
      t = Math.max(0.003, t * smooth(-0.02, 0.035, y - edgeAt(deg)) + 0.003);
      const i = r * cols + c;
      for (const [turn, add] of [
        [0, 0],
        [n, LOOSE],
      ] as const) {
        const far = l + t + add * smooth(0.004, 0.015, t);
        position.set(
          [d[0] * far, MIDDLE.y + d[1] * far, zc + d[2] * far],
          (turn + i) * 3,
        );
        uv.set(
          [c / round, (RIM + (r / down) * (1 - 2 * RIM) + (turn ? 1 : 0)) / 2],
          (turn + i) * 2,
        );
      }
    }
  const faces: number[] = [];
  for (const add of [0, n])
    for (let r = 0; r < down; r += 1)
      for (let c = 0; c < round; c += 1) {
        const a = add + r * cols + c;
        faces.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
      }

  return {
    position,
    uv,
    index: new Uint16Array(faces),
    sheet: paint(mask, share, position, zc),
  };

  /** Strands: those of the picture in front, own ones where the picture does not see. */
  function paint(
    m: Mask,
    find: typeof share,
    place: Float32Array,
    middle: number,
  ) {
    const { width: W, height: H } = HAIR_SHEET,
      half = H / 2;
    const lum = (x: number, y: number) => {
      const px = clamp(Math.round(x * width - 0.5), 0, width - 1),
        py = clamp(Math.round(y * height - 0.5), 0, height - 1),
        i = (py * width + px) * 4;
      return (
        ((data[i]! * 0.3 + data[i + 1]! * 0.59 + data[i + 2]! * 0.11) / 255) **
        2.2
      );
    };
    const all: number[] = [];
    for (let r = 0; r < m.height; r += 1)
      for (let c = 0; c < m.width; c += 1)
        if (m.data[r * m.width + c]! > 230)
          all.push(lum((c + 0.5) / m.width, (r + 0.5) / m.height));
    all.sort((a, b) => a - b);
    const mid = all[all.length >> 1] ?? 0.05,
      low = (all[Math.floor(all.length * 0.05)] ?? 0) * 0.7;
    const sheet = new Uint8Array(W * H * 4);
    for (let y = 0; y < half; y += 1)
      for (let x = 0; x < W; x += 1) {
        const u = ((x + 0.5) / W) * round,
          v = clamp(((y + 0.5) / half - RIM) / (1 - 2 * RIM), 0, 0.9999) * down;
        const c = Math.min(round - 1, Math.floor(u)),
          r = Math.min(down - 1, Math.floor(v));
        const [s, t] = [u - c, v - r];
        const g = (k: number) =>
          (place[(r * cols + c) * 3 + k]! * (1 - s) +
            place[(r * cols + c + 1) * 3 + k]! * s) *
            (1 - t) +
          (place[((r + 1) * cols + c) * 3 + k]! * (1 - s) +
            place[((r + 1) * cols + c + 1) * 3 + k]! * s) *
            t;
        const [px, py, pz] = [g(0), g(1), g(2)];
        const d = way(u, v);
        const [sx, sy] = find(px, py, pz);
        const there = sx > 0.005 && sx < 0.995 && sy > 0.005 && sy < 0.995;
        const hair = there ? maskAt(m, sx, sy) : 1;
        const deg =
          (Math.acos(clamp(d[2] / (Math.hypot(d[0], d[2]) || 1), -1, 1)) *
            180) /
          Math.PI;
        // Own strands: they run down from the crown.
        const lane = u / round;
        const own =
          0.55 +
          0.5 * soft(lane * 190 + soft(v * 0.35, 3) * 2.2, 1) +
          0.35 * soft(lane * 420 + soft(v * 0.5, 5) * 1.6, 2) -
          0.25 * soft(lane * 34 + v * 0.12, 4);
        let shade = own;
        const seen = there
          ? smooth(0.2, 0.6, d[2] + Math.max(0, d[1]) * 0.35) *
            smooth(0.55, 0.9, hair)
          : 0;
        if (seen > 0)
          shade +=
            (clamp(
              (lum(sx, sy) - low) / Math.max(mid - low, 0.002),
              0.25,
              2.4,
            ) -
              shade) *
            seen;
        const i = (y * W + x) * 4;
        // In front the picture says where hair is; at the sides and behind the edge of a haircut.
        // The edge is not cut: it thins out into strands of different length.
        const long = soft(lane * 300, 7) * 0.7 + soft(lane * 90, 8) * 0.3;
        const thin = (x: number) => smooth(-0.12, 0.12, x - long);
        const cut = thin((py - edgeAt(deg) + 0.008) / 0.016);
        const face = smooth(68, 52, deg) * (pz > middle ? 1 : 0);
        const a =
          (1 - face) * cut +
          face * thin((hair - 0.08) / 0.55) * smooth(0.0, 0.02, py + 0.03);
        const tone = clamp(shade * 0.4) * 255;
        sheet.set([tone, tone, tone, Math.round(clamp(a) * 255)], i);
        // Loose strands: every few lanes one, and none near the edge.
        const strand = smooth(
          0.5,
          0.75,
          soft(lane * 330 + soft(v * 0.4, 9) * 3, 11),
        );
        sheet.set(
          [tone, tone, tone, Math.round(clamp(a * 1.2 - 0.2) * strand * 255)],
          i + half * W * 4,
        );
      }
    return sheet;
  }
}
