import type {
  Vector3,
  Vector4,
  WebGLProgramParametersWithUniforms,
} from 'three';
import { edgeOutward } from '../systems/campus-geometry';
import type { Campus, Vec2 } from '../types/campus';
import type { LampPoint } from './lamps';

// Walls at night: small lamps in the ground throw fans of warm light up the fronts, brightest round
// the entrances, and every entrance spills light on its steps. The fans are sums in the shader of the
// walls: no lamp, no draw call, and visible from everywhere, not only from close by.

export interface Portal {
  x: number;
  z: number;
  /** The light over its steps, for the lamp slots of the shaders. */
  lamp: LampPoint;
}

/** How far before its door and how high the light of an entrance hangs (m). */
const BEFORE = 1.7,
  HIGH = 3.1;

function awayFrom(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    t = Math.max(
      0,
      Math.min(
        1,
        ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1),
      ),
    );
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
}

/** Every entrance at ground level, with the side of the wall it opens to. */
export function portalsOf(campus: Pick<Campus, 'buildings'>): Portal[] {
  const out: Portal[] = [];
  for (const { footprint, entries } of campus.buildings) {
    if (!footprint) continue;
    for (const { position: p, floor } of entries) {
      if (!p || floor !== 'G') continue;
      let edge = 0,
        least = Infinity;
      footprint.forEach((a, i) => {
        const d = awayFrom(p, a, footprint[(i + 1) % footprint.length]!);
        if (d < least) [edge, least] = [i, d];
      });
      const [nx, nz] = edgeOutward(footprint, edge);
      out.push({
        x: p[0],
        z: p[1],
        lamp: [p[0] + nx * BEFORE, HIGH, p[1] + nz * BEFORE],
      });
    }
  }
  return out;
}

/** The lamps of the campus and a light over every entrance that has none within 4 m. */
export const withDoorLights = (
  lamps: readonly LampPoint[],
  portals: readonly Portal[],
): LampPoint[] => [
  ...lamps,
  ...portals
    .map((p) => p.lamp)
    .filter(
      ([x, , z]) => !lamps.some((l) => Math.hypot(l[0] - x, l[2] - z) < 4),
    ),
];

/** From here on the light round an entrance fades, so that none comes or goes with a jump (m). */
const FROM = 70,
  TO = 110;

/** Writes the entrances nearest to `eye` into the slots of `air.uPortals`; the last one fades before it is swapped. */
export function nearestPortals(
  portals: readonly Portal[],
  eye: Vector3,
  brightness: number,
  slots: readonly Vector4[],
): void {
  const near =
    brightness > 0.01
      ? portals
          .map((p) => ({ p, d: Math.hypot(p.x - eye.x, p.z - eye.z) }))
          .sort((a, b) => a.d - b.d)
      : [];
  const edge = Math.min(TO, near[slots.length]?.d ?? TO),
    from = Math.min(FROM, edge * 0.8);
  slots.forEach((slot, i) => {
    const n = near[i];
    if (!n || n.d >= edge) return slot.set(0, 0, 0, 0);
    const fade = Math.min(1, (edge - n.d) / (edge - from));
    return slot.set(n.p.x, n.p.z, brightness * fade, HIGH);
  });
}

/** Metres between two lamps in the ground along a wall. */
const APART = 5.4;

const WASH_GLSL = /* glsl */ `
#include <lights_fragment_end>
#ifdef USE_FOG
  if (uDay < 0.6) {
    vec3 aN = inverseTransformDirection(normalize(vNormal), viewMatrix);
    float aUp = max(vW.y - 0.3, 0.0), aSide = 1.0 - smoothstep(0.35, 0.8, abs(aN.y));
    if (aSide > 0.0) {
      // A fan from each lamp: narrow and bright at its foot, wide and weak under the eaves.
      vec2 aAlong = normalize(vec2(-aN.z, aN.x) + 1e-5);
      float aAt = (fract(dot(vW.xz, aAlong) / ${APART.toFixed(1)}) - 0.5) * ${APART.toFixed(1)}, aWide = 0.36 + 0.2 * aUp;
      float aFan = exp(-aAt * aAt / (aWide * aWide)) * smoothstep(0.0, 0.5, aUp) * 2.1 / (1.0 + 0.06 * aUp * aUp);
      float aDoor = 0.0;
      for (int i = 0; i < 4; i++) {
        if (uPortals[i].z <= 0.0) break;
        vec2 aTo = vW.xz - uPortals[i].xy;
        float aD = dot(aTo, aTo);
        if (aD < 230.0) aDoor += uPortals[i].z * exp(-aD / 46.0);
      }
      float aNear = 1e12, aOn = 1.0;
      if (uPower[0].w + uPower[1].w + uPower[2].w + uPower[3].w > 0.5) for (int i = 0; i < 4; i++) {
        vec2 aTo = uPower[i].xy - vW.xz; float aD = dot(aTo, aTo);
        if (uPower[i].w > 0.5 && aD < aNear) { aNear = aD; aOn = uPower[i].z; }
      }
      // Bricks that stand out catch more of the light that grazes them.
      float aRelief = 1.0 + 1.6 * dot(inverseTransformDirection(normal, viewMatrix) - aN, vec3(0.0, -1.0, 0.0));
      reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 0.66, 0.36) * (aFan + aDoor * 1.25 / (1.0 + 0.022 * aUp * aUp))
        * aSide * aOn * clamp(aRelief, 0.4, 1.8) * (1.0 - smoothstep(0.15, 0.6, uDay));
    }
  }
#endif`;

/** For `patch` in materials.ts: this outer wall is lit from below at night. */
export function washed(s: WebGLProgramParametersWithUniforms): void {
  s.fragmentShader = s.fragmentShader
    .replace(
      '#include <common>',
      '#include <common>\nuniform vec4 uPower[4], uPortals[4];',
    )
    .replace('#include <lights_fragment_end>', WASH_GLSL);
}
