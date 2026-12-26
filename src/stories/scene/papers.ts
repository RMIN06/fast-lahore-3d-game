import {
  CanvasTexture,
  DoubleSide,
  DynamicDrawUsage,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three';
import type { Ray, Texture } from 'three';
import { HAND } from '../../minigames/classroom/board';

// Loose sheets of paper in the air: thrown up fast, then they swing down like
// leaves. All sheets are one draw call; nothing is made anew while they fly.

export const A4 = { w: 0.21, h: 0.297 };
/** A sheet that falls flat is about this fast (m/s). */
export const FALL = 0.62;
/** A click this near to a sheet takes it (m, seen from the eye at 1 m; grows with distance). */
const NEAR = 0.16;

export interface Sheet {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Swing of its own. */
  beat: number;
  swing: number;
  tilt: number;
  turn: number;
  spin: number;
  /** air: flies; down: lies on the ground; hand: on the way to `to`; gone: not drawn. */
  state: 'air' | 'down' | 'hand' | 'gone';
  age: number;
  floor: number;
  size: number;
}

/** One step of the flight; true when it touches the ground now. */
export function fly(s: Sheet, dt: number): boolean {
  if (s.state !== 'air') return false;
  s.age += dt;
  // Thrown paper loses its speed at once; then it glides from side to side.
  const slow = Math.exp(-dt * (s.vy > 0 ? 1.5 : 2.6));
  s.vx *= slow;
  s.vz *= slow;
  s.vy = s.vy > 0 ? s.vy - 5.4 * dt : s.vy + (-FALL - s.vy) * (1 - slow);
  const calm = s.vy > 0 ? 0.25 : 1;
  const p = s.age * s.beat + s.turn;
  const glide = Math.cos(p) * s.swing * calm;
  s.x += (s.vx + Math.cos(s.turn) * glide) * dt;
  s.z += (s.vz + Math.sin(s.turn) * glide) * dt;
  // At the turning points of the swing it nearly stands still in the air.
  s.y += s.vy * (calm < 1 ? 1 : 0.55 + 0.9 * Math.abs(Math.cos(p))) * dt;
  s.tilt = calm < 1 ? s.tilt + s.spin * dt : Math.sin(p) * 0.75;
  if (s.y > s.floor + 0.012) return false;
  s.y = s.floor + 0.012;
  s.state = 'down';
  s.tilt = 0;
  return true;
}

/** The sheet in the air that is nearest to the line of sight. */
export function sheetAt(
  sheets: readonly Sheet[],
  ray: Pick<Ray, 'origin' | 'direction'>,
  near = NEAR,
): Sheet | undefined {
  let best: Sheet | undefined,
    least = Infinity;
  for (const s of sheets) {
    if (s.state !== 'air') continue;
    const x = s.x - ray.origin.x,
      y = s.y - ray.origin.y,
      z = s.z - ray.origin.z;
    const along =
      x * ray.direction.x + y * ray.direction.y + z * ray.direction.z;
    if (along < 0.1) continue;
    const off = Math.sqrt(Math.max(0, x * x + y * y + z * z - along * along));
    const share = off / (near * (0.75 + along * 0.32));
    if (share < 1 && share < least) [best, least] = [s, share];
  }
  return best;
}

/** Rows of handwriting, a sketch and a mark: seen from afar it is somebody's notes. */
export function notesTexture(): Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 362;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fbf8ef';
  g.fillRect(0, 0, 256, 362);
  g.fillStyle = '#b9cbe6';
  for (let y = 54; y < 352; y += 20) g.fillRect(0, y, 256, 1.4);
  g.fillStyle = '#dc9a9a';
  g.fillRect(34, 0, 1.6, 362);
  g.fillStyle = '#23357a';
  g.font = `21px ${HAND}`;
  [
    'Chapter 7!!',
    'very important',
    '(maybe)',
    'see page 112',
    'ask Hira',
  ].forEach((t, i) => g.fillText(t, 44, 50 + i * 40));
  g.strokeStyle = '#23357a';
  g.lineWidth = 2;
  g.strokeRect(60, 252, 60, 44);
  g.beginPath();
  g.arc(172, 274, 24, 0, 7);
  g.moveTo(120, 274);
  g.lineTo(148, 274);
  g.stroke();
  g.strokeStyle = '#c33a32';
  g.lineWidth = 3;
  g.beginPath();
  g.ellipse(94, 122, 62, 15, -0.05, 0, 7);
  g.stroke();
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const pen = new Object3D();
const from = new Vector3();

export class Papers {
  readonly mesh: InstancedMesh<PlaneGeometry, MeshStandardMaterial>;
  readonly sheets: Sheet[] = [];
  /** Where taken sheets go, and how they shrink on the way. */
  readonly to = new Vector3();
  /** Called when a sheet touches the ground. */
  onLand: ((s: Sheet) => void) | undefined;
  private next = 0;

  constructor(
    readonly most: number,
    private readonly random: () => number,
  ) {
    const g = new PlaneGeometry(A4.w, A4.h, 4, 6).rotateX(-Math.PI / 2);
    // A little bent, as paper is.
    const at = g.getAttribute('position');
    for (let i = 0; i < at.count; i += 1) {
      const u = at.getX(i) / A4.w,
        v = at.getZ(i) / A4.h;
      at.setY(i, (u * u * 0.11 + Math.sin(v * 3.4 + 0.5) * 0.03) * A4.w * 1.4);
    }
    g.computeVertexNormals();
    this.mesh = new InstancedMesh(
      g,
      new MeshStandardMaterial({
        map: notesTexture(),
        roughness: 0.92,
        side: DoubleSide,
        emissive: '#fff6e0',
        emissiveIntensity: 0.1,
      }),
      most,
    );
    this.mesh.name = 'papers';
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    for (let i = 0; i < most; i += 1)
      this.sheets.push({
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        beat: 2,
        swing: 1,
        tilt: 0,
        turn: 0,
        spin: 0,
        state: 'gone',
        age: 0,
        floor: 0,
        size: 1,
      });
    this.write();
  }

  /** `count` sheets jump up from a place. */
  burst(
    x: number,
    y: number,
    z: number,
    floor: number,
    count: number,
    up: number,
    out: number,
    size = 1,
    ahead: readonly [number, number] = [0, 0],
  ) {
    const r = this.random;
    for (let i = 0; i < count; i += 1) {
      const s = this.sheets[this.next]!;
      this.next = (this.next + 1) % this.most;
      const a = r() * Math.PI * 2,
        v = out * Math.sqrt(r());
      s.x = x + Math.cos(a) * 0.12;
      s.y = y + r() * 0.2;
      s.z = z + Math.sin(a) * 0.12;
      s.vx = Math.cos(a) * v + ahead[0];
      s.vz = Math.sin(a) * v + ahead[1];
      s.vy = up * (0.62 + r() * 0.42);
      s.beat = 1.9 + r() * 1.3;
      s.swing = 0.55 + r() * 0.75;
      s.turn = r() * 6.28;
      s.tilt = r() * 6;
      s.spin = (r() - 0.5) * 16;
      s.state = 'air';
      s.age = 0;
      s.floor = floor;
      s.size = size;
    }
  }

  take(s: Sheet) {
    s.state = 'hand';
    s.age = 0;
    s.vx = s.x;
    s.vy = s.y;
    s.vz = s.z;
  }

  count(state: Sheet['state']) {
    let n = 0;
    for (const s of this.sheets) if (s.state === state) n += 1;
    return n;
  }

  clear() {
    for (const s of this.sheets) s.state = 'gone';
    this.write();
  }

  update(dt: number) {
    for (let i = 0; i < this.sheets.length; i += 1) {
      const s = this.sheets[i]!;
      if (s.state === 'air' && fly(s, dt)) this.onLand?.(s);
      else if (s.state === 'hand') {
        s.age += dt;
        const k = Math.min(1, s.age / 0.22);
        from.set(s.vx, s.vy, s.vz).lerp(this.to, k * k);
        s.x = from.x;
        s.y = from.y;
        s.z = from.z;
        if (k >= 1) s.state = 'gone';
      }
    }
    this.write();
  }

  private write() {
    let n = 0;
    for (let i = 0; i < this.sheets.length; i += 1) {
      const s = this.sheets[i]!;
      if (s.state === 'gone') continue;
      pen.position.set(s.x, s.y, s.z);
      pen.rotation.set(s.tilt, s.turn, s.tilt * 0.35, 'YXZ');
      pen.scale.setScalar(
        s.size * (s.state === 'hand' ? 1 - 0.5 * Math.min(1, s.age / 0.22) : 1),
      );
      pen.updateMatrix();
      this.mesh.setMatrixAt(n, pen.matrix);
      n += 1;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
    this.mesh.geometry.dispose();
    this.mesh.dispose();
    this.mesh.removeFromParent();
  }
}
