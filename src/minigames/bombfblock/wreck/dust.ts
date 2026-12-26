import * as THREE from 'three';
import { FAST_NOISE_GLSL } from '../../../realism/atmosphere';
import { onlyAsItself } from './ruin';
import { puffAt } from './clouds';
import type { Puff } from './clouds';
import { CELL, SIDE } from './puffs';

// The balls of dust: pictures that face the eye, lit by the sun as if they were
// round, drawn from back to front.

const VERTEX = /* glsl */ `
attribute vec4 iPlace; attribute vec4 iLook; attribute vec2 iKind;
uniform vec3 uSunDir;
varying vec2 vUv; varying vec4 vLook; varying vec2 vKind; varying vec2 vTurn; varying vec3 vWorld; varying vec3 vSun; varying vec3 vUp;
varying vec3 vFogWorld;
void main(){
  float c = cos(iLook.x), s = sin(iLook.x);
  vTurn = vec2(c, s);
  vec2 cell = vec2(mod(iLook.y, ${SIDE}.0), floor(iLook.y / ${SIDE}.0));
  vUv = (cell + position.xy * 0.494 + 0.5) / ${SIDE}.0;
  vec4 eye = modelViewMatrix * vec4(iPlace.xyz, 1.0);
  vec2 off = mat2(c, s, -s, c) * position.xy * iPlace.w * 0.5;
  // Nobody sees a flat picture pass his nose, and what would fill the whole
  // picture is too dear: there the haze of the air takes over.
  float near = smoothstep(2.0, 13.0, -eye.z - iPlace.w * 0.16);

  eye.xy += off;
  vWorld = vFogWorld = cameraPosition + eye.xyz * mat3(viewMatrix);
  vLook = vec4(iLook.z * near, iLook.w, 0.0, 0.0); vKind = iKind;
  vSun = mat3(viewMatrix) * uSunDir; vUp = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0);
  gl_Position = vLook.x < 0.012 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * eye;
}`;
const FRAGMENT = /* glsl */ `
uniform sampler2D uPuffs; uniform float fogDensity; uniform vec3 fogColor;
uniform vec3 uSunDir, uSunColor, uHorizon, uZenith; uniform float uDay; uniform vec4 uWeather; uniform float uSunPower;
varying vec2 vUv; varying vec4 vLook; varying vec2 vKind; varying vec2 vTurn; varying vec3 vWorld; varying vec3 vSun; varying vec3 vUp;
varying vec3 vFogWorld;
${FAST_NOISE_GLSL}
void main(){
  vec4 p = texture2D(uPuffs, vUv);
  float fray = nValue(vUv * 46.0 + vWorld.y * 0.05);
  float a = p.a * smoothstep(vKind.y, vKind.y + 0.4, p.a * (0.62 + 0.6 * fray)) * vLook.x;
  // It lies on the ground softly.
  a *= smoothstep(-0.35, 1.5, vWorld.y);
  if (a < 0.01) discard;
  vec2 q = p.xy * 2.0 - 1.0;
  vec3 n = vec3(mat2(vTurn.x, vTurn.y, -vTurn.y, vTurn.x) * q, 0.0);
  n.z = sqrt(max(0.05, 1.0 - dot(n.xy, n.xy)));
  float lit = dot(n, vSun), up = dot(n, vUp) * 0.5 + 0.5;
  float day = clamp(lit * 0.72 + 0.34, 0.0, 1.0); day *= day * 0.4 + 0.6;
  // Light comes through thin edges when the sun stands behind.
  float through = pow(max(-vSun.z, 0.0), 3.0) * (1.0 - p.a * 0.7);
  // Small curls over the big ones; from afar the folds are deeper.
  float curl = nValue(vUv * 31.0 + vWorld.xz * 0.02) * 0.6 + nValue(vUv * 83.0) * 0.4;
  float crease = mix(0.74, 1.06, p.b) * (0.84 + 0.3 * curl), low = smoothstep(-2.0, 13.0, vWorld.y);
  vec3 own = mix(vec3(0.105, 0.097, 0.09), vec3(0.43, 0.4, 0.355), vKind.x);
  vec3 light = uSunColor * uSunPower * (day * mix(0.62, 1.0, low) + through * 0.7) * mix(0.72, 1.0, crease)
    + mix(uHorizon, uZenith, up * 0.6) * (0.34 + 0.42 * up) * (0.3 + 0.7 * uDay) * mix(0.6, 1.0, low);
  vec3 c = own * light * crease;
  c = mix(c, mix(vec3(5.0, 1.5, 0.28), vec3(9.0, 5.4, 2.2), p.b * p.a), vLook.y);
  a = max(a, vLook.y * p.a);
  #include <fog_none>
  float far = 1.0 - exp(-fogDensity * length(vWorld - cameraPosition));
  c = mix(c, fogColor, clamp(far, 0.0, 0.9));
  gl_FragColor = vec4(c, min(a, 0.97));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`.replace('  #include <fog_none>\n', '');

export class Dust {
  readonly mesh: THREE.Mesh<
    THREE.InstancedBufferGeometry,
    THREE.ShaderMaterial
  >;
  private readonly place: THREE.InstancedBufferAttribute;
  private readonly look: THREE.InstancedBufferAttribute;
  private readonly kind: THREE.InstancedBufferAttribute;
  private readonly work: Float32Array;
  private readonly far: Float32Array;
  private readonly order: Uint16Array;
  private readonly eye = new THREE.Vector3();
  private readonly back = new THREE.Matrix4();
  /** Balls in the last picture. */
  count = 0;

  constructor(
    parent: THREE.Object3D,
    private readonly puffs: readonly Puff[],
    picture: Uint8Array,
  ) {
    const n = puffs.length;
    const map = new THREE.DataTexture(
      picture as Uint8Array<ArrayBuffer>,
      CELL * SIDE,
      CELL * SIDE,
      THREE.RGBAFormat,
    );
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.magFilter = THREE.LinearFilter;
    map.generateMipmaps = true;
    map.needsUpdate = true;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        // Eight corners: the empty ones of a square cost as much as the full.
        Array.from({ length: 8 }, (_, i) => {
          const a = ((i + 0.5) * Math.PI) / 4,
            r = 1 / Math.cos(Math.PI / 8);
          return [Math.cos(a) * r, Math.sin(a) * r, 0];
        }).flat(),
        3,
      ),
    );
    g.setIndex(Array.from({ length: 6 }, (_, i) => [0, i + 1, i + 2]).flat());
    const fresh = (size: number) =>
      new THREE.InstancedBufferAttribute(
        new Float32Array(n * size),
        size,
      ).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPlace', (this.place = fresh(4)));
    g.setAttribute('iLook', (this.look = fresh(4)));
    g.setAttribute('iKind', (this.kind = fresh(2)));
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        name: 'dust',
        transparent: true,
        depthWrite: false,
        uniforms: {
          uPuffs: { value: map },
          uSunPower: { value: 2 },
          fogDensity: { value: 0.002 },
          fogColor: { value: new THREE.Color() },
        },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
      }),
    );
    this.mesh.name = 'dust';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 30;
    onlyAsItself(this.mesh);
    parent.add(this.mesh);
    this.work = new Float32Array(n * 10);
    this.far = new Float32Array(n);
    this.order = new Uint16Array(n);
  }

  update(t: number, camera: THREE.Camera, scene: THREE.Scene): void {
    const { work, far, order, puffs, mesh } = this;
    this.eye
      .setFromMatrixPosition(camera.matrixWorld)
      .applyMatrix4(this.back.copy(mesh.matrixWorld).invert());
    let n = 0;
    for (let i = 0; i < puffs.length; i += 1) {
      const o = i * 10;
      if (!puffAt(puffs[i]!, t, work, o)) continue;
      const x = work[o]! - this.eye.x,
        y = work[o + 1]! - this.eye.y,
        z = work[o + 2]! - this.eye.z,
        d = x * x + y * y + z * z;
      // Few are drawn: sorting by hand makes no garbage.
      let k = n;
      while (k > 0 && far[k - 1]! < d) {
        far[k] = far[k - 1]!;
        order[k] = order[k - 1]!;
        k -= 1;
      }
      far[k] = d;
      order[k] = i;
      n += 1;
    }
    const place = this.place.array,
      look = this.look.array,
      kind = this.kind.array;
    for (let k = 0; k < n; k += 1) {
      const o = order[k]! * 10;
      for (let a = 0; a < 4; a += 1) {
        place[k * 4 + a] = work[o + a]!;
        look[k * 4 + a] = work[o + 4 + a]!;
      }
      kind[k * 2] = work[o + 8]!;
      kind[k * 2 + 1] = work[o + 9]!;
    }
    this.place.needsUpdate = true;
    this.look.needsUpdate = true;
    this.kind.needsUpdate = true;
    this.count = mesh.geometry.instanceCount = n;
    const u = mesh.material.uniforms,
      fog = scene.fog as THREE.FogExp2 | null;
    if (fog) {
      u.fogDensity!.value = fog.density;
      (u.fogColor!.value as THREE.Color).copy(fog.color);
    }
  }

  dispose(): void {
    (this.mesh.material.uniforms.uPuffs!.value as THREE.Texture).dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.removeFromParent();
  }
}
