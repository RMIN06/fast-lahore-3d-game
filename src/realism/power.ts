import type { WebGLProgramParametersWithUniforms } from 'three';

/**
 * Lamp globes and lit windows go dark with their part of the campus
 * (`air.uPower`, set by src/state/pretend.ts). For `patch` in materials.ts,
 * which gives the shader the world position `vW`.
 */
export function powered(s: WebGLProgramParametersWithUniforms): void {
  s.fragmentShader = s.fragmentShader
    .replace(
      '#include <common>',
      '#include <common>\n#define HAS_POWER\nuniform vec4 uPower[4];',
    )
    .replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
    { float pNear = 1e12, pOn = 1.0;
      for (int i = 0; i < 4; i++) {
        vec2 pTo = uPower[i].xy - vW.xz; float pD = dot(pTo, pTo);
        if (uPower[i].w > 0.5 && pD < pNear) { pNear = pD; pOn = uPower[i].z; }
      }
      totalEmissiveRadiance *= pOn; }`,
    );
}
