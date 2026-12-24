import * as THREE from 'three';
import { air } from './atmosphere';
import { roof } from '../systems/roof-map';

/**
 * Rain round the player: falling drops and small splashes where they land. A
 * picture of the campus from above says how high everything is, so it stays dry
 * under roofs, trees and canopies, also when one looks out of a window.
 */

/** Side and height of the box of rain that moves along with the eye (m). */
const BOX = new THREE.Vector3(30, 15, 30);
const DROPS = 5200,
  SPLASHES = 700;
/** Side of the picture from above (m), its pixels, and how far one walks before a new one. */
const AREA = 72,
  PIXELS = 768,
  RENEW = 14;
const TOP = 45,
  DEPTH = 60;

const uniforms = {
  uClock: { value: 0 },
  uRain: { value: 0 },
  uEye: { value: new THREE.Vector3() },
  uWind: { value: new THREE.Vector2() },
  uRoof: { value: null as THREE.Texture | null },
  /** Middle of the picture from above (x, z). */
  uRoofAt: { value: new THREE.Vector2() },
};

const ROOF_GLSL = /* glsl */ `
#include <packing>
uniform sampler2D uRoof; uniform vec2 uRoofAt;
float roofAt(vec2 at){
  vec2 uv = (at - uRoofAt) / ${AREA.toFixed(1)} + 0.5;
  return ${TOP.toFixed(1)} - ${DEPTH.toFixed(1)} * unpackRGBAToDepth(textureLod(uRoof, vec2(uv.x, 1.0 - uv.y), 0.0));
}`;

/** Copies of a small square; `seed` is all that differs. */
function copies(count: number): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]),
      3,
    ),
  );
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const seed = new Float32Array(count * 4);
  let s = 7;
  for (let i = 0; i < seed.length; i++)
    seed[i] = (s = (s * 16807) % 2147483647) / 2147483647;
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
  g.instanceCount = 0;
  return g;
}

function drops() {
  const mesh = new THREE.Mesh(
    copies(DROPS),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { ...uniforms, uHorizon: air.uHorizon },
      vertexShader: /* glsl */ `
attribute vec4 seed; uniform float uClock; uniform vec3 uEye; uniform vec2 uWind; varying float vA; varying float vAcross;
${ROOF_GLSL}
void main(){
  const vec3 box = vec3(${BOX.x.toFixed(1)}, ${BOX.y.toFixed(1)}, ${BOX.z.toFixed(1)});
  vec3 fall = vec3(uWind.x * 0.55, -7.6 - 1.8 * seed.w, uWind.y * 0.55);
  vec3 low = uEye - box * vec3(0.5, 0.42, 0.5);
  vec3 p = mod(seed.xyz * box + fall * uClock - low, box) + low;
  vec3 toEye = uEye - p; float far = length(toEye);
  vec3 way = normalize(fall), side = normalize(cross(way, toEye));
  // Never thinner than a pixel: far drops get fainter instead.
  float wide = max(0.0022, far * 0.0011);
  vA = min(1.0, 0.0052 / wide) * smoothstep(0.35, 1.2, far) * smoothstep(15.0, 9.0, far);
  vA *= step(roofAt(p.xz), p.y);
  vAcross = position.x;
  p += side * position.x * wide - way * position.y * (0.3 + 0.3 * seed.w);
  gl_Position = vA < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
}`,
      fragmentShader: /* glsl */ `
uniform vec3 uHorizon; varying float vA; varying float vAcross;
void main(){
  gl_FragColor = vec4(uHorizon * 1.35 + 0.03, vA * 0.5 * (1.0 - vAcross * vAcross * 0.6));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 30;
  return mesh;
}

function splashes() {
  const mesh = new THREE.Mesh(
    copies(SPLASHES),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { ...uniforms, uHorizon: air.uHorizon },
      vertexShader: /* glsl */ `
attribute vec4 seed; uniform float uClock; uniform vec3 uEye; varying vec2 vAt; varying float vLife; varying float vA;
${ROOF_GLSL}
float hash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
void main(){
  float beat = uClock * (2.6 + seed.w) + seed.z * 9.0, turn = mod(floor(beat), 512.0);
  vLife = fract(beat);
  // A new place for every splash, in squares that stay where they are while one walks.
  vec2 at = vec2(hash(seed.xy * 91.0 + turn), hash(seed.yz * 57.0 + turn)) * 18.0;
  vec2 low = uEye.xz - 9.0;
  at = mod(at - low, 18.0) + low;
  float ground = roofAt(at), far = distance(uEye.xz, at);
  vA = smoothstep(9.0, 5.0, far) * step(ground, uEye.y - 0.4) * step(uEye.y - 4.5, ground);
  float size = (0.018 + 0.03 * seed.w) * (0.35 + vLife);
  vAt = vec2(position.x, position.y * 2.0 - 1.0);
  gl_Position = vA < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(at.x + vAt.x * size, ground + 0.02, at.y + vAt.y * size, 1.0);
}`,
      fragmentShader: /* glsl */ `
uniform vec3 uHorizon; varying vec2 vAt; varying float vLife; varying float vA;
void main(){
  float r = length(vAt), ring = smoothstep(0.55, 0.8, r) * smoothstep(1.0, 0.85, r), dot0 = smoothstep(0.35, 0.0, r) * (1.0 - vLife);
  gl_FragColor = vec4(uHorizon * 1.2 + 0.02, (ring * 0.55 + dot0 * 0.6) * (1.0 - vLife) * vA);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 29;
  // Both sides, as it is seen from above and the square may be turned over.
  mesh.material.side = THREE.DoubleSide;
  return mesh;
}

export class Rain {
  readonly group = new THREE.Group();
  private readonly drops = drops();
  private readonly splashes = splashes();
  private readonly above = new THREE.OrthographicCamera(
    -AREA / 2,
    AREA / 2,
    AREA / 2,
    -AREA / 2,
    0,
    DEPTH,
  );
  private readonly height = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    side: THREE.DoubleSide,
  });
  private map: THREE.WebGLRenderTarget | undefined;
  private age = 0;
  private reading = false;

  constructor() {
    this.group.name = 'rain';
    this.group.visible = false;
    this.group.add(this.splashes, this.drops);
    // Looking straight down, with north at the top of the picture.
    this.above.up.set(0, 0, -1);
  }

  /**
   * One frame. `amount` 0..1, `share` how many of the drops this computer can
   * afford, `skip` what is not a roof (people, birds, grass).
   */
  update(
    gl: THREE.WebGLRenderer,
    scene: THREE.Scene,
    eye: THREE.Vector3,
    delta: number,
    weather: { rain: number; wind: readonly [number, number] },
    share: number,
    skip: (o: THREE.Object3D) => boolean,
  ): void {
    const on = weather.rain > 0.01;
    this.group.visible = on;
    if (!on) return;
    uniforms.uClock.value = (uniforms.uClock.value + delta) % 4096;
    uniforms.uEye.value.copy(eye);
    uniforms.uWind.value.set(...weather.wind);
    const many = Math.pow(weather.rain, 0.8) * share;
    this.drops.geometry.instanceCount = Math.round(DROPS * many);
    this.splashes.geometry.instanceCount = Math.round(SPLASHES * many);
    const at = uniforms.uRoofAt.value;
    this.age += delta;
    // Rooms and far buildings come and go: a new picture now and then even when standing still.
    if (
      !this.map ||
      this.age > 12 ||
      Math.hypot(eye.x - at.x, eye.z - at.y) > RENEW
    )
      this.look(gl, scene, eye, skip);
    // Read again as well when the picture moved on while the last one was read.
    if (
      roof.want &&
      !this.reading &&
      (!roof.map || roof.map.at[0] !== at.x || roof.map.at[1] !== at.y)
    )
      this.read(gl);
  }

  /** Hands the picture to the rules that ask for it, without holding up a frame. */
  private read(gl: THREE.WebGLRenderer): void {
    if (!this.map) return;
    const { x, y } = uniforms.uRoofAt.value;
    const data = new Uint8Array(PIXELS * PIXELS * 4);
    this.reading = true;
    gl.readRenderTargetPixelsAsync(this.map, 0, 0, PIXELS, PIXELS, data)
      .then(() => {
        if (roof.want)
          roof.map = {
            at: [x, y],
            side: AREA,
            pixels: PIXELS,
            top: TOP,
            depth: DEPTH,
            data,
          };
      })
      .catch(() => undefined) // the next picture may be readable
      .finally(() => (this.reading = false));
  }

  private look(
    gl: THREE.WebGLRenderer,
    scene: THREE.Scene,
    eye: THREE.Vector3,
    skip: (o: THREE.Object3D) => boolean,
  ): void {
    this.age = 0;
    this.map ??= new THREE.WebGLRenderTarget(PIXELS, PIXELS, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: false,
    });
    uniforms.uRoof.value = null;
    this.above.position.set(eye.x, TOP, eye.z);
    this.above.lookAt(eye.x, 0, eye.z);
    this.above.updateMatrixWorld();
    const hidden: THREE.Object3D[] = [];
    scene.traverseVisible((o) => {
      if (o === this.group || skip(o)) hidden.push(o);
    });
    hidden.forEach((o) => (o.visible = false));
    const before = {
      target: gl.getRenderTarget(),
      color: gl.getClearColor(new THREE.Color()),
      alpha: gl.getClearAlpha(),
      auto: gl.autoClear,
      shadows: gl.shadowMap.needsUpdate,
      material: scene.overrideMaterial,
    };
    gl.shadowMap.needsUpdate = false;
    scene.overrideMaterial = this.height;
    gl.autoClear = true;
    gl.setClearColor(0xffffff, 1);
    gl.setRenderTarget(this.map);
    gl.render(scene, this.above);
    gl.setRenderTarget(before.target);
    gl.setClearColor(before.color, before.alpha);
    gl.autoClear = before.auto;
    gl.shadowMap.needsUpdate = before.shadows;
    scene.overrideMaterial = before.material;
    hidden.forEach((o) => (o.visible = true));
    uniforms.uRoof.value = this.map.texture;
    uniforms.uRoofAt.value.set(eye.x, eye.z);
    if (roof.want && !this.reading) this.read(gl);
  }

  dispose(): void {
    this.map?.dispose();
    this.height.dispose();
    for (const m of [this.drops, this.splashes]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
