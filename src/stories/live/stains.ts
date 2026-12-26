import { CanvasTexture, Color, SRGBColorSpace, Vector3, Vector4 } from 'three';
import type { MeshStandardMaterial, SkinnedMesh } from 'three';

// Colour powder, egg and cream that stay on somebody: spots on the body at rest,
// so they move with the arms, the shirt and the face. Every person gets a copy
// of the shared material with a little more shader; nobody else is changed.

export const MOST = 24;
export const POWDER = 0,
  EGG = 1,
  CREAM = 2;
export type StainKind = typeof POWDER | typeof EGG | typeof CREAM;

/** The part of the back one can write on (m, body at rest). */
export const BACK = { x: 0.155, low: 1.06, high: 1.4 } as const;
export const INK_WIDE = 512,
  INK_HIGH = Math.round((INK_WIDE * (BACK.high - BACK.low)) / (BACK.x * 2));

const HEAD = /* glsl */ `
varying vec3 vRest; varying float vCream;
uniform vec4 uSpot[${MOST}]; uniform vec4 uDye[${MOST}]; uniform int uSpots;
uniform sampler2D uInk; uniform float uInkOn;
`;
const PAINT = /* glsl */ `
float roughnessFactor = vMask.r;
for (int i = 0; i < ${MOST}; i++) {
  if (i >= uSpots) break;
  vec4 s = uSpot[i], d = uDye[i];
  vec3 q = vRest - s.xyz;
  float line = float(i) * 3.7;
  // Egg and cream run down in streaks.
  if (d.w > 0.5 && q.y < 0.0) q.y *= mix(0.3, 1.05, nValue(vec2(vRest.x * 52.0 + vRest.z * 37.0, line)));
  float far = length(q);
  if (far > s.w * 1.5) continue;
  float n = nFbm(vRest.xy * 17.0 + vRest.z * 11.0 + line);
  float k = smoothstep(s.w, s.w * (d.w > 0.5 ? 0.86 : 0.3), far + (n - 0.47) * s.w * 0.95);
  if (d.w < 0.5) {
    float grain = nValue(vRest.xy * 260.0 + vRest.z * 210.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, d.rgb * (0.7 + 0.55 * grain), k * (0.7 + 0.28 * n));
    roughnessFactor = mix(roughnessFactor, 0.97, k);
  } else if (d.w < 1.5) {
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.83, 0.7), k * 0.6);
    float yolk = smoothstep(s.w * 0.62, s.w * 0.5, far + (n - 0.47) * s.w * 0.5);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.42, 0.02), yolk * 0.95);
    roughnessFactor = mix(roughnessFactor, 0.12, k);
  } else {
    diffuseColor.rgb = mix(diffuseColor.rgb, d.rgb * (0.86 + 0.2 * n), k);
    roughnessFactor = mix(roughnessFactor, 0.42, k);
  }
}
if (vCream > 0.02) {
  float n = nFbm(vRest.xy * 34.0 + vRest.z * 21.0);
  float k = smoothstep(0.2, 0.34, vCream + (n - 0.47) * 0.5);
  float swirl = 0.5 + 0.5 * sin((vRest.x + n * 0.05) * 150.0 + vRest.y * 90.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.95, 0.9, 0.82), vec3(0.85, 0.32, 0.4), smoothstep(0.78, 1.0, swirl) * 0.7) * (0.8 + 0.25 * n), k);
  roughnessFactor = mix(roughnessFactor, 0.4, k);
}
if (uInkOn > 0.5 && vRest.z > 0.03 && vMask.g < 0.5) {
  vec2 at = vec2(vRest.x / ${(BACK.x * 2).toFixed(3)} + 0.5, (vRest.y - ${BACK.low.toFixed(3)}) / ${(BACK.high - BACK.low).toFixed(3)});
  if (at.x > 0.0 && at.x < 1.0 && at.y > 0.0 && at.y < 1.0) {
    vec4 ink = texture2D(uInk, at);
    diffuseColor.rgb = mix(diffuseColor.rgb, ink.rgb / max(ink.a, 0.01), ink.a * 0.95);
  }
}
`;

const color = new Color();

export class Stains {
  private readonly spots = Array.from({ length: MOST }, () => new Vector4());
  private readonly dyes = Array.from({ length: MOST }, () => new Vector4());
  private readonly wide = new Float32Array(MOST);
  private next = 0;
  private count = 0;
  private busy = 0;
  readonly face = new Vector4(0, 0, 0, 0);
  private creamTo = 0;
  private readonly uniforms = {
    uSpot: { value: this.spots },
    uDye: { value: this.dyes },
    uSpots: { value: 0 },
    uCream: { value: this.face },
    uInk: { value: null as CanvasTexture | null },
    uInkOn: { value: 0 },
  };
  private material: MeshStandardMaterial | undefined;
  private ink: CanvasTexture | undefined;

  get total(): number {
    return this.count;
  }
  get creamed(): boolean {
    return this.creamTo > 0;
  }

  /** Gives this body its own material, once. */
  attach(mesh: SkinnedMesh): void {
    if (this.material) return;
    const base = mesh.material as MeshStandardMaterial;
    const m = base.clone();
    m.name = 'person-stained';
    m.onBeforeCompile = (s, renderer) => {
      base.onBeforeCompile(s, renderer);
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec3 vRest; varying float vCream; uniform vec4 uCream;',
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vRest = position; vCream = 0.0;
          if (uCream.w > 0.0) {
            vec3 q = position - uCream.xyz; q.x *= 1.15; q.y *= 0.85;
            vCream = smoothstep(uCream.w, uCream.w * 0.45, length(q));
            transformed += normal * vCream * (0.011 + 0.008 * sin(position.x * 170.0 + position.y * 60.0) * sin(position.y * 150.0));
          }`,
        );
      s.fragmentShader = s.fragmentShader
        .replace('varying vec3 vW;', `varying vec3 vW;\n${HEAD}`)
        .replace('float roughnessFactor = vMask.r;', PAINT);
    };
    m.customProgramCacheKey = () => 'person-stained';
    mesh.material = m;
    this.material = m;
  }

  /** A new spot; `at` is on the body at rest. When all are used the oldest goes. */
  add(kind: StainKind, at: Vector3, radius: number, dye = '#ffffff'): void {
    const i = this.next;
    this.next = (i + 1) % MOST;
    this.count += 1;
    this.uniforms.uSpots.value = Math.min(MOST, this.count);
    this.wide[i] = radius;
    this.spots[i]!.set(at.x, at.y, at.z, radius * 0.25);
    color.set(dye);
    this.dyes[i]!.set(color.r, color.g, color.b, kind);
    this.busy = 1.2;
  }
  /** Cream over the face; 0 takes it away again. */
  cream(at: Vector3, radius: number): void {
    this.face.set(at.x, at.y, at.z, this.face.w);
    this.creamTo = radius;
    this.busy = 1.2;
  }
  /** Writing on the back of the shirt. */
  write(canvas: HTMLCanvasElement): CanvasTexture {
    if (!this.ink) {
      this.ink = new CanvasTexture(canvas);
      this.ink.colorSpace = SRGBColorSpace;
      this.ink.anisotropy = 4;
      this.uniforms.uInk.value = this.ink;
      this.uniforms.uInkOn.value = 1;
    }
    this.ink.needsUpdate = true;
    return this.ink;
  }

  update(dt: number): void {
    if (this.busy <= 0) return;
    this.busy -= dt;
    const e = Math.min(1, dt * 9);
    const n = Math.min(MOST, this.count);
    for (let i = 0; i < n; i += 1) {
      const s = this.spots[i]!;
      s.w += (this.wide[i]! - s.w) * e;
    }
    this.face.w += (this.creamTo - this.face.w) * Math.min(1, dt * 16);
    if (this.creamTo === 0 && this.face.w < 0.01) this.face.w = 0;
  }

  dispose(): void {
    this.material?.dispose();
    this.ink?.dispose();
  }
}
