import * as THREE from 'three';
import { breathe } from '../systems/slices';
import {
  ACROSS,
  decodeLight,
  DOWN,
  emptyLight,
  GLOW_FULL,
  LAMP_FULL,
  LAYER_GLSL,
  LIGHT_GRID,
  NUMBERS,
  PICTURE,
} from '../world/light-grid';
import { lampLight } from './lamps';
import { addDetail } from './pictures';

// Light that does not move, baked by scripts/bake-light.ts for points all over the campus: shade
// under trees, arcades and roofs, warm light that brick and lawn throw back, and at night the
// lamps that are too far for the shader slots and what falls out of lit windows and doors.
// It is one picture for everything outdoors, looked up by the place of a pixel, so people and
// vehicles get it as well. Rooms carry their own light (rooms-light.ts) and never read it.

export const bakedLight = {
  uBaked: { value: null as THREE.Texture | null },
  /** 0 until the file is here, then it comes up to 1. */
  uBakedOn: { value: 0 },
  /** Brightness of the lamps, and where the slots of the shader fade out (lamps.ts). */
  uLampLight: lampLight,
};

const FILE = 'world/light.bin';
const { x0, z0, nx, nz, step, layers } = LIGHT_GRID;
const f = (v: number) => v.toFixed(5);

export const BAKED_PARS_GLSL = /* glsl */ `
  uniform sampler2D uBaked; uniform float uBakedOn; uniform vec4 uLampLight;
  #ifndef HAS_POWER // power.ts
    uniform vec4 uPower[4];
  #endif
  vec4 bakedCell(vec2 at, float layer, float part) {
    vec2 cell = vec2(mod(layer, ${ACROSS}.0), floor(layer / ${ACROSS}.0) + part * ${DOWN}.0);
    return textureLod(uBaked, (cell * vec2(${nx}.0, ${nz}.0) + at) / vec2(${PICTURE.width}.0, ${PICTURE.height}.0), 0.0);
  }
  /** \`at\`: place on the map and height, both counted in points. */
  vec4 bakedRead(vec3 at, float part) {
    float low = floor(at.z);
    return mix(bakedCell(at.xy, low, part), bakedCell(at.xy, min(low + 1.0, ${layers - 1}.0), part), at.z - low);
  }
  vec3 bakedPlace(vec3 p) {
    return vec3(
      clamp((p.xz - vec2(${f(x0)}, ${f(z0)})) / ${f(step)} + 0.5, vec2(0.5), vec2(${nx}.0, ${nz}.0) - 0.5),
      clamp(${LAYER_GLSL('p.y')}, 0.0, ${layers - 1}.0));
  }
`;

/**
 * After the light of the sky is known and before it falls on the surface. Crowns of trees
 * (LAMP_SHARE) are left out: they are what makes the shade, and have a shade of their own.
 */
export const BAKED_GLSL = /* glsl */ `
#if defined(USE_FOG) && defined(RE_IndirectDiffuse) && !defined(LAMP_SHARE)
  if (uBakedOn > 0.0) {
    vec3 bakedN = inverseTransformDirection(geometryNormal, viewMatrix);
    // A little off the surface, else half of what is read lies in the wall.
    vec3 bakedAt = bakedPlace(vFogWorld + bakedN * 0.6);
    vec4 bakedSky = bakedRead(bakedAt, 0.0), bakedRest = bakedRead(bakedAt, 1.0);
    // Sky that this surface sees, and what an open place gives back from below.
    float bakedOpen = 0.5 + 0.5 * bakedN.y;
    float bakedV = bakedSky.x * 0.5 + dot(bakedSky.yzw - 0.50196, bakedN);
    float bakedShade = clamp((bakedV + 0.22 * bakedSky.x) / (bakedOpen + 0.22), 0.0, 1.0);
    // An ordinary square among trees sees four fifths of the sky and stays as bright as it was;
    // leaves let light through and throw it on, so the deepest shade keeps half.
    bakedShade = mix(1.0, 0.5 + 0.62 * bakedShade, uBakedOn);
    irradiance *= bakedShade;
    iblIrradiance *= bakedShade;
    #ifdef RE_IndirectSpecular
      radiance *= mix(1.0, bakedShade, 0.75);
    #endif
    // Sunny brick and lawn beside and below: less of it reaches what faces up.
    #if NUM_DIR_LIGHTS > 0
      vec3 bakedBounce = bakedRest.x * vec3(0.3, 0.135, 0.085) + bakedRest.y * vec3(0.085, 0.115, 0.028);
      irradiance += bakedBounce * directionalLights[0].color * (uBakedOn * (1.0 - 0.75 * max(bakedN.y, 0.0)));
    #endif
    if (uLampLight.x > 0.01) {
      float bakedPower = 1.0, bakedNear = 1e12;
      for (int i = 0; i < 4; i++) {
        vec2 toBox = uPower[i].xy - vFogWorld.xz; float boxD = dot(toBox, toBox);
        if (uPower[i].w > 0.5 && boxD < bakedNear) { bakedNear = boxD; bakedPower = uPower[i].z; }
      }
      // Lamps near the eye are in the slots already.
      float bakedFar = smoothstep(uLampLight.y, uLampLight.z, distance(cameraPosition.xz, vFogWorld.xz));
      float bakedLamp = bakedRest.z * bakedRest.z * ${f(LAMP_FULL)} * 6.5 * bakedFar * (0.55 + 0.45 * bakedN.y);
      float bakedGlow = bakedRest.w * bakedRest.w * ${f(GLOW_FULL)} * 0.55 * (0.7 + 0.3 * bakedN.y);
      reflectedLight.directDiffuse += diffuseColor.rgb * (vec3(1.0, 0.72, 0.43) * bakedLamp + vec3(1.0, 0.78, 0.5) * bakedGlow) * (uLampLight.x * bakedPower * uBakedOn);
    }
  }
#endif
`;

/** How long the light takes to come up once it is there (s): nobody should see it switch on. */
const RISE = 1.5;

/** Asks for the file; play does not wait for it. Call it once for each world. */
export function loadBakedLight(): void {
  addDetail({
    files: [FILE],
    use: async (gl, [data], rest) => {
      const { uBaked, uBakedOn } = bakedLight;
      if (!uBaked.value) {
        const file = new Uint8Array(data!),
          picture = emptyLight();
        for (let i = 0; i < NUMBERS; i += 1) {
          decodeLight(file, i, picture);
          await breathe();
        }
        const t = new THREE.DataTexture(picture, PICTURE.width, PICTURE.height);
        t.minFilter = t.magFilter = THREE.LinearFilter;
        t.needsUpdate = true;
        uBaked.value = t;
      }
      gl.initTexture(uBaked.value);
      if (!rest()) uBakedOn.value = 1;
      const start = performance.now();
      while (uBakedOn.value < 1) {
        await new Promise((done) => setTimeout(done, 30));
        uBakedOn.value = Math.min(
          1,
          (performance.now() - start) / (RISE * 1000),
        );
      }
    },
  });
}
