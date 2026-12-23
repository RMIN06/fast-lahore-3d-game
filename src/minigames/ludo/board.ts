import * as THREE from 'three';
import type { TableLight } from '../board/light';
import { fragment, ROUGH, vertex } from '../board/materials';
import { slab } from '../board/mesh';
import { MAT } from '../board/table';
import { WOOD_GLSL } from '../board/wood';
import { BORDER, drawPrint } from './print';
import type { Cell } from './rules';

// The ludo board: a laminated print on thick card, lying left of the dice tray.

export const LUDO = { x: -0.082, half: 0.204, thick: 0.006 };
export const TOP = MAT.thick + LUDO.thick;
export const CELL = (LUDO.half * 2 * (1 - 2 * BORDER)) / 15;

/** Middle of a board cell, in the table's frame. */
export const cellPoint = ([col, row]: Cell): THREE.Vector3 =>
  new THREE.Vector3(LUDO.x + (col - 7) * CELL, TOP, (row - 7) * CELL);

export interface LudoMark {
  /** Cell it lies on. */
  cell: Cell;
  /** 1 a token that can move, 2 the chosen token, 3 where it would go, 4 a capture there. */
  kind: 1 | 2 | 3 | 4;
}
const MARKS = 8;

export class LudoBoard {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  private readonly print?: THREE.CanvasTexture;
  private readonly marks = Array.from(
    { length: MARKS },
    () => new THREE.Vector4(),
  );
  private readonly time = { value: 0 };

  constructor(light: TableLight) {
    const canvas = drawPrint(2048);
    if (canvas) {
      this.print = new THREE.CanvasTexture(canvas);
      this.print.colorSpace = THREE.SRGBColorSpace;
      this.print.anisotropy = 8;
      // The picture lives on the graphics card from now on.
      this.print.onUpdate = () => {
        canvas.width = canvas.height = 1;
      };
    }
    const material = new THREE.MeshPhysicalMaterial({
      clearcoat: 0.9,
      clearcoatRoughness: 0.09,
      envMapIntensity: 0.34,
    });
    light.apply(material, 'ludo-board', true, (s) => {
      s.uniforms.uPrint = { value: this.print ?? null };
      s.uniforms.uMarks = { value: this.marks };
      s.uniforms.uPulse = this.time;
      vertex(
        s,
        'attribute vec2 part; varying vec3 vPos; varying float vOpen;',
        'vPos = position; vOpen = part.x;',
      );
      fragment(
        s,
        `varying vec3 vPos; varying float vOpen; uniform sampler2D uPrint; uniform vec4 uMarks[${MARKS}]; uniform float uPulse;
        ${WOOD_GLSL}
        float tRough = 0.5; vec3 tGlow = vec3(0.0);`,
        `{
          vec2 uv = vec2(vPos.x, -vPos.z) / ${(LUDO.half * 2).toFixed(4)} + 0.5;
          vec3 c = texture2D(uPrint, uv).rgb;
          // Paper under the lamination, a little worn; the card folds in the middle.
          c = pow(c, vec3(1.18)) * (0.70 + 0.07 * twNoise(vPos.xzy * 38.0));
          float fold = abs(vPos.x) * 1000.0, px = max(fwidth(fold), 0.02);
          c *= 1.0 - 0.45 * smoothstep(0.25 + px, 0.0, fold) * min(1.0, 0.35 / px);
          c *= 1.0 - 0.10 * smoothstep(2.2, 0.3, fold);
          if (vPos.y < ${(LUDO.thick - 0.0009).toFixed(4)}) c = vec3(0.012, 0.016, 0.04);
          float pulse = 0.5 + 0.5 * sin(uPulse * 5.0);
          for (int i = 0; i < ${MARKS}; i++) {
            float kind = uMarks[i].z;
            if (kind < 0.5) continue;
            float d = length(vPos.xz - uMarks[i].xy) * 1000.0, dx = max(fwidth(d), 0.02);
            vec3 tint = kind < 2.5 ? vec3(1.0, 1.0, 0.96) : kind < 3.5 ? vec3(0.0, 0.50, 0.46) : vec3(1.0, 0.16, 0.06);
            float r = kind < 1.5 ? 10.4 + pulse * 1.2 : 11.0, w = kind < 1.5 ? 1.3 : 1.8;
            float ring = smoothstep(w + dx, w - dx, abs(d - r));
            float dark = smoothstep(w + 1.0 + dx, w + 0.4 - dx, abs(d - r));
            float fill = kind > 2.5 ? 0.75 * smoothstep(r, r - 4.0, d) * (0.6 + 0.4 * pulse) : 0.0;
            c = mix(c, vec3(0.02), dark * 0.75);
            float on = max(ring, fill);
            c *= 1.0 - on; tGlow = mix(tGlow, tint * 0.85, on);
          }
          tRough = 0.46;
          tShade = vOpen;
          diffuseColor.rgb = c;
        }`,
      );
      s.fragmentShader = s.fragmentShader
        .replace('#include <roughnessmap_fragment>', ROUGH)
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance += tGlow;',
        );
    });
    this.mesh = new THREE.Mesh(slab(LUDO.half, LUDO.thick, 0.0008), material);
    this.mesh.position.set(LUDO.x, MAT.thick, 0);
    this.mesh.name = 'ludo-board';
  }

  mark(list: readonly LudoMark[], spot: (m: LudoMark) => THREE.Vector3) {
    this.marks.forEach((v, i) => {
      const m = list[i];
      if (!m) v.set(0, 0, 0, 0);
      else {
        const p = spot(m);
        v.set(p.x - LUDO.x, p.z, m.kind, 0);
      }
    });
  }

  update(dt: number) {
    this.time.value = (this.time.value + dt) % 1000;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.print?.dispose();
  }
}
