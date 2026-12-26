import {
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  DynamicDrawUsage,
  Euler,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Points,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { Object3D } from 'three';
import { air } from '../../realism/atmosphere';

// Powder clouds, flying drops and stains on the grass. One draw call each,
// nothing is made while they fly.

const color = new Color();
const m = new Matrix4(),
  q = new Quaternion(),
  at = new Vector3(),
  size = new Vector3(),
  turn = new Euler();

const PUFFS = 460;

/** Soft coloured clouds: they burst, slow down, spread, sink and thin out. */
export class Clouds {
  private readonly pos = new Float32Array(PUFFS * 3);
  private readonly vel = new Float32Array(PUFFS * 3);
  private readonly tint = new Float32Array(PUFFS * 3);
  /** size, opacity, seed */
  private readonly look = new Float32Array(PUFFS * 3);
  private readonly age = new Float32Array(PUFFS).fill(99);
  private readonly life = new Float32Array(PUFFS).fill(1);
  private readonly wide = new Float32Array(PUFFS);
  private readonly thick = new Float32Array(PUFFS);
  private next = 0;
  private live = 0;
  readonly points: Points<BufferGeometry, ShaderMaterial>;

  constructor(
    parent: Object3D,
    private readonly random: () => number,
  ) {
    const g = new BufferGeometry();
    for (const [name, array] of [
      ['position', this.pos],
      ['tint', this.tint],
      ['look', this.look],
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
          uNoise: air.uNoise,
        },
        vertexShader: `
          attribute vec3 tint, look; varying vec3 vTint; varying vec2 vLook; uniform float uHeight;
          void main(){ vTint = tint; vLook = look.yz; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p;
          gl_PointSize = clamp(look.x * projectionMatrix[1][1] * uHeight * 0.5 / max(-p.z, 0.2), 0.0, 420.0); }`,
        fragmentShader: `
          varying vec3 vTint; varying vec2 vLook; uniform float uDay; uniform vec3 uSunColor; uniform sampler2D uNoise;
          void main(){
            vec2 p = gl_PointCoord * 2.0 - 1.0; float r = length(p);
            float n = texture2D(uNoise, gl_PointCoord * 0.022 + vLook.y).r * 0.6 + texture2D(uNoise, gl_PointCoord * 0.055 + vLook.y * 1.7).r * 0.4;
            float a = vLook.x * smoothstep(1.0, 0.15, r + (n - 0.5) * 0.85); if (a < 0.006) discard;
            float light = 0.72 + 0.4 * n - p.y * 0.16;
            gl_FragColor = vec4(vTint * light * mix(vec3(0.06), uSunColor * 1.05, uDay), a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    this.points.name = 'powder-clouds';
    parent.add(this.points);
  }

  puff(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    wide: number,
    seconds: number,
    thick: number,
    dye: string | Color,
  ): void {
    const i = this.next;
    this.next = (i + 1) % PUFFS;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    if (typeof dye === 'string') color.set(dye);
    else color.copy(dye);
    const v = 0.85 + this.random() * 0.3;
    this.tint.set([color.r * v, color.g * v, color.b * v], i * 3);
    this.look[i * 3] = wide * 0.35;
    this.look[i * 3 + 1] = 0;
    this.look[i * 3 + 2] = this.random();
    this.wide[i] = wide;
    this.thick[i] = thick;
    this.age[i] = 0;
    this.life[i] = seconds * (0.7 + this.random() * 0.6);
    this.live = Math.max(this.live, seconds * 1.4);
  }
  /** A bag of powder bursts; `push` is the way it was flying. */
  burst(
    p: Vector3,
    dye: string,
    push: Vector3 | undefined,
    count = 22,
    big = 1,
  ): void {
    const { random } = this;
    for (let i = 0; i < count; i += 1) {
      const a = random() * 6.283,
        up = random() * 1.5 - 0.35,
        v = (0.7 + random() * 2.6) * big;
      this.puff(
        p.x,
        p.y,
        p.z,
        Math.cos(a) * v + (push ? push.x * 0.12 : 0),
        up * v * 0.8 + 0.35,
        Math.sin(a) * v + (push ? push.z * 0.12 : 0),
        (0.35 + random() * 0.65) * big,
        1.5 + random() * 1.5,
        0.34 + random() * 0.3,
        dye,
      );
    }
  }

  update(dt: number, screen = 720): void {
    this.points.visible = this.live > 0;
    if (this.live <= 0) return;
    this.live -= dt;
    this.points.material.uniforms.uHeight!.value = screen;
    const slow = Math.exp(-dt * 3.1);
    for (let i = 0; i < PUFFS; i += 1) {
      const t = (this.age[i]! += dt) / this.life[i]!;
      if (t >= 1) {
        this.look[i * 3 + 1] = 0;
        continue;
      }
      for (let k = 0; k < 3; k += 1) {
        this.vel[i * 3 + k]! *= slow;
        this.pos[i * 3 + k]! += this.vel[i * 3 + k]! * dt;
      }
      this.vel[i * 3 + 1]! -= dt * 0.16;
      this.look[i * 3] = this.wide[i]! * (0.35 + 1.5 * Math.sqrt(t));
      this.look[i * 3 + 1] =
        this.thick[i]! * Math.min(1, t * 14) * (1 - t) * (1 - t);
    }
    for (const name of ['position', 'tint', 'look'])
      this.points.geometry.getAttribute(name).needsUpdate = true;
  }
  dispose(): void {
    this.points.removeFromParent();
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}

const DROPS = 300;

/** Small wet or hard bits that fly in arcs: egg, water, crumbs, confetti. */
export class Drops {
  private readonly pos = new Float32Array(DROPS * 3);
  private readonly vel = new Float32Array(DROPS * 3);
  private readonly wide = new Float32Array(DROPS);
  private readonly spin = new Float32Array(DROPS);
  private readonly left = new Float32Array(DROPS);
  private readonly flat = new Uint8Array(DROPS);
  private readonly floor = new Float32Array(DROPS);
  private next = 0;
  private live = 0;
  private readonly mesh: InstancedMesh<
    IcosahedronGeometry,
    MeshStandardMaterial
  >;

  constructor(
    parent: Object3D,
    private readonly random: () => number,
    shine = 0.2,
  ) {
    this.mesh = new InstancedMesh(
      new IcosahedronGeometry(1, 1),
      new MeshStandardMaterial({ roughness: shine }),
      DROPS,
    );
    this.mesh.instanceColor = new InstancedBufferAttribute(
      new Float32Array(DROPS * 3).fill(1),
      3,
    );
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.name = 'drops';
    m.makeScale(0, 0, 0);
    for (let i = 0; i < DROPS; i += 1) this.mesh.setMatrixAt(i, m);
    parent.add(this.mesh);
  }
  /** `leaf`: a flat bit that flutters. */
  one(
    p: Vector3,
    vx: number,
    vy: number,
    vz: number,
    wide: number,
    dye: string,
    seconds: number,
    floor: number,
    leaf = false,
  ): void {
    const i = this.next;
    this.next = (i + 1) % DROPS;
    this.pos.set([p.x, p.y, p.z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.wide[i] = wide;
    this.spin[i] = this.random() * 6;
    this.left[i] = seconds;
    this.flat[i] = leaf ? 1 : 0;
    this.floor[i] = floor;
    this.mesh.setColorAt(i, color.set(dye));
    this.mesh.instanceColor!.needsUpdate = true;
    this.live = Math.max(this.live, seconds);
  }
  splash(
    p: Vector3,
    dyes: readonly string[],
    count: number,
    speed: number,
    wide: number,
    floor: number,
    push?: Vector3,
  ): void {
    const { random } = this;
    for (let i = 0; i < count; i += 1) {
      const a = random() * 6.283,
        v = speed * (0.3 + random() * 0.7);
      this.one(
        p,
        Math.cos(a) * v * 0.8 + (push ? push.x * 0.1 : 0),
        v * (0.25 + random() * 0.9),
        Math.sin(a) * v * 0.8 + (push ? push.z * 0.1 : 0),
        wide * (0.4 + random() * 0.9),
        dyes[Math.floor(random() * dyes.length)]!,
        1.3,
        floor,
      );
    }
  }
  update(dt: number): void {
    this.mesh.visible = this.live > 0;
    if (this.live <= 0) return;
    this.live -= dt;
    for (let i = 0; i < DROPS; i += 1) {
      if (this.left[i]! <= 0) continue;
      this.left[i]! -= dt;
      const leaf = this.flat[i] === 1;
      this.vel[i * 3 + 1]! -= (leaf ? 2.2 : 9.8) * dt;
      if (leaf) {
        const drag = Math.exp(-dt * 1.8);
        for (let k = 0; k < 3; k += 1) this.vel[i * 3 + k]! *= drag;
      }
      for (let k = 0; k < 3; k += 1)
        this.pos[i * 3 + k]! += this.vel[i * 3 + k]! * dt;
      const low = this.pos[i * 3 + 1]! < this.floor[i]! + 0.01;
      if (low) {
        this.pos[i * 3 + 1] = this.floor[i]! + 0.012;
        this.vel[i * 3] = this.vel[i * 3 + 1] = this.vel[i * 3 + 2] = 0;
      }
      this.spin[i]! += dt * (low ? 0 : 9);
      const w = this.wide[i]! * Math.min(1, this.left[i]! * 4);
      at.fromArray(this.pos, i * 3);
      q.setFromEuler(
        turn.set(low ? 0 : this.spin[i]!, i, low ? 0 : this.spin[i]! * 0.7),
      );
      size.set(w, leaf || low ? w * 0.12 : w, w);
      this.mesh.setMatrixAt(i, m.compose(at, q, size));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}

const BLOTS = 90;

/** Colour and egg on the ground; the oldest makes room. */
export class Blots {
  private readonly mesh: InstancedMesh<CircleGeometry, ShaderMaterial>;
  private next = 0;
  private count = 0;
  constructor(parent: Object3D) {
    this.mesh = new InstancedMesh(
      new CircleGeometry(1, 20).rotateX(-Math.PI / 2),
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
        uniforms: {
          uNoise: air.uNoise,
          uDay: air.uDay,
          uSunColor: air.uSunColor,
        },
        vertexShader: `
          varying vec2 vP; varying vec3 vC; varying float vS;
          void main(){ vP = position.xz; vC = instanceColor; vS = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.61;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          varying vec2 vP; varying vec3 vC; varying float vS; uniform sampler2D uNoise; uniform float uDay; uniform vec3 uSunColor;
          void main(){ float n = texture2D(uNoise, vP * 0.014 + vS).r * 0.55 + texture2D(uNoise, vP * 0.05 + vS * 1.3).r * 0.45;
          float a = smoothstep(1.0, 0.1, length(vP) + (n - 0.45) * 0.95) * (0.5 + 0.5 * n); if (a < 0.02) discard;
          gl_FragColor = vec4(vC * (0.55 + 0.4 * n) * mix(vec3(0.05), uSunColor, uDay), a * 0.78);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          }`,
      }),
      BLOTS,
    );
    this.mesh.instanceColor = new InstancedBufferAttribute(
      new Float32Array(BLOTS * 3).fill(1),
      3,
    );
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.name = 'blots';
    parent.add(this.mesh);
  }
  put(x: number, y: number, z: number, wide: number, dye: string): void {
    const i = this.next;
    this.next = (i + 1) % BLOTS;
    this.count = Math.min(BLOTS, this.count + 1);
    this.mesh.count = this.count;
    q.setFromEuler(turn.set(0, x * 7 + z * 3, 0));
    this.mesh.setMatrixAt(
      i,
      m.compose(
        at.set(x, y + 0.02 + (i % 9) * 0.0012, z),
        q,
        size.set(wide, 1, wide),
      ),
    );
    this.mesh.setColorAt(i, color.set(dye));
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
  clear(): void {
    this.next = this.count = 0;
    this.mesh.count = 0;
  }
  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
