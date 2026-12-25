// Where water stands on the ground when it rains: the same noise on the graphics
// chip (src/realism/atmosphere.ts) and here, so that rules, feet and wheels agree
// with the picture. Pure.

/** Side of the noise lattice; the pattern repeats after this many cells. */
export const LATTICE = 256;

/** The random numbers of `nHash` in atmosphere.ts at whole points, 0..255. */
export const LATTICE_DATA: Uint8Array<ArrayBuffer> = (() => {
  const f = Math.fround,
    fract = (v: number) => f(v - Math.floor(v)),
    data = new Uint8Array(LATTICE * LATTICE);
  for (let y = 0; y < LATTICE; y++)
    for (let x = 0; x < LATTICE; x++) {
      // Signed, because the campus lies on both sides of the origin; 32-bit steps as on the graphics chip.
      const a = fract(f((x < LATTICE / 2 ? x : x - LATTICE) * f(123.34))),
        b = fract(f((y < LATTICE / 2 ? y : y - LATTICE) * f(345.45)));
      const d = f(f(a * f(a + f(34.345))) + f(b * f(b + f(34.345))));
      data[y * LATTICE + x] = Math.round(fract(f(f(a + d) * f(b + d))) * 255);
    }
  return data;
})();

const smooth = (t: number) => t * t * (3 - 2 * t);
const smoothstep = (a: number, b: number, x: number) =>
  smooth(Math.max(0, Math.min(1, (x - a) / (b - a))));
const at = (x: number, y: number) =>
  LATTICE_DATA[(y & (LATTICE - 1)) * LATTICE + (x & (LATTICE - 1))]! / 255;

/** Smooth noise 0..1, one lattice cell per metre: `nValue` of the shaders. */
export function noise(x: number, y: number): number {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = smooth(x - i),
    v = smooth(y - j);
  const a = at(i, j) + (at(i + 1, j) - at(i, j)) * u,
    b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * u;
  return a + (b - a) * v;
}

/** Hollows of the ground: the higher, the sooner water stands there. */
const hollow = (x: number, z: number) =>
  0.55 * noise(x * 0.23, z * 0.23) +
  0.32 * noise(x * 0.61 + 11, z * 0.61 + 11) +
  0.13 * noise(x * 1.9 + 5, z * 1.9 + 5);
/** Water stands above this height of the noise on soaked ground; DRYER more when nearly dry. */
const LEVEL = 0.6,
  DRYER = 0.2,
  SHORE = 0.09;

/** The same in GLSL; needs `nValue`. `wet` 0..1. */
export const PUDDLE_GLSL = /* glsl */ `
float puddleAt(vec2 p, float wet){
  float h = 0.55 * nValue(p * 0.23) + 0.32 * nValue(p * 0.61 + 11.0) + 0.13 * nValue(p * 1.9 + 5.0);
  float e = ${LEVEL.toFixed(3)} + ${DRYER.toFixed(3)} * (1.0 - wet);
  return smoothstep(e, e + ${SHORE.toFixed(3)}, h) * min(1.0, wet * 5.0);
}`;

/** 0 no water .. 1 deep, on flat open ground at (x, z) when it is `wet` (0..1). */
export function puddleAt(x: number, z: number, wet = 1): number {
  if (wet <= 0) return 0;
  const e = LEVEL + DRYER * (1 - wet);
  return smoothstep(e, e + SHORE, hollow(x, z)) * Math.min(1, wet * 5);
}

/** A pool that a game puts on the ground: round with a ragged shore. */
export interface Pool {
  x: number;
  z: number;
  /** Radius (m). */
  r: number;
  /** 0..1, also without rain. */
  full: number;
}
export const POOL_GLSL = /* glsl */ `
float poolAt(vec2 p, vec4 pool){
  float d = distance(p, pool.xy) / pool.z + 0.36 * (nValue(p * 0.8 + 3.0) - 0.5) + 0.12 * (nValue(p * 2.7) - 0.5);
  return smoothstep(1.0, 0.8, d) * pool.w;
}`;
export function poolAt(x: number, z: number, p: Pool): number {
  const d =
    Math.hypot(x - p.x, z - p.z) / p.r +
    0.36 * (noise(x * 0.8 + 3, z * 0.8 + 3) - 0.5) +
    0.12 * (noise(x * 2.7, z * 2.7) - 0.5);
  return smoothstep(1, 0.8, d) * p.full;
}
