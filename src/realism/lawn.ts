/**
 * State of the mown lawn at a point on the ground, shared by the ground texture and the grass
 * blades so both show the same patches: x = dryness, y = bare soil, z = brightness.
 * Needs nFbm from NOISE_GLSL (atmosphere.ts).
 */
export const LAWN_GLSL = /* glsl */ `
vec3 lawnState(vec2 p) {
  float a = nFbm(p * 0.10 + 3.7), b = nFbm(p * 0.47 + 11.0), c = nFbm(p * 2.1 + 5.0);
  float dry = smoothstep(0.40, 0.74, a * 0.6 + b * 0.3 + c * 0.14);
  float bare = smoothstep(0.655, 0.72, b * 0.62 + a * 0.24 + c * 0.16);
  return vec3(dry, bare, 0.80 + 0.42 * (b * 0.6 + c * 0.4));
}
const vec3 LAWN_DRY = vec3(2.1, 1.42, 2.5); // pale straw
const vec3 LAWN_SOIL = vec3(0.272, 0.216, 0.14); // dusty grey-brown
const vec3 LAWN_MEAN = vec3(0.118, 0.163, 0.036);`;
