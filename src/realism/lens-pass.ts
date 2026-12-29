import {
  Matrix4,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
} from 'three';
import type { PerspectiveCamera, WebGLRenderer } from 'three';
import {
  FullScreenQuad,
  Pass,
} from 'three/examples/jsm/postprocessing/Pass.js';
import { lens, stepLens } from '../fx/lens';
import { air } from './atmosphere';

// Light shafts between trees and houses, the smear of a fast drive and a soft background, in one
// pass over the finished picture ("high" and "ultra" only). All three come from the depth of the
// picture. When none of them is wanted the pass is skipped and costs nothing.

/** Side of the picture of the shafts as a share of the screen. */
const SMALL = 0.25;
/** A camera that jumps (a cut, a teleport) does not smear: metres, and radians, in one picture. */
const JUMP = 3,
  TURN = 0.35;

const VERTEX =
  'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const SHAFTS = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tDepth; uniform vec2 uSun; uniform float uAspect;
void main(){
  vec2 way = uSun - vUv;
  float far = length(way * vec2(uAspect, 1.0));
  float start = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  // Not further than this much of the screen: a long way would only count the same sky again.
  way *= min(1.0, 0.75 / max(far, 1e-3)) / 22.0;
  float open = 0.0, sum = 0.0;
  for (int i = 0; i < 22; i++) {
    vec2 at = vUv + way * (float(i) + start);
    float w = 1.0 - float(i) / 30.0;
    open += step(0.99999, textureLod(tDepth, clamp(at, 0.001, 0.999), 0.0).r) * w;
    sum += w;
  }
  gl_FragColor = vec4(vec3(open / sum * exp(-far * 2.1)), 1.0);
}`;

const LENS = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tDiffuse, tDepth, tShafts;
uniform mat4 uBack, uBefore; uniform vec3 uEye;
uniform vec3 uShaft; uniform vec4 uLens; uniform vec2 uTexel;
vec3 place(vec2 at, float depth){ vec4 p = uBack * vec4(vec3(at, depth) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
void main(){
  float depth = textureLod(tDepth, vUv, 0.0).r;
  vec3 col = texture2D(tDiffuse, vUv).rgb;
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (uLens.x > 0.0 || uLens.w > 0.0) {
    vec3 at = place(vUv, depth);
    float away = distance(at, uEye);
    if (uLens.w > 0.0) {
      // Out of focus: a round spot, larger the further from the sharp distance.
      float spot = min(uLens.w * abs(1.0 - uLens.z / away) * 9.0, 7.0);
      if (spot > 0.6) {
        vec3 sum = col; float n = 1.0;
        for (int i = 1; i < 18; i++) {
          float r = sqrt(float(i) / 17.0) * spot, a = float(i) * 2.39996 + noise * 6.2832;
          vec2 off = vUv + vec2(cos(a), sin(a)) * r * uTexel;
          // What is sharp and in front does not bleed into the soft part.
          float d = distance(place(off, textureLod(tDepth, off, 0.0).r), uEye);
          float w = d < away * 0.8 ? clamp(uLens.w * abs(1.0 - uLens.z / d) * 9.0 / spot, 0.0, 1.0) : 1.0;
          sum += textureLod(tDiffuse, off, 0.0).rgb * w; n += w;
        }
        col = sum / n;
      }
    }
    if (uLens.x > 0.0) {
      vec4 was = uBefore * vec4(at, 1.0);
      vec2 path = vUv - (was.xy / was.w * 0.5 + 0.5);
      path *= uLens.x * smoothstep(uLens.y, uLens.y * 2.2, away);
      float l = length(path);
      path *= min(1.0, 0.022 / max(l, 1e-5));
      if (l > 0.0007) {
        vec3 sum = col; float n = 1.0;
        for (int i = 0; i < 7; i++) {
          vec2 off = vUv + path * ((float(i) + noise) / 7.0 - 0.5);
          // The own car is no part of the smear behind it.
          float w = smoothstep(uLens.y * 0.8, uLens.y * 1.3, distance(place(off, textureLod(tDepth, off, 0.0).r), uEye)) + 0.001;
          sum += textureLod(tDiffuse, off, 0.0).rgb * w; n += w;
        }
        col = sum / n;
      }
    }
  }
  if (uShaft.r > 0.0) {
    vec2 px = uTexel * 2.5;
    float light = (textureLod(tShafts, vUv + px * vec2(1.0, 0.4), 0.0).r + textureLod(tShafts, vUv + px * vec2(-0.4, 1.0), 0.0).r
      + textureLod(tShafts, vUv - px * vec2(1.0, 0.4), 0.0).r + textureLod(tShafts, vUv - px * vec2(-0.4, 1.0), 0.0).r) * 0.25;
    // The sky has its own glare round the sun.
    col += uShaft * light * (depth > 0.99999 ? 0.25 : 1.0);
  }
  gl_FragColor = vec4(col, 1.0);
}`;

export class LensPass extends Pass {
  private readonly small = new WebGLRenderTarget(1, 1, { depthBuffer: false });
  private readonly shafts = new ShaderMaterial({
    name: 'light-shafts',
    vertexShader: VERTEX,
    fragmentShader: SHAFTS,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tDepth: { value: null },
      uSun: { value: new Vector2() },
      uAspect: { value: 1 },
    },
  });
  private readonly glass = new ShaderMaterial({
    name: 'lens',
    vertexShader: VERTEX,
    fragmentShader: LENS,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tDiffuse: { value: null },
      tDepth: { value: null },
      tShafts: { value: this.small.texture },
      uBack: { value: new Matrix4() },
      uBefore: { value: new Matrix4() },
      uEye: { value: new Vector3() },
      uShaft: { value: new Vector3() },
      /** Smear, what stays sharp for it (m), sharp distance (m), softness of the rest. */
      uLens: { value: { x: 0, y: 6, z: 0, w: 0 } },
      uTexel: { value: new Vector2() },
    },
  });
  private readonly quad = new FullScreenQuad();
  private readonly now = new Matrix4();
  private readonly last = new Matrix4();
  private readonly lastEye = new Vector3();
  private readonly ahead = new Vector3();
  private readonly lastAhead = new Vector3();
  private readonly sun = new Vector3();
  private known = false;

  constructor(private readonly camera: PerspectiveCamera) {
    super();
  }

  /** The materials, to have their shaders built before the first picture. */
  get looks(): readonly ShaderMaterial[] {
    return [this.shafts, this.glass];
  }

  override setSize(width: number, height: number): void {
    this.small.setSize(
      Math.max(1, Math.round(width * SMALL)),
      Math.max(1, Math.round(height * SMALL)),
    );
    // Blur is counted in lines of a picture of 720, so that it looks the same on every screen.
    this.glass.uniforms.uTexel!.value.set(
      height / Math.max(1, width) / 720,
      1 / 720,
    );
    this.shafts.uniforms.uAspect!.value = width / Math.max(1, height);
  }

  /** Before each picture: is there anything to do? `inside`: no sun shafts in rooms. */
  prepare(dt: number, inside: boolean): void {
    stepLens(dt);
    const { camera } = this,
      u = this.glass.uniforms;
    camera.updateMatrixWorld();
    this.now.copy(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
    camera.getWorldDirection(this.ahead);
    const eye = u.uEye!.value as Vector3;
    eye.setFromMatrixPosition(camera.matrixWorld);
    const jumped =
      !this.known ||
      eye.distanceTo(this.lastEye) > JUMP ||
      this.ahead.angleTo(this.lastAhead) > TURN;
    // The shutter is open for the same time, whatever the number of pictures a second.
    const open = Math.min(2, 1 / 60 / Math.max(dt, 1e-3));
    const l = u.uLens!.value as { x: number; y: number; z: number; w: number };
    l.x = jumped ? 0 : lens.motion * open;
    l.y = lens.keep;
    l.z = lens.focus;
    l.w = lens.soft;
    (u.uBefore!.value as Matrix4).copy(this.last);
    (u.uBack!.value as Matrix4).copy(this.now).invert();
    this.last.copy(this.now);
    this.lastEye.copy(eye);
    this.lastAhead.copy(this.ahead);
    this.known = true;

    // The sun on the screen. Low sun has the most haze before it; clouds and night have none.
    const dir = air.uSunDir.value,
      facing = Math.max(0, (this.ahead.dot(dir) - 0.25) / 0.45),
      clear = 1 - Math.min(1, Math.max(0, (air.uCloud.value.z - 0.6) / 0.35));
    const power = inside
      ? 0
      : Math.min(1, facing) *
        clear *
        air.uDay.value *
        (0.07 + 0.39 * Math.max(0, 1 - dir.y / 0.6));
    const shaft = u.uShaft!.value as Vector3;
    if (power < 0.01) shaft.set(0, 0, 0);
    else {
      this.sun.copy(dir).multiplyScalar(1000).add(eye).applyMatrix4(this.now);
      (this.shafts.uniforms.uSun!.value as Vector2).set(
        this.sun.x * 0.5 + 0.5,
        this.sun.y * 0.5 + 0.5,
      );
      const { r, g, b } = air.uSunColor.value;
      shaft.set(r, g * 0.95, b * 0.85).multiplyScalar(power);
    }
    this.enabled = shaft.x > 0 || l.x > 0 || l.w > 0;
  }

  override render(
    renderer: WebGLRenderer,
    writeBuffer: WebGLRenderTarget,
    readBuffer: WebGLRenderTarget,
  ): void {
    const u = this.glass.uniforms;
    if ((u.uShaft!.value as Vector3).x > 0) {
      this.shafts.uniforms.tDepth!.value = readBuffer.depthTexture;
      this.quad.material = this.shafts;
      renderer.setRenderTarget(this.small);
      this.quad.render(renderer);
    }
    u.tDiffuse!.value = readBuffer.texture;
    u.tDepth!.value = readBuffer.depthTexture;
    this.quad.material = this.glass;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  override dispose(): void {
    this.small.dispose();
    this.shafts.dispose();
    this.glass.dispose();
    this.quad.dispose();
  }
}
