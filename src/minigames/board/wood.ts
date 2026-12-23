// Solid wood for shaders: the grain runs through the whole piece, as it does in
// turned or veneered wood. Distances are metres in the wood's own frame, y along
// the trunk. `twSeed` picks another part of the trunk.

export const WOOD_GLSL = /* glsl */ `
float twHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1130, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float twNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(twHash(i), twHash(i + vec3(1,0,0)), f.x), mix(twHash(i + vec3(0,1,0)), twHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(twHash(i + vec3(0,0,1)), twHash(i + vec3(1,0,1)), f.x), mix(twHash(i + vec3(0,1,1)), twHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
/** rings (0..1 across one year), fibres, pores. */
vec3 twGrain(vec3 p, float seed, float ring) {
  vec3 o = vec3(seed * 0.173 + 0.055, seed * 1.31, seed * 0.091 + 0.035);
  vec3 q = p + o;
  float bend = twNoise(q * vec3(21.0, 3.2, 21.0)) * 0.011 + twNoise(q * vec3(70.0, 9.0, 70.0)) * 0.0022;
  float r = length(q.xz) + bend;
  float year = r / ring + twNoise(vec3(floor(r / ring), seed, 3.0)) * 0.5;
  float px = fwidth(r) / ring;
  float t = fract(year);
  // Slow light growth, then a dark line.
  float line = mix(smoothstep(0.15, 0.93, t) * (1.0 - smoothstep(0.94, 1.0, t)), 0.42, smoothstep(0.25, 0.9, px));
  float fine = length(fwidth(q)) * 700.0;
  float fibre = mix(twNoise(q * vec3(900.0, 26.0, 900.0)), 0.5, smoothstep(0.7, 2.2, fine));
  float pore = smoothstep(0.76, 0.9, twNoise(q * vec3(620.0, 55.0, 620.0) + 9.0)) * (1.0 - smoothstep(0.6, 1.8, fine));
  return vec3(line, fibre, pore);
}
/** Boxwood: even, honey-pale, hardly any figure. */
vec3 twBoxwood(vec3 p, float seed) {
  vec3 g = twGrain(p, seed, 0.0031);
  float broad = twNoise((p + seed) * vec3(38.0, 7.0, 38.0));
  vec3 c = mix(vec3(0.735, 0.535, 0.300), vec3(0.640, 0.420, 0.205), g.x * 0.62 + broad * 0.28);
  return c * (0.93 + 0.14 * g.y) * (1.0 - 0.10 * g.z);
}
/** Sheesham (Pakistani rosewood): deep red-brown with near-black streaks and open pores. */
vec3 twSheesham(vec3 p, float seed) {
  vec3 g = twGrain(p, seed, 0.0046);
  float streak = smoothstep(0.42, 0.78, twNoise((p + seed * 0.7) * vec3(120.0, 6.0, 120.0)));
  vec3 c = mix(vec3(0.190, 0.072, 0.034), vec3(0.072, 0.025, 0.014), clamp(g.x * 0.62 + streak * 0.55, 0.0, 1.0));
  return c * (0.86 + 0.30 * g.y) * (1.0 - 0.45 * g.z);
}
`;
