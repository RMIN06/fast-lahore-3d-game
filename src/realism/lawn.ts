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
const vec3 LAWN_MEAN = vec3(0.118, 0.163, 0.036);
// The sports ground and the strips beside the roads: lush, straw and trodden parts.
vec3 fieldState(vec2 p) {
  float gp = nFbm(p * 0.09 + 5.0) * 0.55 + nFbm(p * 0.47 + 1.0) * 0.3 + nFbm(p * 2.1) * 0.15;
  float c = nFbm(p * 1.3 + 9.0);
  return vec3(smoothstep(0.42, 0.62, gp) * 0.85, smoothstep(0.575, 0.68, gp) * 0.75, 0.74 + 0.5 * c);
}`;
