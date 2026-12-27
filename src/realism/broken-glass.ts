import * as THREE from 'three';
import { air } from './atmosphere';

// Cracks and holes that lie over the panes of the buildings, and the shards that
// fall out of them. The panes themselves stay as they are (one big mesh for each
// block): two draw calls while something is broken, none otherwise.

/** One pane, or the piece of a large one that breaks. */
export interface Pane {
  /** Which part of the campus it belongs to: "block-F". */
  part: string;
  /** Middle, on the glass. */
  x: number;
  y: number;
  z: number;
  /** Out of the house, level. */
  nx: number;
  nz: number;
  w: number;
  h: number;
  /** Where it was hit, from the middle (m): to the right as seen from outside, and up. */
  u: number;
  v: number;
}
/** What is drawn over a pane. */
export interface Damage {
  pane: Pane;
  /** Cracks, or a hole. */
  hole: boolean;
  /** 0..1: the same pane always breaks in the same way. */
  seed: number;
  /** 1 there, 0 whole again. */
  shown: number;
}

export const MOST_PANES = 24;
export const MOST_SHARDS = 160;
/** Before the glass (m). */
const LIFT = 0.006;
/** Seconds the shards lie, and the seconds they take to fade. */
const LIE = 6,
  FADE = 1;

const CRACKS = /* glsl */ `
  float h1(float n) { return fract(sin(n * 12.9898 + vLook.y * 78.233) * 43758.5453); }
  float line(float d, float w, float px) { return (1.0 - smoothstep(w, w + px, d)) * min(1.0, 1.6 * w / px + 0.25); }
  // Spokes that run out from where it was hit, and a web of straight pieces between them.
  vec2 cracks(vec2 p, float px) {
    const float N = 13.0;
    float r = length(p) + 1e-4, a = atan(p.y, p.x) / 6.28319 + 0.5;
    a += 0.004 * sin(r * 15.0 + vLook.y * 40.0);
    float s = a * N, near = 9.0, own = 0.0, from = 0.0, to = 99.0;
    float i = floor(s);
    for (float k = -1.0; k < 2.5; k += 1.0) {
      float id = mod(i + k + N, N), at = i + k + 0.7 * (h1(id) - 0.5);
      float reach = h1(id + 31.0) > 0.45 ? 9.0 : 0.16 + 0.5 * h1(id + 57.0);
      float d = abs(s - at) / N * 6.28319 * r;
      near = min(near, d + 9.0 * step(reach, r));
      if (s >= at) { own = id; from = at; } else to = min(to, at);
    }
    float middle = (0.5 * (from + to) - s) / N * 6.28319;
    float span = r * cos(middle), step_ = log2(span / 0.035) * 1.35 + 0.8 * h1(own + 11.0);
    float ring = abs(fract(step_) - 0.5), size = span * 0.51;
    float there = step(h1(own + 7.0 * floor(step_ + 0.5)), 0.78 - 0.9 * r);
    float web = there > 0.5 ? (0.5 - ring) * size : 9.0;
    float sharp = line(min(near, web), 0.0013, px);
    // Pieces lean a little: some of them catch the sky.
    float facet = h1(own * 3.0 + 17.0 * floor(step_));
    float crushed = 1.0 - smoothstep(0.02, 0.07, r + 0.02 * h1(floor(p.x * 260.0) + 91.0 * floor(p.y * 260.0)));
    return vec2(max(sharp * mix(1.0, 0.7, smoothstep(0.2, 1.0, r)), crushed * 0.9), 0.13 * facet * facet * smoothstep(1.1, 0.1, r));
  }
  // How far the splinters along one side of the frame reach in.
  float teeth(float along, float side) {
    float t = along / 0.15 + 0.7 * sin(along * 9.0 + side * 5.0) + 7.0 * h1(side), i = floor(t), f = t - i, tip = 0.2 + 0.6 * h1(i + side * 19.0);
    float up = f < tip ? f / tip : (1.0 - f) / (1.0 - tip), l = h1(i + side * 41.0);
    return 0.018 + (0.03 + 0.24 * l * l) * up;
  }`;

function paneMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'broken-glass',
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    uniforms: { uDay: air.uDay },
    vertexShader: /* glsl */ `
      attribute vec4 look; attribute vec4 cut;
      varying vec4 vLook; varying vec4 vCut; varying vec2 vP; varying vec3 vEye;
      void main() {
        vLook = look; vCut = cut; vP = position.xy * cut.xy;
        vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vec3 n = normalize(instanceMatrix[2].xyz), r = normalize(instanceMatrix[0].xyz), e = w.xyz - cameraPosition;
        vEye = vec3(dot(e, r), e.y, dot(e, n));
        // From afar the light models of the blocks stand there, which have no such panes.
        vLook.z *= 1.0 - smoothstep(60.0, 85.0, length(e));
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uDay;
      varying vec4 vLook; varying vec4 vCut; varying vec2 vP; varying vec3 vEye;
      ${CRACKS}
      void main() {
        if (vLook.z < 0.004) discard;
        vec2 p = vP - vCut.zw, half_ = vCut.xy * 0.5;
        float px = max(1e-4, 0.7 * max(length(dFdx(vP)), length(dFdy(vP))));
        float light = 0.05 + 0.95 * uDay;
        vec2 c = cracks(p, px);
        vec3 pale = vec3(0.62, 0.70, 0.71) * light;
        vec4 o = vec4(pale, max(c.x * 0.85, c.y));
        if (vLook.x > 1.5) {
          float rim = max(
            max(teeth(vP.x, 1.0) - (half_.y - vP.y), teeth(vP.x, 2.0) - (half_.y + vP.y)),
            max(teeth(vP.y, 3.0) - (half_.x - vP.x), teeth(vP.y, 4.0) - (half_.x + vP.x)));
          // The dark room behind: back wall, floor and sides, found along the view.
          vec3 e = normalize(vEye); e.z = min(e.z, -0.05);
          vec3 q = vec3(vP, 0.0);
          float back = -1.3 / e.z, down = e.y < -0.001 ? (-half_.y - 0.5 - q.y) / e.y : 99.0;
          float aside = ((e.x > 0.0 ? half_.x + 0.9 : -half_.x - 0.9) - q.x) / (abs(e.x) < 0.001 ? 0.001 : e.x);
          float t = min(back, min(down, aside));
          float shade = t == down ? 0.075 : t == back ? 0.026 : 0.040;
          vec3 room = vec3(1.0, 0.93, 0.84) * shade * (0.25 + 0.75 * uDay) * exp(-0.5 * t);
          float glass = smoothstep(-px, px, rim), edge = line(abs(rim), 0.002, px);
          o = mix(vec4(room, 1.0), vec4(pale, max(0.16, o.a * 0.7)), glass);
          o = mix(o, vec4(pale * 1.25, 1.0), edge * 0.8);
        }
        gl_FragColor = vec4(o.rgb, o.a * vLook.z);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

function shardMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'glass-shards',
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    uniforms: { uDay: air.uDay, uSunDir: air.uSunDir },
    vertexShader: /* glsl */ `
      attribute float fade; uniform vec3 uSunDir; varying float vFade; varying float vShine;
      void main() {
        vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vec3 n = normalize(instanceMatrix[2].xyz), e = normalize(w.xyz - cameraPosition);
        vShine = pow(abs(dot(reflect(e, n), uSunDir)), 12.0) + 0.35 * pow(1.0 - abs(dot(e, n)), 3.0);
        vFade = fade;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uDay; varying float vFade; varying float vShine;
      void main() {
        if (vFade < 0.004) discard;
        gl_FragColor = vec4((vec3(0.34, 0.43, 0.42) + vShine) * (0.05 + 0.95 * uDay), min(1.0, 0.5 + vShine) * vFade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

const m = new THREE.Matrix4(),
  spin = new THREE.Matrix4(),
  turn = new THREE.Euler(),
  size = new THREE.Vector3();
/** Numbers a shard keeps: x y z, vx vy vz, turn, its speed, ground, size, age (< 0: none). */
const N = 11;

export class BrokenGlass {
  readonly root = new THREE.Group();
  readonly panes: THREE.InstancedMesh;
  readonly shards: THREE.InstancedMesh;
  private readonly look: THREE.InstancedBufferAttribute;
  private readonly cut: THREE.InstancedBufferAttribute;
  private readonly fade: THREE.InstancedBufferAttribute;
  private readonly fly = new Float32Array(MOST_SHARDS * N);
  private next = 0;
  private flying = false;
  private seed = 1;

  constructor() {
    this.root.name = 'broken-glass';
    const quad = new THREE.PlaneGeometry(1, 1);
    this.look = attribute(quad, 'look', MOST_PANES, 4);
    this.cut = attribute(quad, 'cut', MOST_PANES, 4);
    this.panes = new THREE.InstancedMesh(quad, paneMaterial(), MOST_PANES);
    const piece = new THREE.BufferGeometry();
    piece.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [-0.5, -0.4, 0, 0.6, -0.2, 0, 0, 0.6, 0],
        3,
      ),
    );
    this.fade = attribute(piece, 'fade', MOST_SHARDS, 1);
    this.shards = new THREE.InstancedMesh(piece, shardMaterial(), MOST_SHARDS);
    for (const mesh of [this.panes, this.shards]) {
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.count = 0;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    }
    // After the glass doors, which are transparent too.
    this.panes.renderOrder = 2;
    this.shards.renderOrder = 3;
    for (let i = 0; i < MOST_SHARDS; i += 1) this.fly[i * N + 10] = -1;
    this.root.add(this.panes, this.shards);
  }

  /**
   * Builds the two shaders before the first crash: one picture with nothing in it,
   * which costs no draw call.
   */
  warm(): void {
    for (const mesh of [this.panes, this.shards]) {
      mesh.visible = true;
      mesh.onAfterRender = () => {
        mesh.visible = mesh.count > 0;
        mesh.onAfterRender = () => undefined;
      };
    }
  }

  /** Draws these from now on, at most `MOST_PANES`. */
  show(list: Iterable<Damage>): void {
    let n = 0;
    for (const { pane: p, hole, seed, shown } of list) {
      if (n >= MOST_PANES || shown <= 0) continue;
      // prettier-ignore
      m.set(
        p.nz * p.w, 0, p.nx, p.x + p.nx * LIFT,
        0, p.h, 0, p.y,
        -p.nx * p.w, 0, p.nz, p.z + p.nz * LIFT,
        0, 0, 0, 1,
      );
      this.panes.setMatrixAt(n, m);
      this.look.setXYZW(n, hole ? 2 : 1, seed, shown, 0);
      this.cut.setXYZW(n, p.w, p.h, p.u, p.v);
      n += 1;
    }
    this.panes.count = n;
    this.panes.visible = n > 0;
    this.panes.instanceMatrix.needsUpdate = true;
    this.look.needsUpdate = this.cut.needsUpdate = true;
  }

  private random(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  /** `count` shards fall out of the pane onto the ground at `ground`; the oldest make room. */
  shatter(p: Pane, count: number, ground: number, power: number): void {
    const { fly } = this;
    for (let k = 0; k < count; k += 1) {
      const i = this.next * N;
      this.next = (this.next + 1) % MOST_SHARDS;
      const u = (this.random() - 0.5) * p.w,
        v = (this.random() - 0.5) * p.h,
        out = 0.3 + this.random() * 1.6 * power,
        side = (this.random() - 0.5) * 1.6 * power;
      fly[i] = p.x + p.nz * u + p.nx * 0.04;
      fly[i + 1] = Math.max(ground + 0.02, p.y + v);
      fly[i + 2] = p.z - p.nx * u + p.nz * 0.04;
      fly[i + 3] = p.nx * out + p.nz * side;
      fly[i + 4] = this.random() * 1.4 * power;
      fly[i + 5] = p.nz * out - p.nx * side;
      fly[i + 6] = this.random() * 6;
      fly[i + 7] = (this.random() - 0.5) * 16;
      fly[i + 8] = ground + 0.008 + 0.004 * this.random();
      fly[i + 9] = 0.03 + 0.1 * this.random() ** 2;
      fly[i + 10] = 0;
    }
    if (count > 0) this.flying = true;
  }

  /** Shards that are still to be seen. */
  get falling(): number {
    let n = 0;
    for (let i = 0; i < MOST_SHARDS; i += 1)
      if (this.fly[i * N + 10]! >= 0) n += 1;
    return n;
  }

  update(dt: number): void {
    if (!this.flying) return;
    const { fly } = this;
    let n = 0;
    for (let s = 0; s < MOST_SHARDS; s += 1) {
      const i = s * N;
      if (fly[i + 10]! < 0) continue;
      const lies = fly[i + 1]! <= fly[i + 8]!;
      if (!lies) {
        fly[i + 4]! -= 9.81 * dt;
        for (let k = 0; k < 3; k += 1) fly[i + k]! += fly[i + 3 + k]! * dt;
        fly[i + 6]! += fly[i + 7]! * dt;
        if (fly[i + 1]! <= fly[i + 8]!) fly[i + 1] = fly[i + 8]!;
      } else fly[i + 10]! += dt;
      const age = fly[i + 10]!;
      if (age >= LIE + FADE) {
        fly[i + 10] = -1;
        continue;
      }
      const a = fly[i + 6]!;
      // On the ground they lie flat.
      if (lies) turn.set(-Math.PI / 2, 0, a);
      else turn.set(a, a * 0.7, a * 1.3);
      m.makeRotationFromEuler(turn);
      m.multiply(spin.makeScale(...size.setScalar(fly[i + 9]!).toArray()));
      m.setPosition(fly[i]!, fly[i + 1]!, fly[i + 2]!);
      this.shards.setMatrixAt(n, m);
      this.fade.setX(n, Math.min(1, (LIE + FADE - age) / FADE));
      n += 1;
    }
    this.flying = n > 0;
    this.shards.count = n;
    this.shards.visible = n > 0;
    this.shards.instanceMatrix.needsUpdate = this.fade.needsUpdate = true;
  }

  clear(): void {
    for (let i = 0; i < MOST_SHARDS; i += 1) this.fly[i * N + 10] = -1;
    this.flying = false;
    for (const mesh of [this.panes, this.shards]) {
      mesh.count = 0;
      mesh.visible = false;
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const mesh of [this.panes, this.shards]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
  }
}

function attribute(
  g: THREE.BufferGeometry,
  name: string,
  count: number,
  width: number,
): THREE.InstancedBufferAttribute {
  const a = new THREE.InstancedBufferAttribute(
    new Float32Array(count * width),
    width,
  );
  a.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute(name, a);
  return a;
}
