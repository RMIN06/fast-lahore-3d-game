import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Vec3 } from '../types';

// The bomb of this game: an invented toy out of a comic. A tin box with worn
// paint, two rubber straps, a clock with a face, a lamp like a big sweet and a
// curly spring. There is nothing in it.

const WIDE = 0.4,
  HIGH = 0.26,
  DEEP = 0.28;
/** The tin itself, without what sits on it (m). */
export const TIN = { wide: WIDE, high: HIGH, deep: DEEP } as const;

/** The picture: the front with its star, below it plain worn paint, below that white. */
const PAGE = 512,
  FRONT = 332,
  PLAIN = 490;

/** One of the numbers 0..1 that are the same every time. */
const chance = (n: number) => {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Stripes, star and scratches. Drawn here, no picture files. */
function paint(): THREE.CanvasTexture | undefined {
  const canvas = globalThis.document?.createElement('canvas');
  const g = canvas?.getContext('2d');
  if (!canvas || !g) return undefined;
  canvas.width = canvas.height = PAGE;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, PAGE, PAGE);
  g.fillStyle = '#d8372b';
  g.fillRect(0, 0, PAGE, PLAIN);
  for (const y of [0, FRONT - 40]) {
    g.save();
    g.beginPath();
    g.rect(0, y, PAGE, 40);
    g.clip();
    g.fillStyle = '#f4b92e';
    g.fillRect(0, y, PAGE, 40);
    g.fillStyle = '#2b2320';
    for (let x = -40; x < PAGE + 20; x += 64) {
      g.beginPath();
      g.moveTo(x, y + 40);
      g.lineTo(x + 26, y);
      g.lineTo(x + 56, y);
      g.lineTo(x + 30, y + 40);
      g.fill();
    }
    g.restore();
  }
  // Old paint: lighter tin shows at the edges, a few scratches in the middle.
  for (let i = 0; i < 150; i += 1) {
    const top = i % 3 !== 0,
      y0 = top ? 0 : FRONT,
      h = top ? FRONT : PLAIN - FRONT;
    let x = chance(i) * PAGE,
      y = y0 + chance(i + 300) * h;
    if (i % 2) x = chance(i + 40) < 0.5 ? x * 0.03 : PAGE - x * 0.03;
    else y = chance(i + 80) < 0.5 ? y0 + (y - y0) * 0.04 : y0 + h - 6;
    g.fillStyle = i % 5 ? '#b9aa9a' : '#7d3a2c';
    g.beginPath();
    g.ellipse(
      x,
      y,
      3 + 11 * chance(i + 500),
      2 + 5 * chance(i + 600),
      chance(i + 700) * 3,
      0,
      7,
    );
    g.fill();
  }
  g.strokeStyle = 'rgba(255,214,196,.4)';
  g.lineWidth = 1.5;
  for (let i = 0; i < 22; i += 1) {
    const x = chance(i + 900) * PAGE,
      y = 44 + chance(i + 950) * (PLAIN - 60);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 34 * (chance(i + 970) - 0.3), y + 12);
    g.stroke();
  }
  g.translate(PAGE / 2, FRONT / 2);
  const star = (r1: number, r2: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    for (let i = 0; i < 24; i += 1) {
      const r = i % 2 ? r2 : r1 * (i % 4 ? 0.88 : 1),
        a = (i / 24) * Math.PI * 2;
      g.lineTo(Math.cos(a) * r * 1.18, Math.sin(a) * r * 0.9);
    }
    g.fill();
  };
  star(142, 100, '#2b2320');
  star(130, 91, '#ffe27a');
  g.fillStyle = '#c92a20';
  g.font = '900 66px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.rotate(-0.08);
  g.fillText('BOOM!', 0, 4, 215);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A soft round light or puff. */
function soft(stops: readonly (readonly [number, string])[]) {
  const canvas = globalThis.document?.createElement('canvas'),
    g = canvas?.getContext('2d');
  if (!canvas || !g) return undefined;
  canvas.width = canvas.height = 64;
  const round = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, color] of stops) round.addColorStop(at, color);
  g.fillStyle = round;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A part in one colour, ready to be melted into one mesh with others. */
export function part(
  shape: THREE.BufferGeometry,
  color: number,
  [x, y, z]: Readonly<Vec3> = [0, 0, 0],
  [rx, ry, rz]: Readonly<Vec3> = [0, 0, 0],
): THREE.BufferGeometry {
  const g = shape.index ? shape.toNonIndexed() : shape;
  if (g !== shape) shape.dispose();
  g.clearGroups();
  if (rx || ry || rz)
    g.applyMatrix4(
      new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)),
    );
  g.translate(x, y, z);
  const n = g.getAttribute('position').count,
    c = new THREE.Color(color),
    colors = new Float32Array(n * 3),
    // The white strip of the picture: only the colour of the part counts.
    uv = new Float32Array(n * 2).fill(4 / PAGE);
  for (let i = 0; i < n; i += 1) c.toArray(colors, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
/** Several parts as one mesh; the parts are used up. */
export function melt(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}

/** The tin with the picture on it: star in front and behind, plain paint elsewhere. */
function tin(): THREE.BufferGeometry {
  const g = part(new RoundedBoxGeometry(WIDE, HIGH, DEEP, 3, 0.028), 0xffffff, [
    0,
    HIGH / 2,
    0,
  ]);
  const p = g.getAttribute('position'),
    uv = g.getAttribute('uv') as THREE.BufferAttribute,
    side = p.count / 6;
  for (let i = 0; i < p.count; i += 1) {
    const s = Math.floor(i / side),
      x = p.getX(i) / WIDE + 0.5,
      y = p.getY(i) / HIGH,
      z = p.getZ(i) / DEEP + 0.5;
    if (s >= 4) uv.setXY(i, s === 4 ? x : 1 - x, 1 - ((1 - y) * FRONT) / PAGE);
    else
      uv.setXY(
        i,
        s < 2 ? z : x,
        1 - (FRONT + (s < 2 ? 1 - y : z) * (PLAIN - FRONT)) / PAGE,
      );
  }
  return g;
}

/** Turns round and round upwards. */
class Curl extends THREE.Curve<THREE.Vector3> {
  // The types of three keep the constructor of a curve for its children.
  constructor() {
    super();
  }
  override getPoint(t: number, out = new THREE.Vector3()) {
    const a = t * Math.PI * 2 * 4.5,
      r = 0.026 - 0.008 * t;
    return out.set(Math.cos(a) * r + t * t * 0.03, t * 0.13, Math.sin(a) * r);
  }
}

const CLOCK: Vec3 = [-0.095, HIGH + 0.082, 0.035],
  LEAN = -0.22,
  LAMP: Vec3 = [0.095, HIGH + 0.02, 0.02],
  SPRING: Vec3 = [0.02, HIGH - 0.005, -0.075];

/** What all boxes share. */
export class ToyKit {
  /** Everything that does not move, as one mesh. */
  readonly body: THREE.BufferGeometry;
  readonly dome = new THREE.SphereGeometry(0.066, 18, 12);
  readonly hand: THREE.BufferGeometry;
  readonly skin: THREE.MeshStandardMaterial;
  readonly halo: THREE.SpriteMaterial;
  /** Dust on the ground, and the warm light over the cup. */
  readonly puff: THREE.SpriteMaterial;
  readonly warm: THREE.SpriteMaterial;
  private readonly made: THREE.Texture[] = [];

  constructor() {
    const dark = 0x2f2a28,
      face = new THREE.Vector3(),
      lean = new THREE.Euler(LEAN, 0, 0);
    /** On the face of the clock: x, y on it and so far in front. */
    const on = (x: number, y: number, z: number): Vec3 => {
      face.set(x, y, z).applyEuler(lean);
      return [CLOCK[0] + face.x, CLOCK[1] + face.y, CLOCK[2] + face.z];
    };
    const disc = (r: number, d: number) =>
      new THREE.CylinderGeometry(r, r, d, 24).rotateX(Math.PI / 2);
    const parts = [
      tin(),
      // The clock: a rim, a pale face with ticks, two eyes and a smile.
      part(disc(0.082, 0.05), 0xe8a61c, on(0, 0, 0), [LEAN, 0, 0]),
      part(disc(0.069, 0.01), 0xfff4d8, on(0, 0, 0.024), [LEAN, 0, 0]),
      part(
        new THREE.TorusGeometry(0.036, 0.0045, 5, 12, Math.PI * 0.8).rotateZ(
          Math.PI * 1.1,
        ),
        dark,
        on(0, 0.004, 0.03),
        [LEAN, 0, 0],
      ),
      ...[-1, 1].map((s) =>
        part(disc(0.0085, 0.006), dark, on(s * 0.024, 0.022, 0.03), [
          LEAN,
          0,
          0,
        ]),
      ),
      ...[0, 1, 2, 3].map((q) => {
        const a = (q * Math.PI) / 2;
        return part(
          new THREE.BoxGeometry(0.007, 0.014, 0.005).rotateZ(-a),
          0xc92a20,
          on(Math.sin(a) * 0.058, Math.cos(a) * 0.058, 0.03),
          [LEAN, 0, 0],
        );
      }),
      // Two bells like little hats.
      ...[-1, 1].map((s) =>
        part(
          new THREE.SphereGeometry(0.03, 12, 6, 0, 7, 0, Math.PI / 2).rotateZ(
            -s * 0.6,
          ),
          0xd8372b,
          on(s * 0.05, 0.077, 0),
          [LEAN, 0, 0],
        ),
      ),
      // The seat of the lamp.
      part(
        new THREE.TorusGeometry(0.067, 0.014, 7, 20),
        dark,
        [LAMP[0], HIGH + 0.008, LAMP[2]],
        [Math.PI / 2, 0, 0],
      ),
      // The spring and its ball.
      part(new THREE.TubeGeometry(new Curl(), 54, 0.0058, 5), 0xb9bec4, SPRING),
      part(new THREE.SphereGeometry(0.021, 12, 8), 0x35b6a8, [
        SPRING[0] + 0.048,
        SPRING[1] + 0.142,
        SPRING[2],
      ]),
    ];
    for (const s of [-1, 1]) {
      parts.push(
        // Rubber straps, a little wider than the tin.
        part(
          new RoundedBoxGeometry(0.03, HIGH + 0.014, DEEP + 0.014, 2, 0.012),
          0x2b2f36,
          [s * 0.158, HIGH / 2, 0],
        ),
        part(new RoundedBoxGeometry(0.036, 0.04, 0.012, 1, 0.005), 0xc9a23c, [
          s * 0.158,
          HIGH * 0.42,
          DEEP / 2 + 0.01,
        ]),
        part(
          new THREE.TorusGeometry(0.062, 0.012, 6, 12, Math.PI),
          dark,
          [s * (WIDE / 2 + 0.002), HIGH * 0.52, 0],
          [0, Math.PI / 2, 0],
        ),
      );
    }
    this.body = melt(parts);
    // From the middle of the clock upwards; it turns about its foot.
    this.hand = new THREE.BoxGeometry(0.008, 0.052, 0.005).translate(
      0,
      0.021,
      0.036,
    );
    const map = paint();
    if (map) this.made.push(map);
    this.skin = new THREE.MeshStandardMaterial({
      roughness: 0.42,
      metalness: 0.1,
      vertexColors: true,
      ...(map ? { map } : {}),
    });
    const sprite = (
      stops: readonly (readonly [number, string])[],
      more: THREE.SpriteMaterialParameters,
    ) => {
      const picture = soft(stops);
      if (picture) this.made.push(picture);
      return new THREE.SpriteMaterial({
        ...(picture ? { map: picture } : {}),
        transparent: true,
        depthWrite: false,
        ...more,
      });
    };
    this.halo = sprite(
      [
        [0, 'rgba(255,120,90,.9)'],
        [0.12, 'rgba(255,60,36,.6)'],
        [0.4, 'rgba(255,30,14,.16)'],
        [1, 'rgba(255,20,10,0)'],
      ],
      { blending: THREE.AdditiveBlending },
    );
    this.puff = sprite(
      [
        [0, 'rgba(205,190,165,.7)'],
        [0.5, 'rgba(205,190,165,.36)'],
        [1, 'rgba(205,190,165,0)'],
      ],
      {},
    );
    this.warm = sprite(
      [
        [0, 'rgba(255,214,140,.75)'],
        [0.25, 'rgba(255,186,92,.34)'],
        [1, 'rgba(255,160,60,0)'],
      ],
      { blending: THREE.AdditiveBlending },
    );
  }
  dispose() {
    for (const g of [this.body, this.dome, this.hand]) g.dispose();
    for (const m of [this.skin, this.halo, this.puff, this.warm]) m.dispose();
    this.made.forEach((t) => t.dispose());
  }
}

const YELLOW = new THREE.Color(0xffa800),
  RED = new THREE.Color(0xff1206);

export class ToyBox {
  readonly group = new THREE.Group();
  private readonly lamp: THREE.MeshStandardMaterial;
  private readonly halo: THREE.Sprite;
  private readonly hand: THREE.Mesh;
  /** 0 off .. 1 full. */
  private lit = 0;

  constructor(parent: THREE.Object3D, kit: ToyKit) {
    this.lamp = new THREE.MeshStandardMaterial({
      color: 0x5a0d08,
      emissive: 0xff1206,
      emissiveIntensity: 0,
      roughness: 0.18,
    });
    const body = new THREE.Mesh(kit.body, kit.skin);
    body.castShadow = body.receiveShadow = true;
    const dome = new THREE.Mesh(kit.dome, this.lamp);
    dome.position.set(...LAMP);
    dome.scale.y = 1.12;
    // The lamp is red glass, and so is the hand: one material for both.
    this.hand = new THREE.Mesh(kit.hand, this.lamp);
    this.hand.position.set(...CLOCK);
    this.hand.rotation.order = 'XYZ';
    this.hand.rotation.x = LEAN;
    this.halo = new THREE.Sprite(kit.halo);
    this.halo.position.set(LAMP[0], LAMP[1] + 0.04, LAMP[2]);
    this.halo.visible = false;
    this.group.add(body, dome, this.hand, this.halo);
    this.group.traverse((o) => (o.userData.shared = true));
    parent.add(this.group);
  }
  put(at: Vec3 | THREE.Vector3, yaw = 0) {
    if (Array.isArray(at)) this.group.position.set(...at);
    else this.group.position.copy(at);
    this.group.rotation.set(0, yaw, 0);
  }
  get at(): Vec3 {
    const { x, y, z } = this.group.position;
    return [x, y, z];
  }
  /**
   * The lamp: `on` 0..1, how big its light looks from afar, and its colour:
   * 0 yellow (not ready) .. 1 red.
   */
  light(on: number, size = 0.7, tone = 1) {
    this.lit = on;
    this.lamp.emissive.copy(YELLOW).lerp(RED, tone);
    this.lamp.emissiveIntensity = on * 1.5;
    this.halo.visible = on > 0.02;
    this.halo.scale.setScalar(size * (0.35 + 0.65 * on));
  }
  /** The hand of the clock jumps from second to second. */
  tick(t: number) {
    const s = Math.floor(t),
      k = Math.min(1, (t - s) * 9);
    this.hand.rotation.z = -((s + k - 1) * Math.PI) / 6;
  }
  /** Pressed together when the straps are pulled, flat when it lands: 0 as it is. */
  squeeze(k: number) {
    this.group.scale.set(1 + 0.07 * k, 1 - 0.13 * k, 1 + 0.07 * k);
  }
  get on() {
    return this.lit > 0.02;
  }
  dispose() {
    this.lamp.dispose();
    this.group.removeFromParent();
  }
}

/** Dust that jumps up where a box lands, or where a cover falls. */
export class Thud {
  private readonly puffs: THREE.Sprite[] = [];
  private age = 9;
  constructor(parent: THREE.Object3D, kit: ToyKit) {
    for (let i = 0; i < 2; i += 1) {
      const s = new THREE.Sprite(kit.puff);
      s.userData.shared = true;
      s.visible = false;
      parent.add(s);
      this.puffs.push(s);
    }
  }
  at(x: number, y: number, z: number) {
    this.age = 0;
    this.puffs.forEach((s) => s.position.set(x, y + 0.08, z));
  }
  /** Drawn once where nobody sees it. */
  warm(on: boolean) {
    for (const s of this.puffs) {
      s.position.set(0, -60, 0);
      s.frustumCulled = !on;
      s.visible = on;
    }
  }
  update(dt: number) {
    if (this.age > 1) return;
    this.age += dt;
    const k = Math.min(1, this.age / 0.7),
      wide = 0.35 + 0.75 * Math.sqrt(k),
      high = 0.34 * (1 - k) * Math.min(1, k * 8);
    this.puffs.forEach((s, i) => {
      s.visible = k < 1;
      s.scale.set(wide * (i ? 0.7 : 1), high * (i ? 1.5 : 1), 1);
    });
  }
}
