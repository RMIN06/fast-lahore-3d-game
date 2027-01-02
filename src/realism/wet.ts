import { POOL_GLSL, PUDDLE_GLSL } from '../fx/water-shape';

// What rain does to every surface: a film on what faces the sky, darker walls,
// puddles in the hollows with rings where drops fall, dry ground under roofs,
// and the campus upside down in the water. Written for atmosphere.ts, which puts
// it into three.js' own shaders. All of it is skipped while the campus is dry.

/** Side of the picture from above (m), height of its camera, how far down it sees, and its size. */
export const AREA = 72,
  TOP = 45,
  DEPTH = 60,
  PIXELS = 768;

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
  /** Share of open sky over a point at height y: 0 dry .. 1, soft between the texels. */
  float openAt(vec2 at, float y){
    const float texel = ${(AREA / PIXELS).toFixed(5)};
    vec2 g = (at - uRoofAt.xy) / texel - 0.5, f = fract(g), o = uRoofAt.xy + (floor(g) + 0.5) * texel;
    f = f * f * (3.0 - 2.0 * f);
    vec4 s = step(vec4(roofAt(o), roofAt(o + vec2(texel, 0.0)), roofAt(o + vec2(0.0, texel)), roofAt(o + vec2(texel))), vec4(y));
    return mix(mix(s.x, s.y, f.x), mix(s.z, s.w, f.x), f.y);
  }
  /** The first drops: round spots, one in each small square, each at its own moment. */
  float firstDrops(vec2 at){
    vec2 q = at * 17.0, id = floor(q);
    float h = nHash(id);
    vec2 d = fract(q) - 0.5 - (vec2(nHash(id + 7.1), nHash(id + 3.7)) - 0.5) * 0.5;
    return mix(h * 0.9, 1.0, smoothstep(0.14, 0.24, length(d) * (0.7 + 0.6 * h)));
  }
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
/** Only with `wetHaze` on the scene, see state/rain-look.ts. */
export const WET_GLSL = /* glsl */ `
#if defined(USE_FOG) && !defined(STAYS_DRY) && defined(FOG_EXP2)
  float wetShine = 0.0, wetPool = 0.0, wetSkin = 0.0;
  vec2 wetRipple = vec2(0.0);
  // How much ground one pixel holds (m): waves smaller than that would only sparkle, so they turn into blur.
  vec2 wetStepX = dFdx(vFogWorld.xz), wetStepY = dFdy(vFogWorld.xz);
  float wetPixel = max(length(wetStepX), length(wetStepY)), wetBlur = smoothstep(0.02, 0.12, wetPixel);
  if (uWeather.z > 0.0 || uPools[0].w > 0.0) {
    vec3 wetN = inverseTransformDirection(normal, viewMatrix);
    float wetUp = smoothstep(0.55, 0.92, wetN.y), wetFar = distance(vFogWorld, cameraPosition);
    vec2 wetAt = vFogWorld.xz;
    float wetWide = nValue(wetAt * 1.3);
    // Under roofs and trees it stays dry; the rain blows in a little, not everywhere the same.
    float wetOpen = uRain.w;
    if (roofKnown(wetAt)) {
      vec2 wetIn = wetAt + wetN.xz * 0.3 + (vec2(wetWide, nValue(wetAt * 1.3 + 40.0)) - 0.5) * 0.9 + (vec2(nValue(wetAt * 9.0), nValue(wetAt * 9.0 + 31.0)) - 0.5) * 0.24;
      wetOpen = openAt(wetIn, vFogWorld.y + 0.7);
    }
    // First single dark spots, then all of it; it dries in patches.
    float wetFine = mix(firstDrops(wetAt), 0.75, smoothstep(4.0, 14.0, wetFar));
    float wetFrom = (0.62 * wetWide + 0.38 * wetFine) * 0.75;
    float wetFilm = smoothstep(wetFrom, wetFrom + 0.25, uWeather.z) * wetOpen;
    if (vFogWorld.y < 0.24 && wetN.y > 0.5) {
      #ifndef SOFT_GROUND
      if (wetOpen > 0.0) {
        wetPool = puddleAt(wetAt, uWeather.z);
        // Its shore is one soft line, also where a crown or a roof keeps some rain away.
        if (wetPool > 0.0) wetPool = max(0.0, wetPool - 1.0 + smoothstep(0.2, 0.85, openAt(wetAt + (vec2(wetWide, nValue(wetAt * 1.3 + 40.0)) - 0.5) * 0.9, vFogWorld.y + 0.7)));
      }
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
      wetRipple = (vec2(nValue(wetWind), nValue(wetWind + 19.0)) - 0.5) * (0.012 + 0.05 * uRain.z * uRain.x) * (1.0 - wetBlur);
      float wetNear = smoothstep(17.0, 6.0, wetFar) * smoothstep(0.022, 0.008, wetPixel) * min(1.0, uRain.x * 3.0);
      if (wetNear > 0.0) wetRipple += (dropRing(wetAt, 0.23, 0.0) + dropRing(wetAt, 0.37, 1.0) + dropRing(wetAt, 0.15, 2.0) * 0.7) * 0.26 * wetNear * step(0.5, wetOpen);
    }
    vec3 wetFlat = (viewMatrix * vec4(wetRipple.x, 1.0, wetRipple.y, 0.0)).xyz;
    // A little water already hides the edges of the stones: else the shore is full of black specks.
    float wetOverStone = smoothstep(0.0, 0.4, wetPool);
    normal = normalize(mix(normal, wetFlat, max(wetOverStone * 0.98, wetFilm * 0.45 * step(vFogWorld.y, 1.2))));
    // Water in the pores: darker and deeper in colour. In a puddle some mud as well.
    float wetGrey = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
    diffuseColor.rgb = mix(vec3(wetGrey), diffuseColor.rgb, 1.0 + 0.2 * wetFilm) * (1.0 - 0.46 * wetFilm - 0.2 * wetSide);
    diffuseColor.rgb = mix(max(diffuseColor.rgb, 0.0), vec3(0.052, 0.045, 0.036), wetPool * 0.62);
    roughnessFactor = mix(roughnessFactor, 0.26, wetFilm * 0.85);
    roughnessFactor = mix(roughnessFactor, 0.5, wetSide * 0.4);
    roughnessFactor = mix(roughnessFactor, 0.03, smoothstep(0.0, 0.4, wetPool));
    wetSkin = max(wetPool, wetFilm * 0.85);
    #ifdef SOFT_GROUND
    wetSkin *= 0.35; // earth and grass drink the water
    #endif
    wetShine = wetSkin * smoothstep(0.3, 0.12, abs(vFogWorld.y - uMirrorInfo.z));
  }
#endif
`;

/** After three.js looked at the sky: water on the ground shows the campus instead. */
export const MIRROR_GLSL = /* glsl */ `
#if defined(USE_FOG) && !defined(STAYS_DRY) && defined(FOG_EXP2) && defined(USE_ENVMAP) && defined(RE_IndirectSpecular)
  if (wetShine > 0.01 && uMirrorInfo.x > 0.0) {
    vec4 wetClip = uMirrorAt * vec4(vFogWorld.x, uMirrorInfo.z, vFogWorld.z, 1.0);
    vec2 wetUv = wetClip.xy / wetClip.w + wetRipple * vec2(0.5, 0.9);
    // The mirror sees exactly what the screen sees; only waves look past its edge.
    wetUv = clamp(wetUv, 0.004, 0.996);
    float wetSharp = smoothstep(0.15, 0.7, wetPool);
    vec3 wetSeen = textureLod(uMirror, wetUv, mix(2.5, 2.2 * wetBlur, wetSharp)).rgb;
    // A thin film smears everything up and down, as wet roads do.
    if (wetSharp < 0.99) {
      vec3 wetLong = wetSeen;
      for (int i = 1; i < 4; i++) {
        vec2 wetOff = vec2(0.0, 0.045 * float(i));
        wetLong += textureLod(uMirror, min(wetUv + wetOff, 0.996), 3.0).rgb + textureLod(uMirror, max(wetUv - wetOff, 0.004), 3.0).rgb;
      }
      wetSeen = mix(wetLong / 7.0, wetSeen, wetSharp);
    }
    if (uMirrorInfo.y > 0.0) {
      // The picture is finished for the screen: back to light (the film curve turned round).
      wetSeen = pow(wetSeen, vec3(2.2)) * 0.97;
      wetSeen = mix(vec3(dot(wetSeen, vec3(0.21, 0.72, 0.07))), wetSeen, 0.88); // grade.ts
      wetSeen = (0.59 * wetSeen - 0.03 + sqrt(max(vec3(0.0), (0.03 - 0.59 * wetSeen) * (0.03 - 0.59 * wetSeen) + 0.56 * wetSeen * (2.51 - 2.43 * wetSeen)))) / (2.0 * (2.51 - 2.43 * wetSeen)) / uMirrorInfo.y;
    }
    // Water has a skin of its own over the stone: at a flat angle it shines much
    // more than rough stone would, so it is added here and not left to the stone.
    vec3 wetEye = normalize(cameraPosition - vFogWorld);
    float wetFresnel = 0.03 + 0.97 * pow(1.0 - clamp(wetEye.y + (wetRipple.x + wetRipple.y) * 0.6, 0.0, 1.0), mix(3.6, 4.4, wetSharp));
    float wetOver = min(1.0, wetShine * 1.15);
    radiance *= 1.0 - wetOver;
    reflectedLight.indirectSpecular += wetSeen * min(0.85, wetFresnel) * wetOver;
  }
  // Lamps are too small for the blurred picture: each draws its own long streak
  // on the wet stones, and a round spot in a puddle.
  if (wetSkin > 0.01 && uDay < 0.7) {
    vec3 wetBack = normalize(vFogWorld - cameraPosition);
    vec3 wetGo = reflect(wetBack, normalize(vec3(wetRipple.x * 0.6, 1.0, wetRipple.y * 0.6)));
    float wetStill = smoothstep(0.15, 0.7, wetPool), wetGrain = 0.45 + 1.1 * nValue(vFogWorld.xz * 15.0);
    float wetEdgeOn = 0.04 + 0.96 * pow(1.0 - clamp(-wetBack.y, 0.0, 1.0), 3.6);
    float wetLight = 0.0;
    for (int i = 0; i < 8; i++) {
      if (uLamps[i].w <= 0.0) continue;
      vec3 wetTo = uLamps[i].xyz - vFogWorld;
      float wetDist = length(wetTo);
      wetTo /= wetDist;
      float wetSide1 = (wetGo.x * wetTo.z - wetGo.z * wetTo.x) / max(0.05, length(wetTo.xz) * length(wetGo.xz)), wetUp1 = wetGo.y - wetTo.y;
      if (dot(wetGo.xz, wetTo.xz) < 0.0) continue;
      wetLight += uLamps[i].w * exp(-wetSide1 * wetSide1 * mix(420.0, 2600.0, wetStill) - wetUp1 * wetUp1 * mix(16.0, 2200.0, wetStill)) / (1.0 + 0.05 * wetDist);
    }
    reflectedLight.indirectSpecular += vec3(1.0, 0.72, 0.43) * wetLight * wetEdgeOn * wetSkin * mix(wetGrain * 1.25, 4.0, wetStill) * (1.0 - smoothstep(0.35, 0.7, uDay));
  }
#endif
`;
