import { LITTER_GLSL } from './litter';

/**
 * State of the mown lawn at a point on the ground, shared by the ground texture and the grass
 * blades so both show the same patches: x = dryness, y = bare soil, z = brightness.
 * Needs nFbm from NOISE_GLSL (atmosphere.ts). `litterAt` knows where people walk.
 */
export const LAWN_GLSL = /* glsl */ `
${LITTER_GLSL}
/** Trodden 0 ... 1, with a ragged rim. */
float lawnWorn(vec2 p, float c) { return smoothstep(0.24, 0.72, litterAt(p).y * 1.15 + (c - 0.5) * 0.75); }
vec3 lawnState(vec2 p) {
  float a = nFbm(p * 0.10 + 3.7), b = nFbm(p * 0.47 + 11.0), c = nFbm(p * 2.1 + 5.0), worn = lawnWorn(p, c);
  float dry = max(smoothstep(0.37, 0.62, a * 0.5 + b * 0.36 + c * 0.16), worn * 0.95);
  float bare = max(smoothstep(0.585, 0.655, b * 0.62 + a * 0.2 + c * 0.22) * 0.85, worn * worn * 0.62);
  // Two ways of the mower, just to be seen.
  float mown = smoothstep(-0.25, 0.25, sin(dot(p, vec2(0.325, 0.946)) * 3.6));
  return vec3(dry, bare, (0.70 + 0.62 * (b * 0.6 + c * 0.4)) * (0.95 + 0.1 * mown));
}
/** Clover and other broad green weeds grow in dark round tufts. */
float lawnClover(vec2 p) { return smoothstep(0.60, 0.68, nFbm(p * 1.15 + 23.0) * 0.8 + nValue(p * 5.0) * 0.2); }
const vec3 LAWN_CLOVER = vec3(0.50, 0.74, 0.62);
const vec3 LAWN_DRY = vec3(2.3, 1.42, 2.4); // pale straw
const vec3 LAWN_SOIL = vec3(0.315, 0.245, 0.150); // dusty grey-brown
const vec3 LAWN_MEAN = vec3(0.118, 0.163, 0.036);
// The sports ground and the strips beside the roads: lush, straw and trodden parts.
vec3 fieldState(vec2 p) {
  float gp = nFbm(p * 0.09 + 5.0) * 0.5 + nFbm(p * 0.47 + 1.0) * 0.33 + nFbm(p * 2.1) * 0.17;
  float c = nFbm(p * 1.3 + 9.0), worn = lawnWorn(p, c);
  return vec3(max(smoothstep(0.40, 0.57, gp) * 0.92, worn), max(smoothstep(0.55, 0.65, gp) * 0.75, worn * 0.7), 0.70 + 0.58 * c);
}`;
