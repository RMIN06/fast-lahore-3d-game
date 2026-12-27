import * as THREE from 'three';
import { fuse, piece, rod, tube } from '../sports/props';

// The two hands of the player. The rules never wait for them: every action has
// counted already when its movement begins. A second key begins the next
// movement at once, and all that is not finished yet is over 0.12 s later.

/** Everything hands do here, and how long it takes when nothing presses (s). */
export const MOVES = {
  milk: 0.6,
  leaves: 0.5,
  sugar: 0.5,
  light: 0.32,
  pour: 0.6,
  /** Raw samosas into the oil, and out again. */
  fry: 0.45,
  lift: 0.6,
  /** Dough on the griddle, turned over, taken off. */
  bake: 0.4,
  turn: 0.45,
  take: 0.5,
  drink: 0.45,
  serve: 0.45,
  /** Something nobody ordered: there and back. */
  offer: 0.6,
  coin: 0.4,
  note: 0.4,
  bin: 0.55,
} as const;
export type MoveKind = keyof typeof MOVES;
/** What is still to do when the next key comes is done after this time (s). */
export const HURRY = 0.12;

type XYZ = readonly [number, number, number];
/** When (0 … 1) the thing is where. */
export type Way = readonly (readonly [number, number, number, number])[];
export interface Move {
  kind: MoveKind;
  /** 0 left, 1 right. */
  hand: 0 | 1;
  /** Way of the thing that is moved. */
  way: Way;
  /** From the thing to the hand (m); may change on the way. */
  grip: XYZ | ((u: number, out: THREE.Vector3) => void);
  /** The other hand helps with another thing. */
  other?: { way: Way; grip: XYZ };
  /** Moves what is in the hand; `at` is the point on the way. */
  each?: (u: number, at: THREE.Vector3) => void;
  done?: () => void;
  /** Share of the time until the hand has reached the thing. */
  reach?: number;
}
interface Running extends Move {
  t: number;
  /** Of its whole way in a second. */
  pace: number;
}

export const ramp = (u: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (u - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Where the thing is at `u`. */
export function along(way: Way, u: number, out: THREE.Vector3): THREE.Vector3 {
  let i = 0;
  while (i < way.length - 2 && u > way[i + 1]![0]) i += 1;
  const a = way[i]!,
    b = way[Math.min(i + 1, way.length - 1)]!;
  const k = b[0] > a[0] ? ramp(u, a[0], b[0]) : 1;
  return out.set(
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
    a[3] + (b[3] - a[3]) * k,
  );
}
/** From one point to another in a small bow. */
export const bow = (a: XYZ, b: XYZ, high = 0.1): Way => [
  [0, ...a],
  [0.5, (a[0] + b[0]) / 2, Math.max(a[1], b[1]) + high, (a[2] + b[2]) / 2],
  [1, ...b],
];

/** A hand that holds something from above; the arm comes from the cook (+z). */
function handParts(skin: string, sleeve: string, side: 0 | 1) {
  const s = side ? 1 : -1,
    tone = new THREE.Color(skin).getHex(),
    cloth = new THREE.Color(sleeve).getHex(),
    dark = new THREE.Color(sleeve).multiplyScalar(0.72).getHex();
  const palm = new THREE.SphereGeometry(1, 16, 12);
  palm.scale(0.041, 0.019, 0.05);
  palm.translate(0, 0.014, 0.036);
  const parts = [piece(palm, tone, 0.62)];
  for (let i = 0; i < 4; i += 1) {
    const x = (i - 1.5) * 0.0195,
      l = [0.9, 1.05, 1, 0.82][side ? i : 3 - i]!;
    parts.push(
      piece(
        tube(
          [
            [x, 0.015, 0.012],
            [x * 1.08, 0.013, -0.028 * l],
            [x * 1.02, -0.008, -0.052 * l],
            [x * 0.92, -0.034, -0.046 * l],
          ],
          0.0098,
          false,
          10,
          8,
        ),
        tone,
        0.62,
      ),
    );
    const tip = new THREE.SphereGeometry(0.0098, 8, 6);
    parts.push(piece(tip, tone, 0.62, 0, [x * 0.92, -0.034, -0.046 * l]));
  }
  const thumb = [
    [-s * 0.024, 0.01, 0.05],
    [-s * 0.046, -0.002, 0.024],
    [-s * 0.042, -0.022, -0.006],
  ] as const;
  parts.push(
    piece(tube(thumb, 0.0115, false, 8, 8), tone, 0.62),
    piece(new THREE.SphereGeometry(0.0115, 8, 6), tone, 0.62, 0, thumb[2]),
    piece(rod([0, 0.016, 0.066], [0, 0.036, 0.13], 0.025, 14), tone, 0.62),
  );
  // Long enough to leave the picture at the bottom, also from the ledge.
  const arm = new THREE.CylinderGeometry(0.075, 0.037, 1.7, 16, 1, true);
  arm.rotateX(Math.PI / 2);
  const cuff = new THREE.CylinderGeometry(0.0395, 0.0395, 0.024, 16);
  cuff.rotateX(Math.PI / 2);
  // It rises towards the elbow.
  for (const g of [arm, cuff]) g.rotateX(-0.15);
  parts.push(
    piece(arm, cloth, 0.85, 0, [0, 0.158, 0.955]),
    piece(cuff, dark, 0.85, 0, [0, 0.033, 0.122]),
  );
  return parts;
}

/** Below the picture, on both sides of the cook. */
const REST: readonly [XYZ, XYZ] = [
  [0.16, 0.82, 0.86],
  [0.74, 0.82, 0.86],
];
const SHOULDER: readonly [XYZ, XYZ] = [
  [0.2, 1.5, 1.35],
  [0.68, 1.5, 1.35],
];

export class Hands {
  readonly root = new THREE.Group();
  readonly moves: Running[] = [];
  private readonly meshes: THREE.Mesh[] = [];
  /** Where a movement began. */
  private readonly from = [new THREE.Vector3(), new THREE.Vector3()] as const;
  private readonly at = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly grip = new THREE.Vector3();

  constructor(
    skin: string,
    sleeve: string,
    paint: THREE.Material,
    /** Somebody asked for less movement. */
    private readonly still = false,
  ) {
    this.root.name = 'own-hands';
    for (const side of [0, 1] as const) {
      const m = new THREE.Mesh(fuse(handParts(skin, sleeve, side)), paint);
      m.position.set(...REST[side]);
      m.visible = false;
      this.meshes.push(m);
      this.root.add(m);
    }
  }

  add(move: Move) {
    // Seconds that all the others still need.
    let rest = 0;
    for (const m of this.moves) rest += (1 - m.t) / m.pace;
    if (rest > HURRY) for (const m of this.moves) m.pace *= rest / HURRY;
    const seconds = this.still ? HURRY : MOVES[move.kind];
    this.moves.push({ ...move, t: 0, pace: 1 / seconds });
    if (this.moves.length === 1) this.begin();
  }
  private begin() {
    for (const s of [0, 1] as const)
      this.from[s].copy(this.meshes[s]!.position);
  }

  update(dt: number) {
    let left = dt;
    while (this.moves.length && left > 0) {
      const m = this.moves[0]!,
        need = (1 - m.t) / m.pace,
        use = Math.min(left, need);
      left -= use;
      m.t = use === need ? 1 : m.t + use * m.pace;
      this.pose(m);
      if (m.t < 1) break;
      this.moves.shift();
      m.done?.();
      this.begin();
    }
    const now = this.moves[0];
    for (const s of [0, 1] as const)
      if (!now || (now.hand !== s && !now.other)) this.home(s, dt);
  }
  /** Everything that was begun is done at once. */
  finish() {
    for (const m of this.moves.splice(0)) {
      m.t = 1;
      this.pose(m);
      m.done?.();
    }
  }

  private pose(m: Running) {
    const reach = m.reach ?? 0.2;
    const u = Math.min(1, Math.max(0, (m.t - reach) / (1 - reach)));
    along(m.way, u, this.at);
    m.each?.(u, this.at);
    if (typeof m.grip === 'function') m.grip(u, this.grip);
    else this.grip.set(...m.grip);
    const near = ramp(m.t, 0, reach);
    this.place(m.hand, this.to.copy(this.at).add(this.grip), near);
    if (!m.other) return;
    along(m.other.way, u, this.to);
    this.to.add(this.grip.set(...m.other.grip));
    this.place(m.hand ? 0 : 1, this.to, near);
  }
  private place(s: 0 | 1, to: THREE.Vector3, near: number) {
    const mesh = this.meshes[s]!;
    mesh.visible = true;
    mesh.position.lerpVectors(this.from[s], to, near);
    this.aim(s);
  }
  /** The arm points to the shoulder. */
  private aim(s: 0 | 1) {
    const mesh = this.meshes[s]!,
      [x, , z] = SHOULDER[s];
    mesh.rotation.y = Math.atan2(x - mesh.position.x, z - mesh.position.z);
  }
  private home(s: 0 | 1, dt: number) {
    const mesh = this.meshes[s]!;
    if (!mesh.visible) return;
    this.to.set(...REST[s]);
    mesh.position.lerp(this.to, this.still ? 1 : 1 - Math.exp(-dt * 11));
    this.aim(s);
    if (mesh.position.distanceTo(this.to) < 0.06) {
      mesh.position.copy(this.to);
      mesh.visible = false;
    }
  }

  dispose() {
    this.moves.length = 0;
    for (const m of this.meshes) m.geometry.dispose();
    this.root.removeFromParent();
  }
}
