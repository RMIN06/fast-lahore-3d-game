// Where the puddles are: the same waves as in the ground shader
// (lights_physical_fragment in src/realism/atmosphere.ts).

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 0 no water .. 1 deep, on flat ground at (x, z) when it is `wet` (0..1). */
export function puddleAt(x: number, z: number, wet = 1): number {
  const pool =
    Math.sin(x * 0.83 + 1.7 * Math.sin(z * 0.47)) *
      Math.sin(z * 0.71 + 1.3 * Math.sin(x * 0.59)) +
    0.35 * Math.sin(x * 2.9 + z * 1.7) * Math.sin(z * 3.3 - x);
  return smoothstep(0.32, 0.6, pool) * wet;
}
