import * as THREE from 'three';
import { Baked } from '../board/bake';
import type { TableLight } from '../board/light';
import { fragment, ROUGH, vertex } from '../board/materials';
import { slab } from '../board/mesh';
import { WOOD_GLSL } from '../board/wood';

// The chess board: 50 mm squares of boxwood and sheesham in a sheesham frame,
// with an inlaid line and coordinates. Squares light up for the player through
// an 8 x 8 picture, so marks cost no extra drawing.

export const SQUARE = 0.05;
export const BOARD = { half: 0.232, thick: 0.017 };

/** Middle of a square on the board's surface; a1 is near the white player, left. */
export const squareCenter = (
  file: number,
  rank: number,
): [x: number, z: number] => [(file - 3.5) * SQUARE, (3.5 - rank) * SQUARE];

/** Letters a-h and 1-8, white on black, one per 64 px cell. */
function letters(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#000';
  c.fillRect(0, 0, 512, 128);
  c.fillStyle = '#fff';
  c.font = '600 46px Georgia, "Times New Roman", serif';
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  for (let i = 0; i < 8; i += 1) {
    c.fillText('abcdefgh'[i]!, 32 + i * 64, 46);
    c.fillText(String(i + 1), 32 + i * 64, 112);
  }
  const t = new THREE.CanvasTexture(canvas);
  t.anisotropy = 8;
  t.generateMipmaps = true;
  return t;
}

/** What a square shows. All values fade in and out. */
export interface SquareMark {
  /** 0 nothing, 0.5 a quiet move, 1 a capture. */
  hint: number;
  last: number;
  check: number;
  /** 0.5 cursor, 1 chosen piece. */
  cursor: number;
}

/** The board from above, without marks: `vUv` runs over the whole board. */
const WOOD = /* glsl */ `{
  vec2 p = (vUv - 0.5) * vec2(1.0, -1.0) * ${(BOARD.half * 2000).toFixed(1)}; // millimetres
  float rough;
  vec2 a = abs(p);
  float px = max(length(fwidth(p)) * 0.7, 0.02);
  float big = max(a.x, a.y);
  vec3 c;
  if (big < 200.0) {
    vec2 q = (p + 200.0) / 50.0, id = floor(q), f = (fract(q) - 0.5) * 50.0;
    float dark = mod(id.x + id.y, 2.0);
    float r1 = twHash(vec3(id, 1.0)), r2 = twHash(vec3(id, 7.0));
    // Each square is its own slice of veneer, all with the grain running away from White.
    vec3 w = vec3(f.x * 0.001 + (r1 - 0.5) * 0.05, f.y * 0.001 * (r2 > 0.5 ? 1.0 : -1.0) + r2 * 3.0, 0.022 + r2 * 0.03);
    c = dark > 0.5 ? twSheesham(w, r1 * 6.0) * vec3(1.02, 0.90, 0.80) : twBoxwood(w, r1 * 6.0) * 0.97;
    c *= 0.94 + 0.12 * r2;
    vec2 e = 25.0 - abs(f);
    c *= 1.0 - 0.55 * smoothstep(0.16 + px, 0.0, min(e.x, e.y)) * min(1.0, 0.25 / px);
    rough = 0.30 + 0.16 * twNoise(vec3(p * 0.05, 1.0));
  } else {
    // Frame: planks with mitred corners.
    float upright = step(a.y, a.x);
    float along = mix(p.x, p.y, upright), across = big - 200.0, far = mix(p.y, p.x, upright);
    vec3 w = vec3(across * 0.001 + 0.004 + 0.012 * step(0.0, far) + upright * 0.02, along * 0.001 + upright * 2.0, ${(BOARD.thick + 0.03).toFixed(3)});
    c = twSheesham(w, 2.0 + upright * 3.0 + step(0.0, far)) * 0.92;
    c *= 1.0 - 0.6 * smoothstep(0.22 + px, 0.0, abs(a.x - a.y)) * min(1.0, 0.3 / px);
    // Inlaid boxwood line.
    float line = smoothstep(0.7 + px, 0.7 - px, abs(across - 4.6)) * min(1.0, 0.9 / px);
    vec3 pale = twBoxwood(w * vec3(1.0, 1.0, 1.0), 9.0);
    c = mix(c, pale, line);
    // Coordinates: near and left read from White's chair, far and right from Black's.
    float cell = floor((along + 200.0) / 50.0), mid = (fract((along + 200.0) / 50.0) - 0.5) * 50.0, off = across - 17.5;
    float ink = 0.0;
    if (cell >= 0.0 && cell < 8.0) {
      if (upright < 0.5) ink = p.y > 0.0 ? bLetter(vec2(mid, -off), cell, 1.0) : bLetter(vec2(-mid, -off), cell, 1.0);
      else ink = p.x < 0.0 ? bLetter(vec2(-off, -mid), 7.0 - cell, 0.0) : bLetter(vec2(-off, mid), 7.0 - cell, 0.0);
    }
    c = mix(c, pale * 1.05, smoothstep(0.3, 0.7, ink) * 0.92);
    rough = 0.34;
  }
  baked = vec4(c, rough);
}`;

/** Wood from the picture, and what the squares show the player. */
const BOARD_COLOR = /* glsl */ `{
  // The edge of the board carries on the grain of the frame above it.
  vec2 at = vPos.xz, past = abs(at) - ${BOARD.half.toFixed(4)} + max(0.0, ${BOARD.thick.toFixed(4)} - vPos.y);
  if (vPos.y < ${(BOARD.thick - 0.0017).toFixed(4)}) at -= sign(at) * max(past, 0.0) * 0.5;
  vec4 wood = texture2D(uWood, at * vec2(1.0, -1.0) / ${(BOARD.half * 2).toFixed(4)} + 0.5);
  vec3 c = wood.rgb;
  tRough = wood.a;
  vec2 p = vPos.xz * 1000.0;            // millimetres
  float px = max(length(fwidth(p)) * 0.7, 0.02);
  if (max(abs(p.x), abs(p.y)) < 200.0) {
    vec2 q = (p + 200.0) / 50.0, id = floor(q), f = (fract(q) - 0.5) * 50.0;
    vec4 mark = texture2D(uMarks, (id + 0.5) / 8.0);
    float d = length(f), box = max(abs(f.x), abs(f.y));
    vec3 light = vec3(0.0); float cover = 0.0;
    // Last move: a warm wash with a soft edge.
    float wash = mark.g * (0.34 + 0.30 * smoothstep(14.0, 25.0, box));
    light = mix(light, vec3(0.95, 0.56, 0.08), wash); cover = max(cover, wash);
    float red = mark.b * smoothstep(30.0, 6.0, d) * 0.85;
    light = mix(light, vec3(0.95, 0.05, 0.02), red); cover = max(cover, red);
    float dot_ = step(0.3, mark.r) * step(mark.r, 0.7) * smoothstep(7.2 + px, 7.2 - px, d) * 0.88;
    light = mix(light, vec3(0.06, 0.70, 0.60), dot_); cover = max(cover, dot_);
    float ring = step(0.7, mark.r) * smoothstep(1.7 + px, 1.7 - px, abs(d - 21.6)) * 0.92;
    light = mix(light, vec3(0.95, 0.16, 0.05), ring); cover = max(cover, ring);
    // Cursor: a rounded frame; the chosen piece has a stronger one.
    vec2 k = abs(f) - 18.6; float frame = length(max(k, 0.0)) + min(max(k.x, k.y), 0.0) - 4.2;
    float edge = step(0.3, mark.a) * smoothstep(1.05 + px, 1.05 - px, abs(frame));
    float fill = step(0.8, mark.a) * smoothstep(px, -px, frame) * 0.38;
    vec3 pick = mark.a > 0.8 ? vec3(1.0, 0.66, 0.14) : vec3(0.92, 0.95, 0.98);
    light = mix(light, pick, max(edge, fill)); cover = max(cover, max(edge * 0.95, fill));
    c *= 1.0 - cover * 0.9;
    tGlow = light * light * 0.95;
  }
  tShade = vOpen;
  diffuseColor.rgb = c;
}`;

export class ChessBoard {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  private readonly data = new Uint8Array(8 * 8 * 4);
  private readonly now = new Float32Array(8 * 8 * 4);
  private readonly want = new Float32Array(8 * 8 * 4);
  private readonly marks: THREE.DataTexture;
  private readonly letters = letters();
  private readonly wood = new Baked(
    2048,
    `${WOOD_GLSL}
    uniform sampler2D uLetters;
    float bLetter(vec2 at, float index, float row) {
      // 9 mm cell, letter upright towards the reader.
      vec2 uv = at / 9.0 + 0.5;
      if (min(uv.x, uv.y) < 0.02 || max(uv.x, uv.y) > 0.98) return 0.0;
      return texture2D(uLetters, vec2((index + uv.x) / 8.0, (row + uv.y) / 2.0)).r;
    }`,
    WOOD,
    { uLetters: { value: this.letters } },
  );

  constructor(light: TableLight) {
    this.marks = new THREE.DataTexture(this.data, 8, 8, THREE.RGBAFormat);
    this.marks.needsUpdate = true;
    const material = new THREE.MeshPhysicalMaterial({
      clearcoat: 0.38,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.54,
    });
    light.apply(material, 'chess-board', true, (s) => {
      s.uniforms.uMarks = { value: this.marks };
      s.uniforms.uWood = { value: this.wood.texture };
      vertex(
        s,
        'attribute vec2 part; varying vec3 vPos; varying float vOpen;',
        'vPos = position; vOpen = part.x;',
      );
      fragment(
        s,
        `varying vec3 vPos; varying float vOpen; uniform sampler2D uMarks, uWood;
        float tRough = 0.36; vec3 tGlow = vec3(0.0);`,
        BOARD_COLOR,
      );
      s.fragmentShader = s.fragmentShader
        .replace('#include <roughnessmap_fragment>', ROUGH)
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance += tGlow;',
        );
    });
    this.mesh = new THREE.Mesh(slab(BOARD.half, BOARD.thick, 0.0016), material);
    this.mesh.name = 'chess-board';
  }

  /** Has the wood drawn; true once it is there. */
  draw(renderer: THREE.WebGLRenderer, first: boolean): boolean {
    if (first) this.wood.prepare(renderer);
    return this.wood.draw(renderer);
  }

  mark(file: number, rank: number, m: Partial<SquareMark>) {
    const i = ((7 - rank) * 8 + file) * 4;
    if (m.hint !== undefined) this.want[i] = m.hint;
    if (m.last !== undefined) this.want[i + 1] = m.last;
    if (m.check !== undefined) this.want[i + 2] = m.check;
    if (m.cursor !== undefined) this.want[i + 3] = m.cursor;
  }

  clearMarks() {
    this.want.fill(0);
  }

  update(dt: number) {
    let changed = false;
    const k = 1 - Math.exp(-dt * 16);
    for (let i = 0; i < this.want.length; i += 1) {
      const gap = this.want[i]! - this.now[i]!;
      if (gap === 0) continue;
      // Kinds of mark (dot or ring, cursor or chosen) switch at once, only brightness fades.
      const kind = i % 4 === 0 || i % 4 === 3;
      this.now[i] =
        kind || Math.abs(gap) < 0.01 ? this.want[i]! : this.now[i]! + gap * k;
      this.data[i] = Math.round(this.now[i]! * 255);
      changed = true;
    }
    if (changed) this.marks.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.marks.dispose();
    this.letters?.dispose();
    this.wood.dispose();
  }
}
