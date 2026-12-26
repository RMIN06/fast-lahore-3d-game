import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { Camera, Object3D } from 'three';
import { air } from '../../realism/atmosphere';

// Small effects around the ball: soft contact shadows, dust and turf crumbs,
// and a faint streak behind fast balls. Fixed pools, nothing made per frame.

const SHADOW_VERT = `varying vec2 vU; void main(){ vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SHADOW_FRAG = `varying vec2 vU; uniform float uStrength; void main(){ float r = length(vU); float a = (1.0 - smoothstep(0.0, 1.0, r)); gl_FragColor = vec4(0.0, 0.0, 0.0, a * a * uStrength); }`;

/** Dark soft spots right under balls and feet; the sun shadow is too coarse for them. */
export class Spots {
  private readonly geometry = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  private readonly list: Mesh<PlaneGeometry, ShaderMaterial>[] = [];

  constructor(parent: Object3D, count: number) {
    for (let i = 0; i < count; i += 1) {
      const m = new Mesh(
        this.geometry,
        new ShaderMaterial({
          vertexShader: SHADOW_VERT,
          fragmentShader: SHADOW_FRAG,
          uniforms: { uStrength: { value: 0 } },
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      );
      m.renderOrder = 1;
      m.visible = false;
      parent.add(m);
      this.list.push(m);
    }
  }

  /** Spot i under something of radius r, `height` metres above the floor. */
  put(
    i: number,
    x: number,
    floor: number,
    z: number,
    r: number,
    height: number,
    dark = 0.62,
  ) {
    const m = this.list[i]!;
    const h = Math.max(0, height);
    const k = dark / (1 + (h / (r * 5)) ** 2);
    m.visible = k > 0.02;
    m.position.set(x, floor + 0.004, z);
    m.scale.setScalar(r * 1.35 + h * 0.16);
    m.material.uniforms.uStrength!.value = k * (0.55 + 0.45 * air.uDay.value);
  }
  hide(i: number) {
    this.list[i]!.visible = false;
  }
  dispose() {
    this.geometry.dispose();
    for (const m of this.list) m.material.dispose();
  }
}

const PUFFS = 72;

/** Soft puffs that rise, spread and fade: clay dust, turf crumbs, chalk. */
export class Dust {
  private readonly pos = new Float32Array(PUFFS * 3);
  private readonly vel = new Float32Array(PUFFS * 3);
  /** size, opacity, softness (0 crumb … 1 dust) */
  private readonly look = new Float32Array(PUFFS * 3);
  private readonly tint = new Float32Array(PUFFS * 3);
  private readonly age = new Float32Array(PUFFS).fill(9);
  private readonly life = new Float32Array(PUFFS).fill(1);
  private readonly grow = new Float32Array(PUFFS);
  private readonly dark = new Float32Array(PUFFS);
  private next = 0;
  private live = 0;
  private readonly points: Points<BufferGeometry, ShaderMaterial>;
  private readonly color = new Color();

  constructor(parent: Object3D) {
    const g = new BufferGeometry();
    for (const [name, array] of [
      ['position', this.pos],
      ['look', this.look],
      ['tint', this.tint],
    ] as const)
      g.setAttribute(
        name,
        new BufferAttribute(array, 3).setUsage(DynamicDrawUsage),
      );
    this.points = new Points(
      g,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uHeight: { value: 720 },
          uDay: air.uDay,
          uSunColor: air.uSunColor,
        },
        vertexShader: `
          attribute vec3 look, tint; varying vec3 vTint; varying vec2 vLook; uniform float uHeight;
          void main(){ vTint = tint; vLook = look.yz; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p;
          gl_PointSize = clamp(look.x * projectionMatrix[1][1] * uHeight * 0.5 / max(-p.z, 0.1), 0.0, 240.0); }`,
        fragmentShader: `
          varying vec3 vTint; varying vec2 vLook; uniform float uDay; uniform vec3 uSunColor;
          void main(){ float r = length(gl_PointCoord - 0.5) * 2.0;
          float a = vLook.x * mix(1.0 - smoothstep(0.7, 1.0, r), pow(max(1.0 - r, 0.0), 1.6), vLook.y); if (a < 0.004) discard;
          gl_FragColor = vec4(vTint * mix(vec3(0.05), uSunColor, uDay), a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          }`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.renderOrder = 3;
    parent.add(this.points);
  }

  private one(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    grow: number,
    life: number,
    alpha: number,
    soft: number,
  ) {
    const i = this.next;
    this.next = (i + 1) % PUFFS;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.look[i * 3] = size;
    this.look[i * 3 + 2] = soft;
    this.dark[i] = alpha;
    this.grow[i] = grow;
    this.age[i] = 0;
    this.life[i] = life;
    this.tint[i * 3] = this.color.r;
    this.tint[i * 3 + 1] = this.color.g;
    this.tint[i * 3 + 2] = this.color.b;
    this.live = Math.max(this.live, life);
  }

  /** A puff of dust where something hit loose ground; `dir` carries it along. */
  puff(
    x: number,
    y: number,
    z: number,
    strength: number,
    color: number,
    dx = 0,
    dz = 0,
    random: () => number = Math.random,
  ) {
    this.color.set(color);
    const n = 3 + Math.round(strength * 6);
    for (let i = 0; i < n; i += 1) {
      const a = random() * Math.PI * 2,
        s = (0.25 + random() * 0.8) * strength;
      this.one(
        x,
        y + 0.02,
        z,
        Math.cos(a) * s + dx * 0.25,
        0.25 + random() * 0.7 * strength,
        Math.sin(a) * s + dz * 0.25,
        0.05 + 0.08 * strength * random(),
        0.35 + 0.5 * strength,
        0.5 + random() * 0.6,
        0.2 + 0.18 * strength,
        1,
      );
    }
  }
  /** Little solid bits: turf crumbs, sand, feather dust. */
  crumbs(
    x: number,
    y: number,
    z: number,
    strength: number,
    color: number,
    random: () => number = Math.random,
  ) {
    this.color.set(color);
    const n = 4 + Math.round(strength * 7);
    for (let i = 0; i < n; i += 1) {
      const a = random() * Math.PI * 2,
        s = (0.5 + random() * 1.4) * strength;
      this.one(
        x,
        y + 0.02,
        z,
        Math.cos(a) * s,
        0.9 + random() * 1.8 * strength,
        Math.sin(a) * s,
        0.009 + random() * 0.01,
        0,
        0.35 + random() * 0.35,
        0.9,
        0,
      );
    }
  }

  update(dt: number, camera: Camera, height: number) {
    void camera;
    if (this.live <= 0) return;
    this.live -= dt;
    this.points.visible = this.live > 0;
    this.points.material.uniforms.uHeight!.value = height;
    for (let i = 0; i < PUFFS; i += 1) {
      const age = (this.age[i] = this.age[i]! + dt),
        life = this.life[i]!;
      if (age >= life) {
        this.look[i * 3 + 1] = 0;
        this.look[i * 3] = 0;
        continue;
      }
      const soft = this.look[i * 3 + 2]!;
      const slow = Math.max(0, 1 - dt * (soft > 0.5 ? 3.2 : 0.6));
      const k = i * 3;
      this.vel[k] = this.vel[k]! * slow;
      this.vel[k + 2] = this.vel[k + 2]! * slow;
      this.vel[k + 1] =
        soft > 0.5 ? this.vel[k + 1]! * slow : this.vel[k + 1]! - 9.8 * dt;
      this.pos[k] = this.pos[k]! + this.vel[k]! * dt;
      this.pos[k + 1] = this.pos[k + 1]! + this.vel[k + 1]! * dt;
      this.pos[k + 2] = this.pos[k + 2]! + this.vel[k + 2]! * dt;
      this.look[k] = this.look[k]! + this.grow[i]! * dt;
      const u = age / life;
      this.look[k + 1] =
        this.dark[i]! *
        Math.min(1, age * 14) *
        (1 - u) *
        (soft > 0.5 ? 1 - u * 0.5 : 1);
    }
    const g = this.points.geometry;
    g.getAttribute('position').needsUpdate = true;
    g.getAttribute('look').needsUpdate = true;
    g.getAttribute('tint').needsUpdate = true;
  }

  dispose() {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}

const N = 14;
const side = new Vector3(),
  to = new Vector3();

/** Faint streak that helps the eye follow a fast ball. */
export class Streak {
  private readonly path = new Float32Array(N * 3);
  private readonly pos = new Float32Array(N * 2 * 3);
  private readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private filled = 0;
  private wait = 0;
  /** 0 hides it. */
  strength = 0;

  tint(color: number) {
    (this.mesh.material.uniforms.uColor!.value as Color).setHex(color);
  }

  constructor(
    parent: Object3D,
    private readonly radius: number,
    color = 0xffffff,
  ) {
    const g = new BufferGeometry();
    g.setAttribute(
      'position',
      new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage),
    );
    const fade = new Float32Array(N * 2);
    const index: number[] = [];
    for (let i = 0; i < N; i += 1) {
      fade[i * 2] = fade[i * 2 + 1] = 1 - i / (N - 1);
      if (i)
        index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
    }
    g.setAttribute('fade', new BufferAttribute(fade, 1));
    g.setIndex(index);
    this.mesh = new Mesh(
      g,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        uniforms: {
          uColor: { value: new Color(color) },
          uStrength: { value: 0 },
        },
        vertexShader: `attribute float fade; varying float vF; void main(){ vF = fade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `varying float vF; uniform vec3 uColor; uniform float uStrength; void main(){ gl_FragColor = vec4(uColor, vF * vF * uStrength); }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 3;
    parent.add(this.mesh);
  }

  clear() {
    this.filled = 0;
    this.mesh.visible = false;
  }

  update(
    dt: number,
    x: number,
    y: number,
    z: number,
    speed: number,
    camera: Camera,
  ) {
    const want = Math.max(0, Math.min(1, (speed - 7) / 18)) * this.strength;
    const u = this.mesh.material.uniforms.uStrength!;
    u.value += (want - (u.value as number)) * Math.min(1, dt * 10);
    const { path } = this;
    this.wait -= dt;
    if (this.filled === 0 || this.wait <= 0) {
      this.wait = 1 / 90;
      path.copyWithin(3, 0, (N - 1) * 3);
      this.filled = Math.min(N, this.filled + 1);
    }
    path[0] = x;
    path[1] = y;
    path[2] = z;
    for (let i = this.filled; i < N; i += 1)
      path.copyWithin(i * 3, (this.filled - 1) * 3, this.filled * 3);
    this.mesh.visible = (u.value as number) > 0.01;
    if (!this.mesh.visible) return;
    for (let i = 0; i < N; i += 1) {
      const a = Math.max(0, i - 1) * 3,
        b = Math.min(N - 1, i + 1) * 3,
        k = i * 3;
      side.set(
        path[a]! - path[b]!,
        path[a + 1]! - path[b + 1]!,
        path[a + 2]! - path[b + 2]!,
      );
      to.set(
        path[k]! - camera.position.x,
        path[k + 1]! - camera.position.y,
        path[k + 2]! - camera.position.z,
      );
      side.cross(to);
      const l = side.length();
      side.multiplyScalar(
        l > 1e-6 ? (this.radius * (1 - (i / N) * 0.75)) / l : 0,
      );
      const o = i * 6;
      this.pos[o] = path[k]! + side.x;
      this.pos[o + 1] = path[k + 1]! + side.y;
      this.pos[o + 2] = path[k + 2]! + side.z;
      this.pos[o + 3] = path[k]! - side.x;
      this.pos[o + 4] = path[k + 1]! - side.y;
      this.pos[o + 5] = path[k + 2]! - side.z;
    }
    this.mesh.geometry.getAttribute('position').needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
