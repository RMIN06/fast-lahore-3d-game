/**
 * Soft light on skin, for the shader of the people (put it directly after
 * `#include <lights_fragment_end>` of a lit material). Light goes into skin and comes out again a
 * little further on: red the furthest, blue hardly. So the edge of a shadow on a cheek is warm and
 * soft and never grey, and a thin ear before the sun glows.
 *
 * Costs about ten sums a pixel and reads no picture. `mask` is a GLSL expression 0..1: where there
 * is skin. Needs one directional light; `strength` 1 is meant for "high", 0.6 for the rest.
 */
export const skinLight = (mask: string, strength = 1): string => /* glsl */ `
#if NUM_DIR_LIGHTS > 0
{
  float sMask = (${mask}) * ${strength.toFixed(2)};
  vec3 sSun = directionalLights[0].direction, sPower = directionalLights[0].color * diffuseColor.rgb * RECIPROCAL_PI;
  float sLit = dot(normal, sSun), sView = dot(normal, geometryViewDir);
  // How far each colour travels round the bend.
  vec3 sReach = vec3(0.42, 0.16, 0.08);
  vec3 sSoft = saturate((sLit + sReach) / (1.0 + sReach));
  sSoft = sSoft * sSoft - saturate(sLit) * saturate(sLit);
  float sThrough = pow(saturate(-dot(geometryViewDir, sSun)), 4.0) * pow(1.0 - saturate(sView), 2.0);
  reflectedLight.directDiffuse += sPower * sMask * (max(sSoft, 0.0) * 0.8 + vec3(0.5, 0.12, 0.05) * sThrough);
}
#endif`;
