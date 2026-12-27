import {
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import type { Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// The umbrella over one's own head, seen from below: eight cloth panels on thin
// ribs. The wind presses the cloth in, the edge lifts and flutters, and when it
// is too much one rib after the other turns over. Metres, y up from the hand.

const PANELS = 8,
  PER = 4,
  SEGS = PANELS * PER,
  RINGS = 7;
const RADIUS = 0.53,
  HIGH = 0.2;
/** From the hand to the tip. */
const SHAFT = 0.76;
const DROPS = 40;

const smooth = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

export interface Cloth {
  /** 0 round .. 1 about to turn over. */
  strain: number;
  /** 0 as it should be .. 1 inside out. */
  over: number;
  /** 0 .. 1: under a roof the turned ribs snap back one after the other. */
  back: number;
  /** 0 open .. 1 folded together. */
  shut: number;
  gust: number;
  /** Where the wind blows to, in the frame of the umbrella (rad, 0 = +x, to +z). */
  wind: number;
  time: number;
}

/** 0 still turned .. 1 back: rib `i` of the eight has its own moment. */
export const ribBack = (back: number, i: number): number =>
  smooth((back * (PANELS + 1.6) - (i % PANELS)) / 1.6);
/** The same between two ribs, where the cloth hangs. */
function snapped(back: number, a: number): number {
  if (back <= 0) return 0;
  const at = (a / (Math.PI * 2)) * PANELS,
    i = Math.floor(at + 1e-6),
    k = Math.max(0, at - i);
  return ribBack(back, i) * (1 - k) + ribBack(back, i + 1) * k;
}

/** One point of the cloth: `u` 0 tip .. 1 edge, `a` angle. Pure; writes into `out`. */
export function clothAt(
  u: number,
  a: number,
  c: Cloth,
  out: { x: number; y: number; z: number },
): void {
  const into = -Math.cos(a - c.wind); // 1: the side the wind comes from
  // Ribs on the side of the wind go first.
  const f = smooth(c.over * 1.7 - 0.35 * (1 - into)) * (1 - snapped(c.back, a));
  const between = Math.sin(((a / (Math.PI * 2)) * PANELS * Math.PI) % Math.PI);
  const flat = 1 - 0.075 * between * between * u * u;
  let r = u * RADIUS * flat,
    y = SHAFT - 0.02 - HIGH * Math.pow(u, 1.9) - 0.018 * between * u * (1 - f);
  const r2 = u * RADIUS * 0.86 * flat,
    y2 = SHAFT - 0.05 + 0.36 * Math.pow(u, 1.35);
  r += (r2 - r) * f;
  y += (y2 - y) * f;
  // Pressed in where the wind comes from, pulled out on the other side.
  const s = c.strain * (1 - f);
  y += s * u * u * (into > 0 ? 0.17 * into : 0.05 * into);
  r *= 1 - s * 0.16 * Math.max(0, into) * u;
  y +=
    Math.sin(c.time * 31 + a * 5) *
    Math.sin(c.time * 13 + a * 3) *
    (0.004 + 0.022 * Math.max(c.gust, f)) *
    u *
    u;
  if (c.shut > 0) {
    r *= 1 - 0.9 * c.shut;
    y += (SHAFT - 0.03 - u * 0.5 - y) * c.shut;
  }
  out.x = Math.cos(a) * r;
  out.y = y;
  out.z = Math.sin(a) * r;
}

/** A hand round a stick that points up, with its sleeve; made of simple round parts. */
export function fist(skin: string, sleeve: string, left = false): Mesh {
  const parts: BufferGeometry[] = [];
  const add = (g: BufferGeometry, color: string) => {
    const c = new Color(color);
    const n = g.getAttribute('position').count,
      data = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) c.toArray(data, i * 3);
    g.setAttribute('color', new BufferAttribute(data, 3));
    g.deleteAttribute('uv');
    parts.push(g);
  };
  const m = left ? -1 : 1;
  // Four fingers round the stick, each a little shorter than the one above.
  for (let i = 0; i < 4; i += 1) {
    const g = new TorusGeometry(0.0215 - i * 0.0008, 0.0098, 7, 12, 4.4);
    g.rotateX(Math.PI / 2);
    g.rotateY(m * 0.5 + (left ? Math.PI : 0));
    g.scale(1, 1.05, 1.12);
    g.translate(0, 0.027 - i * 0.0195, 0);
    add(g, skin);
  }
  const thumb = new CapsuleGeometry(0.0102, 0.034, 4, 8);
  thumb.rotateZ(m * 0.9);
  thumb.translate(-m * 0.008, 0.046, 0.021);
  add(thumb, skin);
  const palm = new SphereGeometry(0.034, 12, 9);
  palm.scale(0.62, 1.25, 1);
  palm.translate(m * 0.03, -0.004, 0.012);
  add(palm, skin);
  const wrist = new CylinderGeometry(0.023, 0.028, 0.09, 12);
  wrist.translate(0, -0.045, 0);
  wrist.rotateZ(m * 0.62);
  wrist.rotateX(-0.75);
  wrist.translate(m * 0.036, -0.018, 0.022);
  add(wrist, skin);
  const arm = new CylinderGeometry(0.037, 0.055, 0.36, 14);
  arm.translate(0, -0.235, 0);
  arm.rotateZ(m * 0.62);
  arm.rotateX(-0.75);
  arm.translate(m * 0.036, -0.018, 0.022);
  add(arm, sleeve);
  const geometry = mergeGeometries(parts.map((p) => p.toNonIndexed()))!;
  parts.forEach((p) => p.dispose());
  const mesh = new Mesh(
    geometry,
    new MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }),
  );
  mesh.name = 'own-hand';
  return mesh;
}

const UP = new Vector3(0, 1, 0);

export class Umbrella {
  readonly group = new Group();
  readonly cloth: Cloth = {
    strain: 0,
    over: 0,
    back: 0,
    shut: 0,
    gust: 0,
    wind: 0,
    time: 0,
  };
  private readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly at: BufferAttribute;
  private readonly normals: BufferAttribute;
  private readonly ribs: InstancedMesh;
  private readonly drops: InstancedMesh;
  /** x y z and speed of every drop that runs off the edge; y < -9: free. */
  private readonly fall = new Float32Array(DROPS * 5).fill(-99);
  private next = 0;
  private wait = 0;
  private readonly p = { x: 0, y: 0, z: 0 };
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly s = new Vector3();
  private readonly q = new Quaternion();
  private readonly m = new Matrix4();

  constructor(parent: Object3D, skin: string, sleeve: string) {
    const count = (SEGS + 1) * (RINGS + 1);
    const g = new BufferGeometry();
    this.at = new BufferAttribute(new Float32Array(count * 3), 3);
    this.normals = new BufferAttribute(new Float32Array(count * 3), 3);
    this.at.setUsage(DynamicDrawUsage);
    this.normals.setUsage(DynamicDrawUsage);
    const color = new Float32Array(count * 3),
      // Bottle green with one lighter border: light comes through the cloth.
      dark = new Color('#1f5a4c'),
      light = new Color('#e8dfc8'),
      c = new Color();
    for (let r = 0; r <= RINGS; r += 1)
      for (let s = 0; s <= SEGS; s += 1) {
        c.copy(r === RINGS ? light : dark);
        if (Math.floor(s / PER) % 2) c.multiplyScalar(1.22);
        // The seams over the ribs are darker.
        if (s % PER === 0) c.multiplyScalar(0.78);
        c.toArray(color, (r * (SEGS + 1) + s) * 3);
      }
    g.setAttribute('position', this.at);
    g.setAttribute('normal', this.normals);
    g.setAttribute('color', new BufferAttribute(color, 3));
    const index: number[] = [];
    for (let r = 0; r < RINGS; r += 1)
      for (let s = 0; s < SEGS; s += 1) {
        const k = r * (SEGS + 1) + s;
        index.push(k, k + 1, k + SEGS + 1, k + 1, k + SEGS + 2, k + SEGS + 1);
      }
    g.setIndex(index);
    this.mesh = new Mesh(
      g,
      new MeshStandardMaterial({
        vertexColors: true,
        side: DoubleSide,
        roughness: 0.55,
        // The grey sky shines through wet cloth.
        emissive: new Color('#25443c'),
        emissiveIntensity: 0.34,
      }),
    );
    this.mesh.frustumCulled = false;
    const steel = new MeshStandardMaterial({
      color: '#b9bec2',
      metalness: 0.75,
      roughness: 0.32,
    });
    // Three pieces of every rib and its strut.
    this.ribs = new InstancedMesh(
      new CylinderGeometry(1, 1, 1, 5),
      steel,
      PANELS * 4,
    );
    this.ribs.frustumCulled = false;
    this.ribs.instanceMatrix.setUsage(DynamicDrawUsage);
    const shaft = new Mesh(
      new CylinderGeometry(0.0055, 0.0055, SHAFT + 0.1, 8).translate(
        0,
        SHAFT / 2 - 0.02,
        0,
      ),
      steel,
    );
    const wood = new MeshStandardMaterial({ color: '#5b3118', roughness: 0.4 });
    const grip = new Mesh(
      mergeGeometries([
        new CylinderGeometry(0.0125, 0.0125, 0.17, 10).translate(0, -0.03, 0),
        new TorusGeometry(0.03, 0.0125, 8, 12, Math.PI)
          .rotateZ(Math.PI)
          .translate(0.03, -0.115, 0),
      ])!,
      wood,
    );
    this.drops = new InstancedMesh(
      new CapsuleGeometry(0.0022, 0.02, 2, 5),
      new MeshBasicMaterial({
        color: '#dfe6ea',
        transparent: true,
        opacity: 0.55,
      }),
      DROPS,
    );
    this.drops.frustumCulled = false;
    this.drops.instanceMatrix.setUsage(DynamicDrawUsage);
    this.group.add(this.mesh, this.ribs, shaft, grip, fist(skin, sleeve));
    this.group.name = 'own-umbrella';
    parent.add(this.group, this.drops);
    this.shape();
  }

  /** Cloth, ribs and struts for the numbers in `cloth`. */
  shape(): void {
    const { p, cloth } = this,
      turned = cloth.over * (1 - cloth.back),
      at = this.at.array as Float32Array,
      no = this.normals.array as Float32Array,
      row = SEGS + 1;
    for (let r = 0; r <= RINGS; r += 1)
      for (let s = 0; s <= SEGS; s += 1) {
        clothAt(r / RINGS, ((s % SEGS) / SEGS) * Math.PI * 2, cloth, p);
        const k = (r * row + s) * 3;
        at[k] = p.x;
        at[k + 1] = p.y;
        at[k + 2] = p.z;
      }
    for (let r = 0; r <= RINGS; r += 1)
      for (let s = 0; s <= SEGS; s += 1) {
        const l = ((s + SEGS - 1) % SEGS) + r * row,
          n = ((s + 1) % SEGS) + r * row,
          u = Math.max(1, Math.min(RINGS, r + 1)) * row + s,
          d = Math.max(0, r - 1) * row + s;
        const ax = at[n * 3]! - at[l * 3]!,
          ay = at[n * 3 + 1]! - at[l * 3 + 1]!,
          az = at[n * 3 + 2]! - at[l * 3 + 2]!;
        const bx = at[u * 3]! - at[d * 3]!,
          by = at[u * 3 + 1]! - at[d * 3 + 1]!,
          bz = at[u * 3 + 2]! - at[d * 3 + 2]!;
        let x = ay * bz - az * by,
          y = az * bx - ax * bz,
          z = ax * by - ay * bx;
        const long = Math.hypot(x, y, z);
        if (long < 1e-9) {
          x = z = 0;
          y = 1;
        } else {
          x /= long;
          y /= long;
          z /= long;
        }
        const k = (r * row + s) * 3,
          sign = y < 0 && turned < 0.5 && cloth.shut < 0.5 ? -1 : 1;
        no[k] = x * sign;
        no[k + 1] = y * sign;
        no[k + 2] = z * sign;
      }
    this.at.needsUpdate = this.normals.needsUpdate = true;
    let i = 0;
    const low = SHAFT - 0.27 + 0.06 * turned - 0.2 * cloth.shut;
    for (let rib = 0; rib < PANELS; rib += 1) {
      const a = (rib / PANELS) * Math.PI * 2;
      for (let part = 0; part < 3; part += 1) {
        this.edge(part / 3 + 0.02, a, this.a);
        this.edge((part + 1) / 3, a, this.b);
        this.bar(i++, 0.0018);
      }
      this.a.set(0, low, 0);
      this.edge(0.5, a, this.b);
      this.bar(i++, 0.0021);
    }
    this.ribs.instanceMatrix.needsUpdate = true;
  }
  private edge(u: number, a: number, out: Vector3) {
    clothAt(u, a, this.cloth, this.p);
    out.set(this.p.x, this.p.y - 0.004, this.p.z);
  }
  private bar(i: number, thick: number) {
    const { a, b, s, q, m } = this;
    s.subVectors(b, a);
    const long = s.length() || 1e-4;
    q.setFromUnitVectors(UP, s.divideScalar(long));
    a.lerp(b, 0.5);
    s.set(thick, long, thick);
    this.ribs.setMatrixAt(i, m.compose(a, q, s));
  }

  /** It snaps back: the water on it flies off all round. */
  shake(): void {
    for (let i = 0; i < 24; i += 1) this.drop(i % PANELS);
  }
  /** One drop leaves the end of a rib. */
  private drop(rib: number) {
    const { fall } = this,
      k = this.next * 5;
    this.next = (this.next + 1) % DROPS;
    this.edge(0.8 + 0.2 * Math.random(), (rib / PANELS) * Math.PI * 2, this.a);
    this.group.localToWorld(this.a);
    fall[k] = this.a.x;
    fall[k + 1] = this.a.y;
    fall[k + 2] = this.a.z;
    fall[k + 3] = 0;
    fall[k + 4] = this.a.y - 1.9;
  }

  /** Water that runs off the ends of the ribs; world space, so it stays behind when one runs. */
  drip(dt: number, rain: number, wx: number, wz: number): void {
    const { fall, m } = this;
    this.wait -= dt * rain;
    if (this.wait < 0 && this.cloth.shut < 0.5) {
      this.wait = 0.035;
      this.drop(Math.floor(Math.random() * PANELS));
    }
    for (let i = 0; i < DROPS; i += 1) {
      const k = i * 5;
      if (fall[k + 1]! > fall[k + 4]!) {
        fall[k + 3]! += 9.8 * dt;
        fall[k + 1]! -= fall[k + 3]! * dt;
        fall[k]! += wx * 0.25 * dt;
        fall[k + 2]! += wz * 0.25 * dt;
        m.makeScale(1, 1 + fall[k + 3]! * 0.7, 1);
      } else m.makeScale(0, 0, 0);
      m.setPosition(fall[k]!, fall[k + 1]!, fall[k + 2]!);
      this.drops.setMatrixAt(i, m);
    }
    this.drops.instanceMatrix.needsUpdate = true;
  }
}
