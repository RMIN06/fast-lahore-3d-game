import { POOL_GLSL, PUDDLE_GLSL } from '../fx/water-shape';

// What rain does to every surface: a film on what faces the sky, darker walls,
// puddles in the hollows with rings where drops fall, dry ground under roofs,
// and the campus upside down in the water. Written for atmosphere.ts, which puts
// it into three.js' own shaders. All of it is skipped while the campus is dry.

/** Side of the picture from above (m), height of its camera and how far down it sees. */
export const AREA = 72,
  TOP = 45,
  DEPTH = 60;

/** Height of the highest thing at a point (m); needs \`uRoof\` and \`uRoofAt\`. */
export const ROOF_GLSL = /* glsl */ `
float roofAt(vec2 at){
  vec2 uv = (at - uRoofAt.xy) / ${AREA.toFixed(1)} + 0.5;
  vec4 v = textureLod(uRoof, vec2(uv.x, 1.0 - uv.y), 0.0);
  return ${TOP.toFixed(1)} - ${DEPTH.toFixed(1)} * dot(v, vec4(0.99609375, 0.00389099, 0.0000151992, 0.0000000593718));
}
bool roofKnown(vec2 at){ vec2 d = abs(at - uRoofAt.xy); return uRoofAt.z > 0.0 && max(d.x, d.y) < ${(AREA / 2 - 0.5).toFixed(1)}; }`;

export const WET_PARS_GLSL = /* glsl */ `
  uniform vec4 uRain, uPools[4], uRoofAt, uMirrorInfo;
  uniform sampler2D uRoof, uMirror;
  uniform mat4 uMirrorAt;
  ${ROOF_GLSL}
  ${PUDDLE_GLSL}
  ${POOL_GLSL}
  /** One drop after the other falls into each square; its ring runs outwards. Slope of the water. */
  vec2 dropRing(vec2 p, float cell, float turn){
    vec2 q = p / cell + turn * 7.3, id = floor(q);
    float h = nHash(id + turn * 31.0), beat = uRain.y * (0.9 + 0.5 * h) + h * 17.0, t = fract(beat);
    float again = nHash(id + floor(beat) * 1.37);
    if (again > 0.25 + 0.75 * uRain.x) return vec2(0.0);
    vec2 d = fract(q) - 0.5 - (vec2(again, nHash(id.yx + floor(beat) * 0.71)) - 0.5) * 0.44;
    float r = length(d) + 1e-4, off = r - t * 0.42;
    float wave = sin(off * 62.0) * exp(-abs(off) * 26.0) * (1.0 - t) * (1.0 - t) * smoothstep(0.5, 0.36, r);
    return d / r * wave;
  }`;

/** Before three.js reads colour and roughness. Leaves `wetShine`, `wetPool` and `wetRipple` for the mirror. */
export const WET_GLSL = /* glsl */ `
#if defined(USE_FOG) && !defined(STAYS_DRY)
  float wetShine = 0.0, wetPool = 0.0;
  vec2 wetRipple = vec2(0.0);
  if (uWeather.z > 0.0 || uPools[0].w > 0.0) {
    vec3 wetN = inverseTransformDirection(normal, viewMatrix);
    float wetUp = smoothstep(0.55, 0.92, wetN.y), wetFar = distance(vFogWorld, cameraPosition);
    vec2 wetAt = vFogWorld.xz;
    float wetWide = nValue(wetAt * 1.3);
    // Under roofs and trees it stays dry; the rain blows in a little, not everywhere the same.
    float wetOpen = uRain.w;
    if (roofKnown(wetAt)) {
      vec2 wetIn = wetAt + wetN.xz * 0.3 + (vec2(wetWide, nValue(wetAt * 1.3 + 40.0)) - 0.5) * 0.9;
      vec2 wetBy = vec2(0.16, 0.09) + 0.22 * (nHash(floor(wetAt * 60.0)) - 0.5);
      wetOpen = 0.34 * step(roofAt(wetIn), vFogWorld.y + 0.7) + 0.33 * step(roofAt(wetIn + wetBy), vFogWorld.y + 0.7) + 0.33 * step(roofAt(wetIn - wetBy.yx * vec2(1.0, -1.0)), vFogWorld.y + 0.7);
    }
    // First single dark spots, then all of it; it dries in patches.
    float wetFine = mix(nHash(floor(wetAt * 26.0 + wetWide)), 0.5, smoothstep(4.0, 14.0, wetFar));
    float wetFrom = (0.62 * wetWide + 0.38 * wetFine) * 0.75;
    float wetFilm = smoothstep(wetFrom, wetFrom + 0.25, uWeather.z) * wetOpen;
    if (vFogWorld.y < 0.24 && wetN.y > 0.5) {
      #ifndef SOFT_GROUND
      if (wetOpen > 0.0) wetPool = puddleAt(wetAt, uWeather.z) * wetOpen;
      #endif
      for (int i = 0; i < 4; i++) {
        if (uPools[i].w <= 0.0) break;
        wetPool = max(wetPool, poolAt(wetAt, uPools[i]));
      }
      wetPool *= smoothstep(0.24, 0.17, vFogWorld.y) * smoothstep(0.5, 0.8, wetN.y);
    }
    float wetSide = (1.0 - wetUp) * wetFilm;
    wetFilm *= wetUp;
    if (wetPool > 0.0) {
      // Small waves of the wind, and the rings of the drops near the eye.
      vec2 wetWind = wetAt * 5.0 + vec2(uRain.y * 1.7, uRain.y * 1.1);
      wetRipple = (vec2(nValue(wetWind), nValue(wetWind + 19.0)) - 0.5) * (0.012 + 0.05 * uRain.z * uRain.x);
      float wetNear = smoothstep(17.0, 6.0, wetFar) * min(1.0, uRain.x * 3.0);
      if (wetNear > 0.0) wetRipple += (dropRing(wetAt, 0.23, 0.0) + dropRing(wetAt, 0.37, 1.0) + dropRing(wetAt, 0.15, 2.0) * 0.7) * 0.26 * wetNear * step(0.5, wetOpen);
    }
    vec3 wetFlat = (viewMatrix * vec4(wetRipple.x, 1.0, wetRipple.y, 0.0)).xyz;
    normal = normalize(mix(normal, wetFlat, max(wetPool * 0.98, wetFilm * 0.45 * step(vFogWorld.y, 1.2))));
    // Water in the pores: darker and deeper in colour. In a puddle some mud as well.
    float wetGrey = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
    diffuseColor.rgb = mix(vec3(wetGrey), diffuseColor.rgb, 1.0 + 0.2 * wetFilm) * (1.0 - 0.46 * wetFilm - 0.2 * wetSide);
    diffuseColor.rgb = mix(max(diffuseColor.rgb, 0.0), vec3(0.052, 0.045, 0.036), wetPool * 0.62);
    roughnessFactor = mix(roughnessFactor, 0.26, wetFilm * 0.85);
    roughnessFactor = mix(roughnessFactor, 0.5, wetSide * 0.4);
    roughnessFactor = mix(roughnessFactor, 0.03, smoothstep(0.1, 0.6, wetPool));
    wetShine = max(wetPool, wetFilm * 0.85) * smoothstep(0.3, 0.12, abs(vFogWorld.y - uMirrorInfo.z));
  }
#endif
`;

/** After three.js looked at the sky: water on the ground shows the campus instead. */
export const MIRROR_GLSL = /* glsl */ `
#if defined(USE_FOG) && !defined(STAYS_DRY) && defined(USE_ENVMAP) && defined(RE_IndirectSpecular)
  if (wetShine > 0.01 && uMirrorInfo.x > 0.0) {
    vec4 wetClip = uMirrorAt * vec4(vFogWorld.x, uMirrorInfo.z, vFogWorld.z, 1.0);
    vec2 wetUv = wetClip.xy / wetClip.w + wetRipple * vec2(0.5, 0.9);
    vec2 wetEdge = smoothstep(vec2(0.0), vec2(0.03), wetUv) * smoothstep(vec2(1.0), vec2(0.97), wetUv);
    float wetSharp = smoothstep(0.15, 0.7, wetPool);
    vec3 wetSeen = textureLod(uMirror, wetUv, mix(2.5, 0.0, wetSharp)).rgb;
    // A thin film smears everything up and down, as wet roads do.
    if (wetSharp < 0.99) wetSeen = mix((wetSeen + textureLod(uMirror, wetUv + vec2(0.0, 0.05), 3.0).rgb + textureLod(uMirror, wetUv - vec2(0.0, 0.05), 3.0).rgb) / 3.0, wetSeen, wetSharp);
    if (uMirrorInfo.y > 0.0) {
      // The picture is finished for the screen: back to light (the film curve turned round).
      wetSeen = pow(wetSeen, vec3(2.2)) * 0.97;
      wetSeen = (0.59 * wetSeen - 0.03 + sqrt(max(vec3(0.0), (0.03 - 0.59 * wetSeen) * (0.03 - 0.59 * wetSeen) + 0.56 * wetSeen * (2.51 - 2.43 * wetSeen)))) / (2.0 * (2.51 - 2.43 * wetSeen)) / uMirrorInfo.y;
    }
    // The eye meets water at a flat angle: there it shines more than the model says.
    radiance *= 1.0 + 1.7 * wetShine;
    wetSeen *= 1.0 + 1.7 * wetShine;
    radiance = mix(radiance, wetSeen, min(1.0, wetShine * 1.2) * wetEdge.x * wetEdge.y * uMirrorInfo.x);
  }
#endif
`;
