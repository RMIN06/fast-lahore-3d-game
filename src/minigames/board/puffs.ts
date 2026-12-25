import {
  BufferGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Points,
  ShaderMaterial,
  Vector4,
} from 'three';
import type { Color, ColorRepresentation, WebGLRenderer } from 'three';
import { Color as Paint } from 'three';

// Soft little clouds: steam over tea, powder that flies up, dust behind a
// wheel, smoke. All clouds of one kind are one draw call and nothing is made
// anew while they fly.

export interface Puff {
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  /** Seconds. */
  life: number;
  /** Width at the beginning and at the end (m). */
  from: number;
  to: number;
  /** How thick at the most, 0..1. */
  thick: number;
}

const view = new Vector4();

export class Puffs {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  private readonly at: Float32BufferAttribute;
  /** Width, how thick, a number of its own. */
  private readonly look: Float32BufferAttribute;
  private readonly fly: Float32Array;
  private next = 0;

  constructor(
    readonly most: number,
    color: ColorRepresentation | Color = '#ffffff',
    /** Air slows them down: this share is gone after a second. */
    private readonly drag = 0.7,
  ) {
    const g = new BufferGeometry();
    this.at = new Float32BufferAttribute(new Float32Array(most * 3), 3);
    this.look = new Float32BufferAttribute(new Float32Array(most * 3), 3);
    this.at.setUsage(DynamicDrawUsage);
    this.look.setUsage(DynamicDrawUsage);
    // Age, life, from, to, thick, vx, vy, vz.
    this.fly = new Float32Array(most * 8);
    g.setAttribute('position', this.at);
    g.setAttribute('look', this.look);
    const m = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uHigh: { value: 720 }, uInk: { value: new Paint(color) } },
      vertexShader: `
        attribute vec3 look; uniform float uHigh; varying vec2 vLook;
        void main() {
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * p;
          gl_PointSize = look.x * projectionMatrix[1][1] * uHigh * 0.5 / max(0.05, -p.z);
          vLook = look.yz;
        }`,
      fragmentShader: `
        uniform vec3 uInk; varying vec2 vLook;
        float n1(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
        float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(n1(i), n1(i + vec2(1, 0)), f.x), mix(n1(i + vec2(0, 1)), n1(i + 1.0), f.x), f.y); }
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          float r = length(q) * 2.0;
          float cloud = 0.45 + 0.75 * n2(q * 5.0 + vLook.y * 37.0) * n2(q * 9.0 - vLook.y * 11.0) * 2.0;
          float a = vLook.x * smoothstep(1.0, 0.0, r) * cloud;
          if (a < 0.003) discard;
          gl_FragColor = vec4(uInk, a);
          #include <colorspace_fragment>
        }`,
    });
    this.points = new Points(g, m);
    this.points.name = 'puffs';
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    this.points.visible = false;
    this.points.onBeforeRender = (renderer: WebGLRenderer) => {
      renderer.getCurrentViewport(view);
      m.uniforms.uHigh!.value = view.w;
    };
  }

  /** How many are in the air. */
  get alive(): number {
    let n = 0;
    for (let i = 0; i < this.most; i += 1)
      if (this.fly[i * 8]! < this.fly[i * 8 + 1]!) n += 1;
    return n;
  }

  /** The oldest makes room when all are in the air. */
  emit(p: Readonly<Puff>) {
    const i = this.next;
    this.next = (i + 1) % this.most;
    this.at.setXYZ(i, p.x, p.y, p.z);
    this.look.setXYZ(i, p.from, 0, (i * 0.618) % 1);
    const { fly } = this,
      k = i * 8;
    fly[k] = 0;
    fly[k + 1] = p.life;
    fly[k + 2] = p.from;
    fly[k + 3] = p.to;
    fly[k + 4] = p.thick;
    fly[k + 5] = p.vx ?? 0;
    fly[k + 6] = p.vy ?? 0;
    fly[k + 7] = p.vz ?? 0;
    this.points.visible = true;
  }

  update(dt: number) {
    if (!this.points.visible) return;
    const { fly, at, look } = this,
      slow = (1 - this.drag) ** dt;
    let any = false;
    for (let i = 0; i < this.most; i += 1) {
      const k = i * 8,
        life = fly[k + 1]!;
      if (fly[k]! >= life) continue;
      fly[k] = fly[k]! + dt;
      const t = Math.min(1, fly[k]! / life);
      any ||= t < 1;
      at.setXYZ(
        i,
        at.getX(i) + fly[k + 5]! * dt,
        at.getY(i) + fly[k + 6]! * dt,
        at.getZ(i) + fly[k + 7]! * dt,
      );
      for (let c = 5; c < 8; c += 1) fly[k + c] = fly[k + c]! * slow;
      const grown = 1 - (1 - t) * (1 - t);
      look.setX(i, fly[k + 2]! + (fly[k + 3]! - fly[k + 2]!) * grown);
      look.setY(
        i,
        fly[k + 4]! * Math.min(1, t * 6) * (1 - t) * (1 - t) * (1 + 2 * t),
      );
    }
    at.needsUpdate = look.needsUpdate = true;
    this.points.visible = any;
  }

  dispose() {
    this.points.removeFromParent();
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}

/** Something hot: a little cloud leaves each place now and then. */
export class Steam {
  readonly puffs: Puffs;
  private readonly wait: number[];
  private t = 0;
  /** 0 cold … 1 boiling. */
  strength = 1;
  private readonly puff: Puff & { vx: number; vy: number; vz: number };

  constructor(
    /** Where it rises, and how wide the cup is (m). */
    private readonly cups: readonly (readonly [
      x: number,
      y: number,
      z: number,
      r: number,
    ])[],
    private readonly thick = 0.42,
    private readonly every = 0.3,
  ) {
    this.puffs = new Puffs(cups.length * 9, '#f4f6f7', 0.35);
    this.wait = cups.map((_, i) => 0.1 + 0.17 * i);
    this.puff = {
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 2.2,
      from: 0,
      to: 0,
      thick: 0,
    };
  }

  update(dt: number) {
    this.t += dt;
    const { puff, t } = this;
    for (let i = 0; i < this.cups.length; i += 1) {
      this.wait[i]! -= dt;
      if (this.wait[i]! > 0 || this.strength < 0.02) continue;
      const [x, y, z, r] = this.cups[i]!,
        n = Math.sin(t * 57.3 + i * 9.1),
        m = Math.sin(t * 31.7 + i * 4.3);
      this.wait[i] = this.every * (0.8 + 0.4 * Math.abs(n));
      puff.x = x + n * r * 0.45;
      puff.y = y + r * 0.3;
      puff.z = z + m * r * 0.45;
      puff.vx = 0.012 * m + 0.008;
      puff.vz = 0.012 * n;
      puff.vy = (0.055 + r * 0.6) * (0.85 + 0.3 * Math.abs(m));
      puff.from = r * 1.1;
      puff.to = r * 3.6;
      puff.thick = this.thick * this.strength;
      this.puffs.emit(puff);
    }
    this.puffs.update(dt);
  }

  dispose() {
    this.puffs.dispose();
  }
}
