import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
} from 'three';

// The surface pictures show about 1 to 3 mm in a point: near the feet that is a blur. This
// small picture is laid over all of them there: grains, pits and specks. It is computed when
// the game starts (nothing to download) and repeats without a seam.

const SIZE = 256;

/** Smooth noise 0..1 that repeats after `cells` cells. */
function noise(cells: number, random: () => number) {
  const grid = Float32Array.from({ length: cells * cells }, random);
  const soft = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const u = (x / SIZE) * cells,
      v = (y / SIZE) * cells,
      i = Math.floor(u),
      j = Math.floor(v),
      f = soft(u - i),
      g = soft(v - j),
      at = (a: number, b: number) => grid[(b % cells) * cells + (a % cells)]!;
    const top = at(i, j) + (at(i + 1, j) - at(i, j)) * f,
      low = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * f;
    return top + (low - top) * g;
  };
}

/** Bytes of the picture: slope across, slope down, light and dark, gloss. 128 = no change. */
export function grainData(): Uint8Array<ArrayBuffer> {
  let seed = 20261229;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const layers = [
      [12, 0.2],
      [26, 0.24],
      [57, 0.28],
      [128, 0.28],
    ].map(([cells, share]) => ({ at: noise(cells!, random), share: share! })),
    pits = noise(44, random),
    gloss = noise(18, random);
  const high = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y += 1)
    for (let x = 0; x < SIZE; x += 1) {
      let h = 0;
      for (const l of layers) h += l.at(x, y) * l.share;
      // Single small holes, as in cast stone and brick.
      high[y * SIZE + x] = h - 0.5 * Math.max(0, pits(x, y) - 0.78);
    }
  const out = new Uint8Array(SIZE * SIZE * 4),
    byte = (v: number) => Math.max(0, Math.min(255, Math.round(128 + v * 127)));
  let mean = 0;
  for (const h of high) mean += h / high.length;
  for (let y = 0; y < SIZE; y += 1)
    for (let x = 0; x < SIZE; x += 1) {
      const at = (a: number, b: number) =>
        high[((b + SIZE) % SIZE) * SIZE + ((a + SIZE) % SIZE)]!;
      const i = (y * SIZE + x) * 4;
      out[i] = byte((at(x - 1, y) - at(x + 1, y)) * 2.2);
      out[i + 1] = byte((at(x, y - 1) - at(x, y + 1)) * 2.2);
      out[i + 2] = byte((at(x, y) - mean) * 2.4);
      out[i + 3] = byte((gloss(x, y) - 0.5) * 1.1 + (at(x, y) - mean));
    }
  return out;
}

export function grainPicture(): DataTexture {
  const t = new DataTexture(grainData(), SIZE, SIZE, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Side of the square that the picture covers (m). */
export const GRAIN_M = 0.42;
