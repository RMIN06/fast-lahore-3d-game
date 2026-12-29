import * as THREE from 'three';
import { Puffs } from '../minigames/board/puffs';
import type { Puff } from '../minigames/board/puffs';
import { softEdge } from '../minigames/board/soft';
import { air } from '../realism/atmosphere';
import type { Motion } from './motion';
import type { VehicleSpec } from './specs';

// Smoke, dust, tyre marks, splashes, the glow of the lamps and the soft shade
// under a vehicle. A handful of draw calls for all vehicles together; nothing is
// made anew while one drives.

/** src/fx/water.ts comes with the rain: used when it is there. */
interface Water {
  waterAt(x: number, z: number, y?: number): { depth: number };
  splash(
    kind: 'wheel',
    at: readonly [number, number, number],
    more?: {
      strength?: number;
      dir?: readonly [number, number];
      silent?: boolean;
    },
  ): void;
}
const files = import.meta.glob<Partial<Water>>('../fx/water.ts');
let water: Water | undefined;
for (const load of Object.values(files))
  void load().then(
    (m) => {
      if (m.waterAt && m.splash) water = m as Water;
    },
    () => undefined,
  );

/** Pieces of all tyre marks together; the oldest make room. */
const MARKS = 700;
/** They are gone after so many seconds. */
const MARK_LIFE = 45;
const GLOWS = 24;
const SHADES = 12;
const ONE = [1],
  BOTH = [1, -1];

/** Light round a lamp: a round spot with a small bright middle. */
function halo(): THREE.DataTexture {
  const n = 64,
    data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i += 1) {
    const r = Math.hypot(
      ((i % n) + 0.5) / (n / 2) - 1,
      (Math.floor(i / n) + 0.5) / (n / 2) - 1,
    );
    const k = Math.max(0, 1 - r),
      v = 255 * Math.min(1, 0.55 * k * k + 0.9 * k ** 6);
    data.set([v, v, v, 255], i * 4);
  }
  const t = new THREE.DataTexture(data, n, n);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Pieces of car windows; they lie for a while and are gone. */
const SHARDS = 40,
  SHARD_LIFE = 9;

/** Clouds that thin out before the eyes: whoever stands in the smoke still sees. */
function thinNear(p: Puffs, near = 0.6, far = 3): Puffs {
  const m = p.points.material;
  m.vertexShader = m.vertexShader.replace(
    'vLook = look.yz;',
    `vLook = vec2(look.y * smoothstep(${near.toFixed(1)}, ${far.toFixed(1)}, -p.z), look.z);`,
  );
  return p;
}

/** Flames lick round the metal: drawn half a metre nearer, no bonnet hides them. */
function inFront(p: Puffs): Puffs {
  const m = p.points.material;
  m.vertexShader = m.vertexShader.replace(
    'gl_Position = projectionMatrix * p;',
    'p.xyz *= max(0.5, 1.0 - 0.5 / length(p.xyz)); gl_Position = projectionMatrix * p;',
  );
  return p;
}

interface Tread {
  x: number;
  z: number;
  y: number;
  on: boolean;
}

export class DriveEffects {
  readonly root = new THREE.Group();
  private readonly dust = new Puffs(90, '#b9a386', 0.75);
  private readonly smoke = new Puffs(70, '#c9ccd0', 0.6);
  private readonly dustInk = new THREE.Color('#b9a386');
  private readonly smokeInk = new THREE.Color('#d3d6da');
  private readonly puff: Puff & { vx: number; vy: number; vz: number } = {
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 1,
    from: 0.1,
    to: 1,
    thick: 0.3,
  };
  // Of a burning vehicle: one at a time, and no draw call while nothing burns.
  private readonly soot = thinNear(new Puffs(60, '#17140f', 0.45));
  private readonly flames = inFront(
    // From the seat one has to see them on the bonnet.
    thinNear(new Puffs(80, '#ff7a1c', 0.5), 0.3, 1.3),
  );
  private readonly blazeGlow: THREE.Points<
    THREE.BufferGeometry,
    THREE.PointsMaterial
  >;
  private hot = 0;
  private flash = 0;
  private flameWait = 0;
  private sootWait = 0;
  private readonly pieces: THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >;
  /** x, y, z, vx, vy, vz, ground, turn of every piece. */
  private readonly fly = new Float32Array(SHARDS * 8);
  private pieceTime = SHARD_LIFE;
  private readonly marks: THREE.Mesh<
    THREE.BufferGeometry,
    THREE.ShaderMaterial
  >;
  private readonly markAt: THREE.BufferAttribute;
  private readonly markInk: THREE.BufferAttribute;
  private nextMark = 0;
  private readonly tread: Tread[] = Array.from({ length: 4 }, () => ({
    x: 0,
    y: 0,
    z: 0,
    on: false,
  }));
  private readonly glow: THREE.Points<
    THREE.BufferGeometry,
    THREE.PointsMaterial
  >;
  // Uniforms and objects, no buffers: one that is written in every picture makes
  // the graphics chip wait for the last picture (20 ms instead of 10).
  private readonly glowAt = Array.from(
    { length: GLOWS },
    () => new THREE.Vector3(),
  );
  private readonly glowInk = Array.from(
    { length: GLOWS },
    () => new THREE.Vector3(),
  );
  private glows = 0;
  private readonly shade: THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshBasicMaterial
  >[];
  private readonly soft = softEdge();
  private readonly halo = halo();
  private shades = 0;
  private time = 0;
  private wait = 0;
  private wheelWait = 0;
  /** Till the next splash of each wheel, and till one is heard again (s). */
  private readonly splashWait = [0, 0, 0, 0];
  private washWait = 0;
  private readonly fan: [number, number] = [0, 0];
  private readonly spot: [number, number, number] = [0, 0, 0];

  constructor() {
    this.root.name = 'driving-effects';
    const g = new THREE.BufferGeometry();
    this.markAt = new THREE.BufferAttribute(new Float32Array(MARKS * 12), 3);
    // How dark, and when it was made.
    this.markInk = new THREE.BufferAttribute(new Float32Array(MARKS * 8), 2);
    this.markAt.setUsage(THREE.DynamicDrawUsage);
    this.markInk.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.markAt);
    g.setAttribute('ink', this.markInk);
    const index = new Uint16Array(MARKS * 6);
    for (let i = 0; i < MARKS; i += 1)
      index.set(
        [0, 1, 2, 2, 1, 3].map((k) => k + i * 4),
        i * 6,
      );
    g.setIndex(new THREE.BufferAttribute(index, 1));
    this.marks = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
        side: THREE.DoubleSide,
        uniforms: { uNow: { value: 0 } },
        vertexShader: `attribute vec2 ink; uniform float uNow; varying float vInk;
          void main() {
            vInk = ink.x * clamp((${MARK_LIFE.toFixed(1)} - uNow + ink.y) / 12.0, 0.0, 1.0);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: `varying float vInk;
          void main() { if (vInk < 0.004) discard; gl_FragColor = vec4(0.025, 0.024, 0.022, vInk); }`,
      }),
    );
    this.marks.frustumCulled = false;
    this.marks.renderOrder = 1;
    this.marks.visible = false;

    const lamps = new THREE.BufferGeometry();
    // Only its number: where it is and how bright say the uniforms.
    lamps.setAttribute(
      'position',
      new THREE.BufferAttribute(
        new Float32Array(GLOWS * 3).map((_, i) => (i % 3 ? 0 : i / 3)),
        3,
      ),
    );
    lamps.setAttribute(
      'color',
      new THREE.BufferAttribute(new Float32Array(GLOWS * 3).fill(1), 3),
    );
    this.glow = new THREE.Points(
      lamps,
      new THREE.PointsMaterial({
        size: 0.95,
        map: this.halo,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      }),
    );
    this.glow.material.onBeforeCompile = (s) => {
      s.uniforms.uGlowAt = { value: this.glowAt };
      s.uniforms.uGlowInk = { value: this.glowInk };
      s.vertexShader = s.vertexShader
        .replace(
          'void main() {',
          `uniform vec3 uGlowAt[${GLOWS}], uGlowInk[${GLOWS}];\nvoid main() {`,
        )
        .replace(
          '#include <color_vertex>',
          '#include <color_vertex>\n  int glowNo = int(position.x + 0.5);\n  vColor.rgb = uGlowInk[glowNo];',
        )
        .replace(
          '#include <begin_vertex>',
          'vec3 transformed = uGlowAt[glowNo];',
        );
    };
    this.glow.material.customProgramCacheKey = () => 'driving-glow';
    this.glow.frustumCulled = false;
    this.glow.renderOrder = 7;

    this.flames.points.material.blending = THREE.AdditiveBlending;
    this.soot.points.renderOrder = 5;
    this.blazeGlow = new THREE.Points(
      new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(3), 3),
      ),
      new THREE.PointsMaterial({
        size: 6,
        color: 0,
        map: this.halo,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      }),
    );
    this.blazeGlow.frustumCulled = false;
    this.blazeGlow.renderOrder = 7;
    this.blazeGlow.visible = false;
    const piece = new THREE.BufferGeometry();
    piece.setAttribute(
      'position',
      new THREE.BufferAttribute(
        new Float32Array([-0.03, 0, -0.02, 0.035, 0, -0.012, 0, 0, 0.036]),
        3,
      ),
    );
    piece.setAttribute(
      'normal',
      new THREE.BufferAttribute(
        new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]),
        3,
      ),
    );
    this.pieces = new THREE.InstancedMesh(
      piece,
      new THREE.MeshStandardMaterial({
        name: 'car-shards',
        color: 0xb9c9c8,
        roughness: 0.08,
        metalness: 0.4,
        side: THREE.DoubleSide,
        envMapIntensity: 1.4,
      }),
      SHARDS,
    );
    this.pieces.frustumCulled = false;
    this.pieces.visible = false;

    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      dark = new THREE.MeshBasicMaterial({
        color: 0x000000,
        alphaMap: this.soft,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        fog: false,
      });
    this.shade = Array.from({ length: SHADES }, () => {
      const shade = new THREE.Mesh(flat, dark);
      shade.matrixAutoUpdate = false;
      shade.visible = false;
      return shade;
    });
    this.root.add(
      this.marks,
      this.dust.points,
      this.smoke.points,
      this.soot.points,
      this.flames.points,
      this.blazeGlow,
      this.pieces,
      this.glow,
      ...this.shade,
    );
  }

  /** Before the vehicles tell what they have. */
  begin(dt: number): void {
    this.time += dt;
    this.glows = 0;
    this.shades = 0;
  }
  end(dt: number): void {
    const light = 0.12 + 0.88 * air.uDay.value;
    (this.dust.points.material.uniforms.uInk!.value as THREE.Color)
      .copy(this.dustInk)
      .multiplyScalar(light);
    (this.smoke.points.material.uniforms.uInk!.value as THREE.Color)
      .copy(this.smokeInk)
      .multiplyScalar(light);
    this.dust.update(dt);
    this.smoke.update(dt);
    this.soot.update(dt);
    this.flames.update(dt);
    this.shine(dt);
    this.fall(dt);
    this.marks.material.uniforms.uNow!.value = this.time;
    this.glow.geometry.setDrawRange(0, this.glows);
    this.glow.visible = this.glows > 0;
    this.shade.forEach((s, i) => (s.visible = i < this.shades));
  }

  /** Light round a lamp; `size` is part of the strength. */
  lamp(x: number, y: number, z: number, r: number, g: number, b: number): void {
    if (this.glows >= GLOWS) return;
    this.glowAt[this.glows]!.set(x, y, z);
    this.glowInk[this.glows]!.set(r, g, b);
    this.glows += 1;
  }

  private readonly m = new THREE.Matrix4();
  under(m: Motion): void {
    if (this.shades >= SHADES) return;
    const { spec } = m;
    const long = spec.half[0] * 2.16,
      wide = spec.kind === 'bike' ? 0.62 : spec.half[1] * 2.3;
    const lift = 1 - Math.min(0.8, m.airborne ? 0.3 : 0);
    this.m.makeRotationY(m.yaw);
    this.m.scale(size.set(long * lift, 1, wide * lift));
    this.m.setPosition(
      m.x,
      Math.max(...m.under) * 0.5 + Math.min(...m.under) * 0.5 + 0.012,
      m.z,
    );
    const shade = this.shade[this.shades]!;
    shade.matrix.copy(this.m);
    shade.matrixWorldNeedsUpdate = true;
    this.shades += 1;
  }

  /** The handbrake is on. */
  held = false;
  /** Grass and dust fly up where a wheel comes down hard. */
  thump(m: Motion, power: number): void {
    if (m.surface === 'road' && power < 0.7) return;
    for (let i = 0; i < 4; i += 1) {
      const x = i < 2 ? m.spec.front : m.spec.rear,
        z = i % 2 ? m.spec.track : -m.spec.track;
      const { puff } = this;
      puff.x = m.worldX(x, z);
      puff.y = m.under[i]! + 0.06;
      puff.z = m.worldZ(x, z);
      puff.vx = m.vx * 0.3 + (Math.random() - 0.5);
      puff.vz = m.vz * 0.3 + (Math.random() - 0.5);
      puff.vy = 0.3;
      puff.life = 0.6;
      puff.from = 0.15;
      puff.to = 0.5 + 0.4 * power;
      puff.thick = Math.min(0.24, 0.12 * power);
      this.dust.emit(puff);
    }
  }

  /** What the driven vehicle leaves behind. */
  trail(m: Motion, dt: number, gas: number, wet: number): void {
    const { spec, puff } = this.of(m);
    const v = m.speed;
    const soft = m.surface === 'grass' || m.surface === 'dirt';
    // Exhaust: thin when idling, a cloud at full gas.
    this.wait -= dt;
    if (this.wait <= 0) {
      const push = gas * (1 - m.revs * 0.5);
      this.wait = 0.16 - 0.1 * push;
      const at =
        spec.kind === 'bike'
          ? [-0.92, 0.34, 0.14]
          : [-spec.half[0] - 0.02, 0.27, spec.half[1] * 0.55];
      const cos = Math.cos(m.yaw),
        sin = Math.sin(m.yaw);
      puff.x = m.worldX(at[0]!, at[2]!);
      puff.y = m.y + at[1]!;
      puff.z = m.worldZ(at[0]!, at[2]!);
      puff.vx = -cos * (0.7 + push) + m.vx * 0.35;
      puff.vz = sin * (0.7 + push) + m.vz * 0.35;
      puff.vy = 0.22;
      puff.life = 0.9 + 0.5 * push;
      puff.from = 0.07;
      puff.to = 0.5 + 0.5 * push;
      puff.thick = (spec.kind === 'bike' ? 0.16 : 0.11) + 0.24 * push;
      this.smoke.emit(puff);
    }
    this.wheelWait -= dt;
    const throws = this.wheelWait <= 0;
    const bike = spec.kind === 'bike';
    /** The handbrake holds the back wheels; a motorbike is driven by its own. */
    const pulled = this.held ? 1 : bike ? Math.max(m.spinning, m.locked) : 0;
    if (throws) this.wheelWait = 0.045;
    for (let i = 0; i < 4; i += 1) {
      const t = this.tread[i]!;
      const side = i % 2 ? 1 : -1;
      if (!spec.track && side > 0) {
        t.on = false;
        continue;
      }
      const ax = i < 2 ? spec.front : spec.rear,
        az = side * spec.track;
      const x = m.worldX(ax, az),
        z = m.worldZ(ax, az),
        y = m.under[i]! + 0.014;
      // Each axle draws what its own tyres do: blocked by the pedal or the handbrake, or sliding.
      const slides = i < 2 ? m.slideFront : m.slideBack;
      const rubs = i < 2 ? Math.max(m.locked, bike ? 0 : m.spinning) : pulled;
      const slip = m.airborne
        ? 0
        : Math.max(slides, rubs * Math.min(1, v / 4 + m.spinning));
      // Rubber on paving, a pressed track on grass.
      const ink = soft
        ? v > 1
          ? 0.1 + 0.25 * slip
          : 0
        : slip > 0.12
          ? Math.min(0.62, slip * 0.75) * (1 - 0.7 * wet)
          : 0;
      this.mark(
        t,
        x,
        y,
        z,
        spec.tyre * (spec.kind === 'bike' ? 0.9 : 0.72),
        ink,
      );
      this.splashWait[i]! -= dt;
      if (!throws || m.airborne) continue;
      const rear = i >= 2;
      if (v > 1.2) this.wade(m, i, x, y, z, side, v);
      const cloud =
        soft && wet < 0.4
          ? Math.min(1, v / 9) * (rear ? 1 : 0.4) + slip
          : slip > 0.3
            ? slip
            : // Fine spray behind the wheels on a wet road.
              wet > 0.35 && rear && v > 5
              ? Math.min(0.5, (v - 4) / 22) * wet
              : 0;
      if (cloud < 0.08) continue;
      puff.x = x + (Math.random() - 0.5) * 0.2;
      puff.y = y + 0.08;
      puff.z = z + (Math.random() - 0.5) * 0.2;
      puff.vx = m.vx * 0.22 + (Math.random() - 0.5) * 0.7;
      puff.vz = m.vz * 0.22 + (Math.random() - 0.5) * 0.7;
      puff.vy = 0.35 + 0.5 * Math.random();
      puff.life = 0.8 + 0.7 * Math.random();
      puff.from = 0.22;
      puff.to = 0.9 + 0.9 * cloud;
      puff.thick =
        Math.min(0.42, 0.34 * cloud) * (spec.kind === 'bike' ? 0.75 : 1);
      (soft ? this.dust : this.smoke).emit(puff);
    }
  }
  /** Through a puddle: a fan of water to the outer side of the wheel. */
  private wade(
    m: Motion,
    i: number,
    x: number,
    y: number,
    z: number,
    side: number,
    v: number,
  ): void {
    if (!water || this.splashWait[i]! > 0) return;
    if (water.waterAt(x, z, y).depth < 0.006) return;
    // The rear wheels roll through what the front ones have left.
    const strength = Math.min(1.4, 0.25 + v / 11) * (i < 2 ? 1 : 0.6);
    this.splashWait[i] = 0.12;
    const { fan, spot } = this;
    spot[0] = x;
    spot[1] = y;
    spot[2] = z;
    const cos = Math.cos(m.yaw),
      sin = Math.sin(m.yaw);
    const silent = this.washWait > this.time;
    if (!silent) this.washWait = this.time + 0.34;
    // A motorbike has no outer side: both.
    for (const s of m.spec.track ? ONE : BOTH) {
      fan[0] = sin * side * s + 0.35 * cos;
      fan[1] = cos * side * s - 0.35 * sin;
      water.splash('wheel', spot, {
        strength: m.spec.track ? strength : strength * 0.7,
        dir: fan,
        silent: silent || s < 0,
      });
    }
  }
  private readonly pair = {
    spec: undefined as unknown as VehicleSpec,
    puff: this.puff,
  };
  private of(m: Motion) {
    this.pair.spec = m.spec;
    return this.pair;
  }

  /** A cloud where something hard was hit. */
  crash(x: number, y: number, z: number, power: number): void {
    const { puff } = this;
    for (let i = 0; i < 5; i += 1) {
      puff.x = x;
      puff.y = y + 0.2 + 0.1 * i;
      puff.z = z;
      puff.vx = (Math.random() - 0.5) * 2.4;
      puff.vz = (Math.random() - 0.5) * 2.4;
      puff.vy = 0.3 + Math.random() * 0.7;
      puff.life = 0.7 + Math.random() * 0.5;
      puff.from = 0.12;
      puff.to = 0.7 + 0.5 * power;
      puff.thick = 0.12 + 0.2 * power;
      this.dust.emit(puff);
    }
  }

  /** Grey smoke out of the bonnet. `bad` 0..1. */
  fumes(x: number, y: number, z: number, bad: number): void {
    const { puff } = this;
    puff.x = x + (Math.random() - 0.5) * 0.3;
    puff.y = y;
    puff.z = z + (Math.random() - 0.5) * 0.3;
    puff.vx = (Math.random() - 0.5) * 0.3;
    puff.vz = (Math.random() - 0.5) * 0.3;
    puff.vy = 0.9 + 0.5 * bad;
    puff.life = 1.8 + 0.8 * bad;
    puff.from = 0.25;
    puff.to = 1.3 + 0.8 * bad;
    puff.thick = 0.32 + 0.2 * bad;
    this.smoke.emit(puff);
  }

  /** Flames and black smoke over a burning vehicle. `rise` 0..1: how far it has got. */
  blaze(
    at: { x: number; y: number; z: number; yaw: number },
    spec: VehicleSpec,
    rise: number,
    dt: number,
  ): void {
    const { puff } = this;
    const cos = Math.cos(at.yaw),
      sin = Math.sin(at.yaw);
    const bike = spec.kind === 'bike';
    /** Metres to the front and to the side of its middle, and over the ground. */
    const put = (long: number, wide: number, high: number) => {
      puff.x = at.x + cos * long + sin * wide;
      puff.z = at.z - sin * long + cos * wide;
      puff.y = at.y + high;
      puff.vx = (Math.random() - 0.5) * 0.5;
      puff.vz = (Math.random() - 0.5) * 0.5;
    };
    /** The engine burns: out of the gaps round the bonnet, the grille, late the roof. */
    const place = () => {
      const [half, side] = spec.half,
        r = Math.random(),
        edge = Math.random() < 0.5 ? -1 : 1;
      if (bike) return put((Math.random() - 0.5) * half, 0, spec.height * 0.6);
      if (r < 0.2) {
        put(half * 1.02, (Math.random() - 0.5) * 1.2 * side, spec.height * 0.4);
        puff.vx += cos * 0.7;
        puff.vz -= sin * 0.7;
      } else if (r < 0.55)
        put(
          half * (0.45 + 0.5 * Math.random()),
          edge * side * 0.8,
          spec.height * 0.66,
        );
      else if (r < 1 - 0.2 * rise)
        put(
          half * (0.4 + 0.5 * Math.random()),
          (Math.random() - 0.5) * 1.3 * side,
          spec.height * 0.66,
        );
      else put(half * 0.1 * edge, (Math.random() - 0.5) * side, spec.height);
    };
    // By the clock and not by the picture: on a slow computer it burns as well.
    this.flameWait = Math.max(-0.09, this.flameWait - dt);
    while (this.flameWait <= 0) {
      this.flameWait += 0.018;
      place();
      // Half of them lick along the metal, or it would burn in the air over it.
      const low = Math.random() < 0.55;
      if (low) puff.y -= 0.14;
      puff.vy = low ? 0.2 + Math.random() * 0.5 : 1.5 + Math.random() * 1.3;
      puff.life = 0.45 + 0.45 * Math.random();
      puff.from = (low ? 0.35 : 0.5) + 0.5 * rise;
      puff.to = 0.3;
      puff.thick = 0.45 + 0.45 * rise;
      this.flames.emit(puff);
    }
    this.sootWait = Math.max(-0.12, this.sootWait - dt);
    while (this.sootWait <= 0) {
      this.sootWait += 0.055;
      place();
      puff.y += 0.7;
      puff.vy = 2.1 + Math.random();
      puff.life = 2.1 + Math.random();
      puff.from = 0.5;
      puff.to = 2 + 1.4 * rise;
      puff.thick = 0.25 + 0.4 * rise;
      this.soot.emit(puff);
    }
    // It flickers a little, slowly enough for everybody's eyes.
    this.hot =
      rise *
      (0.5 + 0.08 * Math.sin(this.time * 9) + 0.05 * Math.sin(this.time * 5.3));
    this.blazeGlow.position.set(
      at.x + cos * spec.half[0] * 0.65,
      at.y + spec.height * 0.85,
      at.z - sin * spec.half[0] * 0.65,
    );
  }

  /** It goes up: a flash of a moment, a black cloud, a ring of dust. */
  boom(x: number, y: number, z: number): void {
    const { puff } = this;
    this.flash = 0.16;
    this.blazeGlow.position.set(x, y + 0.6, z);
    const throwOut = (k: number, n: number, v: number) => {
      const a = (k / n) * Math.PI * 2 + Math.random() * 0.3;
      puff.x = x + Math.cos(a) * 0.5;
      puff.z = z + Math.sin(a) * 0.5;
      puff.vx = Math.cos(a) * v;
      puff.vz = Math.sin(a) * v;
    };
    for (let i = 0; i < 26; i += 1) {
      throwOut(i, 26, 1 + Math.random() * 3.5);
      puff.y = y + Math.random();
      puff.vy = 1.5 + Math.random() * 4.5;
      puff.life = 0.5 + Math.random() * 0.4;
      puff.from = 0.9;
      puff.to = 2.6;
      puff.thick = 0.75;
      this.flames.emit(puff);
    }
    for (let i = 0; i < 30; i += 1) {
      throwOut(i, 30, 0.6 + Math.random() * 2.6);
      puff.y = y + 0.4 + Math.random();
      puff.vy = 1.6 + Math.random() * 4;
      puff.life = 2.4 + Math.random() * 2;
      puff.from = 1;
      puff.to = 4 + Math.random() * 1.5;
      puff.thick = 0.62;
      this.soot.emit(puff);
    }
    for (let i = 0; i < 28; i += 1) {
      throwOut(i, 28, 7);
      puff.y = y - 0.25;
      puff.vy = 0.25;
      puff.life = 1.8 + Math.random() * 0.6;
      puff.from = 0.5;
      puff.to = 2.6;
      puff.thick = 0.3;
      this.dust.emit(puff);
    }
  }
  private shine(dt: number): void {
    this.flash = Math.max(0, this.flash - dt);
    const power = Math.max(this.hot, this.flash * 7);
    this.hot = 0;
    this.blazeGlow.visible = power > 0.01;
    if (!this.blazeGlow.visible) return;
    const { material } = this.blazeGlow;
    // By day the sun is stronger.
    const k = power * (this.flash > 0 ? 1 : 1 - 0.55 * air.uDay.value);
    material.color.setRGB(k, k * 0.5, k * 0.16);
    material.size = this.flash > 0 ? 13 : 6;
  }

  /** The windows of a car fall out. */
  shards(
    at: { x: number; z: number; y: number; yaw: number },
    half: readonly [number, number],
    y: number,
    vx: number,
    vz: number,
  ): void {
    const cos = Math.cos(at.yaw),
      sin = Math.sin(at.yaw);
    for (let i = 0; i < SHARDS; i += 1) {
      const long = (Math.random() - 0.5) * 1.3 * half[0],
        wide = (Math.random() < 0.5 ? -1 : 1) * half[1] * 0.95;
      this.fly.set(
        [
          at.x + cos * long + sin * wide,
          y - Math.random() * 0.25,
          at.z - sin * long + cos * wide,
          vx * Math.random() + sin * Math.sign(wide) * Math.random(),
          0.5 + Math.random(),
          vz * Math.random() + cos * Math.sign(wide) * Math.random(),
          at.y + 0.03,
          Math.random() * 6.3,
        ],
        i * 8,
      );
    }
    this.pieceTime = 0;
    this.pieces.visible = true;
  }
  private fall(dt: number): void {
    if (!this.pieces.visible) return;
    this.pieceTime += dt;
    if (this.pieceTime > SHARD_LIFE) {
      this.pieces.visible = false;
      return;
    }
    // All of them lie still: nothing to write until they shrink away.
    if (this.pieceTime > 2 && this.pieceTime < SHARD_LIFE - 1) return;
    const { fly } = this,
      small = Math.min(1, SHARD_LIFE - this.pieceTime);
    for (let i = 0; i < SHARDS; i += 1) {
      const k = i * 8;
      if (fly[k + 1]! > fly[k + 6]!) {
        fly[k + 4]! -= 9.8 * dt;
        for (let c = 0; c < 3; c += 1) fly[k + c]! += fly[k + 3 + c]! * dt;
        fly[k + 7]! += 9 * dt;
        if (fly[k + 1]! <= fly[k + 6]!) {
          fly[k + 1] = fly[k + 6]!;
          // Flat on the ground.
          fly[k + 7] = Math.PI * 2 * i;
        }
      }
      const turn = fly[k + 7]!,
        lies = fly[k + 1]! <= fly[k + 6]!;
      this.m.makeRotationFromEuler(
        spun.set(lies ? 0 : turn, i * 2.4, lies ? 0 : turn * 0.7),
      );
      this.m.scale(size.setScalar(small * (0.7 + 0.6 * ((i * 0.618) % 1))));
      this.m.setPosition(fly[k]!, fly[k + 1]!, fly[k + 2]!);
      this.pieces.setMatrixAt(i, this.m);
    }
    this.pieces.instanceMatrix.needsUpdate = true;
  }

  private mark(
    t: Tread,
    x: number,
    y: number,
    z: number,
    wide: number,
    ink: number,
  ): void {
    const dx = x - t.x,
      dz = z - t.z,
      d = Math.hypot(dx, dz);
    if (ink <= 0 || !t.on || d > 1.6) {
      t.x = x;
      t.y = y;
      t.z = z;
      t.on = ink > 0;
      return;
    }
    if (d < 0.16) return;
    const i = this.nextMark;
    this.nextMark = (i + 1) % MARKS;
    const nx = (-dz / d) * wide * 0.5,
      nz = (dx / d) * wide * 0.5;
    const { markAt, markInk } = this;
    markAt.setXYZ(i * 4, t.x + nx, t.y, t.z + nz);
    markAt.setXYZ(i * 4 + 1, t.x - nx, t.y, t.z - nz);
    markAt.setXYZ(i * 4 + 2, x + nx, y, z + nz);
    markAt.setXYZ(i * 4 + 3, x - nx, y, z - nz);
    for (let k = 0; k < 4; k += 1) markInk.setXY(i * 4 + k, ink, this.time);
    markAt.needsUpdate = markInk.needsUpdate = true;
    this.marks.visible = true;
    t.x = x;
    t.y = y;
    t.z = z;
  }

  /** The next vehicle does not go on where the last one stopped. */
  lift(): void {
    for (const t of this.tread) t.on = false;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.dust.dispose();
    this.smoke.dispose();
    this.soot.dispose();
    this.flames.dispose();
    this.blazeGlow.geometry.dispose();
    this.blazeGlow.material.dispose();
    this.pieces.geometry.dispose();
    this.pieces.material.dispose();
    this.pieces.dispose();
    this.marks.geometry.dispose();
    this.marks.material.dispose();
    this.glow.geometry.dispose();
    this.glow.material.dispose();
    this.shade[0]!.geometry.dispose();
    this.shade[0]!.material.dispose();
    this.soft.dispose();
    this.halo.dispose();
  }
}
const size = new THREE.Vector3(),
  spun = new THREE.Euler();
