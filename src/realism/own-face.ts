import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  SRGBColorSpace,
} from 'three';
import type { WebGLProgramParametersWithUniforms } from 'three';
import { HEADS, layFace, SHEET, SHEET_SIZE } from '../systems/own-face';
import type { Marks } from '../systems/own-face';
import type { Pixels } from '../systems/look-from-picture';
import { isWoman } from './people-covered';
import type { PersonId } from './people';

// The player's own picture on the head of the player's own figure: the sheet of
// src/systems/own-face.ts, seen from the front on skin and eyes. Only a figure that
// wears it has this material; everybody else keeps the shared one.

export interface OwnFace {
  sheet: DataTexture;
  /** Height of the eyes of this body at rest (m). */
  eyes: number;
}

/** Height of the eyes at rest (m), measured on the bodies (own-face.test.ts). */
export const EYES: Readonly<Partial<Record<PersonId, number>>> = {
  student_m1: 1.6465,
  student_m2: 1.5974,
  student_m3: 1.6903,
  student_m4: 1.6702,
  student_f1: 1.527,
  student_f2: 1.4951,
  student_f3: 1.5799,
  student_f4: 1.5184,
};

export function makeFace(
  person: PersonId,
  picture: Pixels,
  marks: Marks,
  tone: string,
): OwnFace | undefined {
  const eyes = EYES[person];
  if (eyes === undefined) return undefined;
  const head = HEADS[isWoman(person) ? 'female' : 'male'];
  const sheet = new DataTexture(
    layFace(picture, marks, head, tone),
    SHEET_SIZE,
    SHEET_SIZE,
  );
  sheet.colorSpace = SRGBColorSpace;
  sheet.magFilter = LinearFilter;
  sheet.minFilter = LinearMipmapLinearFilter;
  sheet.generateMipmaps = true;
  sheet.anisotropy = 4;
  sheet.needsUpdate = true;
  return { sheet, eyes };
}

/** Roughness of an eye and of brows and lashes in the mask (art/people.py). */
const EYE = '0.0784',
  BROW = '0.8';

/** Adds the face to the shader of people.ts, behind all colours of skin and hair. */
export function putFace(
  s: WebGLProgramParametersWithUniforms,
  { sheet, eyes }: OwnFace,
): void {
  s.uniforms.ownFace = { value: sheet };
  s.uniforms.ownEyes = { value: eyes };
  s.vertexShader = s.vertexShader
    .replace('#include <common>', '#include <common>\nvarying float vAhead;')
    .replace(
      '#include <skinning_vertex>',
      '#include <skinning_vertex>\nvAhead = -normal.z;',
    );
  s.fragmentShader = s.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      varying float vAhead; uniform sampler2D ownFace; uniform float ownEyes;`,
    )
    .replace(
      'float roughnessFactor = vMask.r;',
      `float roughnessFactor = vMask.r;
      if (vStand.z < -0.03 && vStand.y > ownEyes - ${SHEET.down.toFixed(3)} && vStand.y < ownEyes + ${SHEET.up.toFixed(3)}) {
        vec2 at = vec2(0.5 - vStand.x / ${(2 * SHEET.side).toFixed(3)}, (vStand.y - ownEyes + ${SHEET.down.toFixed(3)}) / ${(SHEET.up + SHEET.down).toFixed(3)});
        vec4 own = texture2D(ownFace, at);
        bool eyeball = abs(vMask.r - ${EYE}) < 0.012 && vMask.g < 0.01;
        bool brow = abs(vMask.r - ${BROW}) < 0.012 && vMask.g < 0.01 && vMask.b < 0.01 && vMask.a < 0.1;
        // The picture has brows and lashes of its own.
        if (brow && own.a > 0.4) discard;
        float seen = own.a * (eyeball ? 1.0 : vMask.g * smoothstep(-0.05, 0.25, vAhead));
        diffuseColor.rgb = mix(diffuseColor.rgb, own.rgb, seen);
        if (eyeball) roughnessFactor = mix(roughnessFactor, 0.35, seen);
      }`,
    );
}
