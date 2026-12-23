import * as THREE from 'three';
import type { TableLight } from './light';
import { WOOD_GLSL } from './wood';

// Materials of the table games. All are drawn by the table's own lamp (light.ts).

/** Extra inputs for a material's shader. */
export type Shader = THREE.WebGLProgramParametersWithUniforms;
export const vertex = (s: Shader, head: string, body: string) => {
  s.vertexShader = s.vertexShader
    .replace('#include <common>', `#include <common>\n${head}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${body}`);
};
export const fragment = (s: Shader, head: string, body: string) => {
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', `#include <common>\n${head}`)
    .replace('#include <color_fragment>', `#include <color_fragment>\n${body}`);
};
/** Value of the roughness and a tilt of the surface, set by the colour code. */
export const ROUGH = 'float roughnessFactor = clamp(tRough, 0.04, 1.0);';

/**
 * Turned and varnished wood with felt underneath. Instances carry `piece`:
 * [grain seed, 0 boxwood / 1 sheesham, glow 0..1, unused].
 */
export function pieceMaterial(light: TableLight): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    roughness: 0.4,
    clearcoat: 0.6,
    clearcoatRoughness: 0.16,
    envMapIntensity: 0.56,
  });
  return light.apply(m, 'piece', false, (s) => {
    vertex(
      s,
      'attribute vec2 part; attribute vec4 piece; varying vec3 vWood; varying vec2 vPart; varying vec4 vPiece;',
      'vWood = position; vPart = part; vPiece = piece;',
    );
    fragment(
      s,
      `varying vec3 vWood; varying vec2 vPart; varying vec4 vPiece;\n${WOOD_GLSL}\nfloat tRough = 0.4;`,
      `{
        vec3 wood = vPiece.y > 0.5 ? twSheesham(vWood, vPiece.x) : twBoxwood(vWood, vPiece.x);
        // Polish and dirt collect in the grooves.
        wood *= mix(vec3(0.42, 0.33, 0.27), vec3(1.0), smoothstep(0.25, 0.95, vPart.x));
        float felt = step(0.5, vPart.y);
        vec3 cloth = vec3(0.020, 0.085, 0.048) * (0.75 + 0.5 * twNoise(vWood * 2600.0));
        diffuseColor.rgb = mix(wood, cloth, felt);
        tRough = mix(0.36 + 0.10 * twNoise(vWood * vec3(300.0, 60.0, 300.0)), 0.95, felt);
        tShade = mix(0.45, 1.0, vPart.x);
      }`,
    );
    s.fragmentShader = s.fragmentShader
      .replace('#include <roughnessmap_fragment>', ROUGH)
      .replace(
        '#include <emissivemap_fragment>',
        `{ float rim = 1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
          totalEmissiveRadiance += vec3(1.0, 0.62, 0.22) * vPiece.z * (0.10 + 0.55 * rim * rim * rim); }`,
      );
  });
}

/** Baize over the table top: soft, matt, with a stitched hem. `half` = half its width (m). */
export function matMaterial(
  light: TableLight,
  half: number,
  color = [0.028, 0.088, 0.062],
): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    roughness: 0.96,
    envMapIntensity: 0.46,
  });
  return light.apply(m, `mat-${half}-${color.join()}`, true, (s) => {
    vertex(s, 'varying vec3 vPos;', 'vPos = position;');
    fragment(
      s,
      `varying vec3 vPos;\n${WOOD_GLSL}\nfloat tRough = 0.96;`,
      `{
        float far = smoothstep(0.35, 1.4, length(fwidth(vPos.xz)) * 1400.0);
        float fuzz = mix(twNoise(vPos.xzy * 2300.0) * 0.6 + twNoise(vPos.xzy * vec3(900.0, 3100.0, 900.0)) * 0.4, 0.5, far);
        float worn = twNoise(vPos.xzy * 14.0) * 0.6 + twNoise(vPos.xzy * 47.0) * 0.4;
        float nap = twNoise(vPos.xzy * 420.0) * 0.6 + twNoise(vPos.xzy * vec3(190.0, 900.0, 190.0)) * 0.4;
        fuzz += (nap - 0.5) * 0.34;
        vec3 c = vec3(${color.map((v) => v.toFixed(4)).join()}) * (0.62 + 0.76 * fuzz) * (0.95 + 0.10 * worn);
        // Hem: a folded edge and a line of stitches.
        float edge = ${half.toFixed(4)} - max(abs(vPos.x), abs(vPos.z));
        float along = abs(vPos.x) > abs(vPos.z) ? vPos.z : vPos.x;
        float stitch = smoothstep(0.0009, 0.0004, abs(edge - 0.0085)) * smoothstep(0.30, 0.36, abs(fract(along * 160.0) - 0.5));
        c = mix(c, vec3(0.42, 0.34, 0.20), stitch * 0.7 * (1.0 - far * 0.5));
        tShade = 1.0 - 0.35 * smoothstep(0.0022, 0.0, abs(edge - 0.0125));
        diffuseColor.rgb = c;
      }`,
    );
    s.fragmentShader = s.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      ROUGH,
    );
  });
}

/** Glossy coloured plastic. Instances carry `piece`: [red, green, blue (linear), glow]. */
export function plasticMaterial(light: TableLight): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    roughness: 0.34,
    clearcoat: 1,
    clearcoatRoughness: 0.07,
    envMapIntensity: 0.62,
  });
  return light.apply(m, 'plastic', false, (s) => {
    vertex(
      s,
      'attribute vec2 part; attribute vec4 piece; varying vec2 vPart; varying vec4 vPiece; varying float vUp;',
      'vPart = part; vPiece = piece; vUp = position.y;',
    );
    fragment(
      s,
      'varying vec2 vPart; varying vec4 vPiece; varying float vUp;',
      `diffuseColor.rgb = vPiece.rgb * mix(0.55, 1.0, smoothstep(0.3, 0.95, vPart.x)); tShade = mix(0.5, 1.0, vPart.x);`,
    );
    s.fragmentShader = s.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `{ float rim = 1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
        // Light passes a little way into the plastic, most at the thin top.
        totalEmissiveRadiance += vPiece.rgb * (0.05 + 0.05 * smoothstep(0.008, 0.024, vUp));
        totalEmissiveRadiance += (vPiece.rgb + 0.25) * vPiece.w * (0.16 + 0.9 * rim * rim); }`,
    );
  });
}

/** Oiled sheesham for frames and trays; the grain runs along the longer side. */
export function frameMaterial(light: TableLight): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    clearcoat: 0.4,
    clearcoatRoughness: 0.25,
    envMapIntensity: 0.55,
  });
  return light.apply(m, 'frame', false, (s) => {
    vertex(
      s,
      'attribute vec2 part; varying vec3 vWood; varying float vOpen;',
      'vWood = position; vOpen = part.x;',
    );
    fragment(
      s,
      `varying vec3 vWood; varying float vOpen;\n${WOOD_GLSL}\nfloat tRough = 0.4;`,
      `{
        float side = step(abs(vWood.z), abs(vWood.x));
        vec3 w = mix(vec3(vWood.z, vWood.x + 3.0, vWood.y + 0.02), vec3(vWood.x, vWood.z, vWood.y + 0.03), side);
        diffuseColor.rgb = twSheesham(w + vec3(0.0, 0.0, 0.0), 4.0 + side * 2.0 + step(0.0, side > 0.5 ? vWood.x : vWood.z));
        float px = fwidth(abs(vWood.x) - abs(vWood.z));
        diffuseColor.rgb *= 1.0 - 0.5 * smoothstep(0.0003 + px, 0.0, abs(abs(vWood.x) - abs(vWood.z)));
        tShade = vOpen;
      }`,
    );
    s.fragmentShader = s.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      ROUGH,
    );
  });
}
