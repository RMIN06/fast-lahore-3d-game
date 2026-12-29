// The map of baked light (public/world/light.bin): its points, and how they are written down.
// Made by scripts/bake-light.ts, read by src/realism/baked-light.ts. Plain numbers, no three.js.

/** First point (m), number of points, metres between them, and how many heights. */
export const LIGHT_GRID = {
  x0: -53,
  z0: -51,
  nx: 226,
  nz: 334,
  step: 1,
  layers: 11,
} as const;

/** Heights lie close together near the ground, where people and doors are, and far apart above. */
const FIRST = 1.3,
  GROWS = 1.32,
  UNDER = 0.95;
export const heightOf = (layer: number): number =>
  FIRST * GROWS ** layer - UNDER;
/** The same the other way round, for the shader: the layer of a height. */
export const LAYER_GLSL = (y: string): string =>
  `(log2(max(${y} + ${UNDER.toFixed(2)}, ${FIRST.toFixed(2)})) - ${Math.log2(FIRST).toFixed(5)}) * ${(1 / Math.log2(GROWS)).toFixed(5)}`;

/** The strongest light of lamps, and of windows and doors, that the map can hold. */
export const LAMP_FULL = 0.3,
  GLOW_FULL = 1;

/**
 * Eight numbers for each point: share of the whole sphere that is open sky (0..0.5), that sky's
 * direction (x, y, z, times its share), sunny brick and sunny lawn around (share of the sphere),
 * lamps, lit windows and doors.
 */
export interface LightGrid {
  values: Float32Array;
  /** 1 inside rooms, which have their own light. */
  inside: Uint8Array;
}

const COUNT = LIGHT_GRID.nx * LIGHT_GRID.nz * LIGHT_GRID.layers;
/** Stored in 64 steps each: enough for light this soft, and it packs far better than 256. */
export const NUMBERS = 8;
const byte = (v: number) => Math.min(255, Math.max(0, Math.round(v * 255)));

/** As bytes 0..255 for the chip, in the order of the file: each of the eight numbers on its own. */
function bytesOf({ values, inside }: LightGrid): Uint8Array {
  const out = new Uint8Array(COUNT * 8);
  for (let i = 0; i < COUNT; i += 1) {
    const at = (k: number) => values[i * 8 + k]!;
    const row = inside[i]
      ? [255, 128, 255, 128, 0, 0, 0, 0]
      : [
          byte(at(0) * 2),
          byte(at(1) * 2 + 0.5),
          byte(at(2) * 2 + 0.5),
          byte(at(3) * 2 + 0.5),
          byte(at(4) * 2),
          byte(at(5) * 2),
          byte(Math.sqrt(at(6) / LAMP_FULL)),
          byte(Math.sqrt(at(7) / GLOW_FULL)),
        ];
    row.forEach((v, k) => (out[k * COUNT + i] = v));
  }
  return out;
}

const { nx, nz, layers } = LIGHT_GRID;

/**
 * Goes through one of the eight numbers point by point. `each` gets a point and what is
 * expected there from the ones before it: only the difference is written, which is mostly zero.
 * As pictures do it (PNG calls this "average"), so that soft slopes cost nothing.
 */
function walk(b: Uint8Array, each: (n: number, guess: number) => void): void {
  let n = 0;
  for (let y = 0; y < layers; y += 1)
    for (let z = 0; z < nz; z += 1)
      for (let x = 0; x < nx; x += 1, n += 1) {
        if (z && x) {
          const g =
            (3 * (b[n - 1]! + b[n - nx]!) - 2 * b[n - nx - 1]! + 2) >> 2;
          each(n, g < 0 ? 0 : g > 63 ? 63 : g);
        } else each(n, x ? b[n - 1]! : z ? b[n - nx]! : 0);
      }
}

/** Writes the map as a file; it is served packed (src/world/packed.ts). */
export function encodeLight(grid: LightGrid): Uint8Array {
  const all = bytesOf(grid).map((v) => Math.round((v * 63) / 255)),
    out = new Uint8Array(all.length);
  for (let k = 0; k < NUMBERS; k += 1) {
    const b = all.subarray(k * COUNT, (k + 1) * COUNT),
      to = out.subarray(k * COUNT, (k + 1) * COUNT);
    walk(b, (n, guess) => (to[n] = (b[n]! - guess) & 63));
  }
  return out;
}

/**
 * On the chip the heights lie side by side in one flat picture, the first four numbers in its
 * upper half and the others below. A flat one, because a shader that is made without it (some
 * things of the small games) may then still draw; one with depth would stop it.
 */
export const ACROSS = 4,
  DOWN = Math.ceil(layers / ACROSS);
export const PICTURE = { width: nx * ACROSS, height: nz * DOWN * 2 } as const;

/** Where a point starts in the picture (in bytes); `number` is one of the eight. */
export const texel = (
  x: number,
  layer: number,
  z: number,
  number: number,
): number => {
  const row = ((number >> 2) * DOWN + Math.floor(layer / ACROSS)) * nz + z;
  return (row * PICTURE.width + (layer % ACROSS) * nx + x) * 4 + (number & 3);
};

export const emptyLight = (): Uint8Array<ArrayBuffer> =>
  new Uint8Array(PICTURE.width * PICTURE.height * 4);

/** Reads one of the eight numbers (0..7) of the file into the picture. */
export function decodeLight(
  file: Uint8Array,
  number: number,
  picture: Uint8Array,
): void {
  if (file.length !== COUNT * NUMBERS)
    throw new Error(
      `light.bin has ${file.length} bytes, not ${COUNT * NUMBERS}`,
    );
  const b = new Uint8Array(COUNT),
    from = file.subarray(number * COUNT, (number + 1) * COUNT);
  let to = 0;
  walk(b, (n, guess) => {
    const v = (from[n]! + guess) & 63,
      x = n % nx;
    if (!x)
      to = texel(0, Math.floor(n / (nx * nz)), Math.floor(n / nx) % nz, number);
    b[n] = v;
    picture[to + x * 4] = (v << 2) | (v >> 4);
  });
}
