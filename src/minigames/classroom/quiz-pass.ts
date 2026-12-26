import {
  BoxGeometry,
  CanvasTexture,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { rng } from '../../systems/npc';
import { TALL, WIDE } from './quiz-paper';
import type { Seat } from './room';
import type { ClassStage } from './stage';

// Papers go along the rows from hand to hand: the teacher gives a bundle to the
// chair at the aisle, everybody takes one and passes the rest on. At the end
// the same way back. The rules say who has the bundle; the meshes follow.

/** From one chair to the next (s). */
export const HOP = 0.62;

/** One bundle on its way along one side of one row. */
export interface Bundle {
  /** From the aisle outwards. */
  seats: readonly Seat[];
  row: number;
  /** 0: with the teacher, 1: at the first chair … */
  at: number;
  /** Waits here until somebody lets it go on (the player's chair). */
  hold: number | undefined;
  on: boolean;
}

/** Splits every row at the aisle where the teacher walks. */
export function bundlesOf(seats: readonly Seat[], aisle: number): Bundle[] {
  const out: Bundle[] = [];
  for (const row of [...new Set(seats.map((s) => s.row))].sort((a, b) => a - b))
    for (const side of [-1, 1]) {
      const list = seats
        .filter((s) => s.row === row && Math.sign(s.x - aisle || 1) === side)
        .sort((a, b) => side * (a.x - b.x));
      if (list.length)
        out.push({ seats: list, row, at: 0, hold: undefined, on: false });
    }
  return out;
}

/** Moves a bundle outwards (1) or back (−1). Returns the chair it just reached. */
export function pass(b: Bundle, dt: number, way: 1 | -1): number | undefined {
  if (!b.on) return undefined;
  const before = Math.floor(b.at + 1e-6);
  const end = way > 0 ? b.seats.length : 0;
  let next = b.at + (way * dt) / HOP;
  if (
    b.hold !== undefined &&
    way * (next - b.hold) >= 0 &&
    way * (b.at - b.hold) <= 0
  )
    next = b.hold;
  b.at = way > 0 ? Math.min(end, next) : Math.max(end, next);
  if (b.at === end) b.on = false;
  const now = Math.floor(b.at + 1e-6);
  return now === before ? undefined : way > 0 ? now : before;
}
export const waits = (b: Bundle) => b.hold !== undefined && b.at === b.hold;

/** Height of a sheet in a bundle, thicker than real so that one sees it (m). */
const SHEET = 0.0012;

const spot = new Vector3(),
  turn = new Quaternion(),
  size = new Vector3(),
  place = new Matrix4(),
  UP = new Vector3(0, 1, 0);

export class Papers {
  /** One sheet on every desk that has one. */
  private readonly sheets: InstancedMesh | undefined;
  private readonly stacks: InstancedMesh | undefined;
  private readonly flat: BoxGeometry | undefined;
  private readonly has = new Set<string>();
  private readonly every: readonly Seat[];
  readonly bundles: Bundle[];

  constructor(
    stage: ClassStage,
    /** The chairs whose sheet is drawn here; the player's own is not. */
    seats: readonly Seat[],
    private readonly own: Seat,
    aisle: number,
    private readonly top: number,
  ) {
    this.every = seats;
    this.bundles = bundlesOf([...seats, own], aisle);
    if (typeof document === 'undefined') return;
    const white = stage.own(
      new MeshStandardMaterial({ map: far(stage), roughness: 0.94 }),
    );
    const box = stage.own(new BoxGeometry(WIDE, 1, TALL));
    this.flat = stage.own(
      new BoxGeometry(WIDE, 0.0014, TALL).translate(0, 0.002, 0),
    );
    this.sheets = new InstancedMesh(box, white, seats.length);
    this.stacks = new InstancedMesh(box, white, this.bundles.length + 1);
    for (const m of [this.sheets, this.stacks]) {
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = m === this.stacks;
      m.receiveShadow = true;
      stage.own(m);
      stage.frame.add(m);
    }
  }

  give(seat: Seat) {
    if (seat !== this.own) this.has.add(seat.id);
    this.lay();
  }
  take(seat: Seat) {
    this.has.delete(seat.id);
    this.lay();
  }
  /** During the quiz the class writes on sheets of its own (surprise.ts). */
  show(on: boolean) {
    if (this.sheets) this.sheets.visible = on;
  }

  private lay() {
    const { sheets } = this;
    if (!sheets) return;
    let n = 0;
    for (const s of this.every) {
      if (!this.has.has(s.id)) continue;
      const slant = ((s.col * 7 + s.row * 3) % 5) * 0.05 - 0.1;
      place.compose(
        spot.set(s.x, this.top + 0.004, s.z - 0.5),
        turn.setFromAxisAngle(UP, slant),
        size.set(1, 0.0012, 1),
      );
      sheets.setMatrixAt(n, place);
      n += 1;
    }
    sheets.count = n;
    sheets.instanceMatrix.needsUpdate = true;
  }

  /**
   * Where a bundle is: over the desks, higher between two people.
   * `from`: the teacher's hands.
   */
  where(b: Bundle, from: Vector3, out: Vector3): Vector3 {
    const i = Math.min(b.seats.length, Math.floor(b.at)),
      k = b.at - i;
    const ease = k * k * (3 - 2 * k);
    const here = i ? b.seats[i - 1]! : undefined,
      next = b.seats[i];
    // On its way it lies between the two, not on somebody's own paper.
    const side = Math.sign((b.seats[0]?.x ?? 0) - from.x) || 1;
    if (here) out.set(here.x + side * 0.24, this.top + 0.03, here.z - 0.42);
    else out.copy(from);
    if (next && k > 0) {
      const x = next.x + side * 0.24,
        z = next.z - 0.42;
      out.set(
        out.x + (x - out.x) * ease,
        out.y + (this.top + 0.03 - out.y) * ease + Math.sin(k * Math.PI) * 0.12,
        out.z + (z - out.z) * ease,
      );
    }
    return out;
  }

  /**
   * All bundles that are on their way, and the one in the teacher's hand.
   * `back`: they get thicker on the way to the aisle.
   */
  draw(from: Vector3, hand: Vector3 | undefined, yaw: number, back: boolean) {
    const { stacks } = this;
    if (!stacks) return;
    let n = 0,
      thick = 0.004;
    for (const b of this.bundles) {
      if (b.at <= 0.001) {
        thick += b.seats.length * SHEET;
        continue;
      }
      if (back && b.at >= b.seats.length) continue;
      // Whoever has it now has not taken theirs yet.
      const left = b.seats.length - b.at + Number(!back && waits(b));
      if (left < 0.35) continue;
      this.where(b, from, spot);
      // Slightly crooked, never upside down.
      place.compose(
        spot,
        turn.setFromAxisAngle(UP, Math.sin(b.row * 2 + b.at) * 0.12),
        size.set(1, 0.003 + left * SHEET, 1),
      );
      stacks.setMatrixAt(n, place);
      n += 1;
    }
    if (hand && thick > 0.0045) {
      place.compose(
        spot.copy(hand),
        turn.setFromAxisAngle(UP, yaw),
        size.set(1, thick, 1),
      );
      stacks.setMatrixAt(n, place);
      n += 1;
    }
    stacks.count = n;
    stacks.instanceMatrix.needsUpdate = true;
  }

  /** Makes a quiz paper out of a thing that somebody writes in. */
  dress(book: Mesh) {
    if (!this.sheets || !this.flat || book.geometry === this.flat) return;
    book.geometry = this.flat;
    book.material = this.sheets.material;
  }
}

/** A printed page from far: grey lines and small boxes. */
function far(stage: ClassStage) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 181;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f7f5ee';
  g.fillRect(0, 0, 128, 181);
  const r = rng(3);
  g.fillStyle = '#5b5a63';
  g.fillRect(8, 7, 34, 4);
  for (let i = 0; i < 5; i += 1) {
    const y = 24 + i * 31;
    g.fillStyle = '#6b6a73';
    g.fillRect(12, y, 60 + r() * 40, 2.4);
    g.fillStyle = '#8c8b94';
    for (let k = 0; k < 4; k += 1) {
      const x = 14 + (k % 2) * 56,
        yy = y + 9 + Math.floor(k / 2) * 7;
      g.fillRect(x, yy, 4, 4);
      g.fillRect(x + 7, yy + 1, 18 + r() * 16, 2);
    }
  }
  const map = stage.own(new CanvasTexture(c));
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}
