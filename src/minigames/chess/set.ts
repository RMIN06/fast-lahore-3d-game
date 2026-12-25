import * as THREE from 'three';
import type { Hands, Movable } from '../board/motion';
import { topple } from '../board/motion';
import type { TableLight } from '../board/light';
import { pieceMaterial } from '../board/materials';
import { hitLevel, hitUpright } from '../board/seat';
import { MAT } from '../board/table';
import { BOARD, ChessBoard, SQUARE, squareCenter } from './board';
import { pieceGeometry, SIZE } from './pieces';
import {
  BLACK,
  colorOf,
  fileOf,
  KING,
  KNIGHT,
  PAWN,
  QUEEN,
  rankOf,
  squareAt,
  typeOf,
  WHITE,
} from './rules';
import type { Color, Position } from './rules';

// The chess set on the table: board, pieces, and the moves the hands make.
// Knows nothing about whose turn it is.

export interface Piece extends Movable {
  type: number;
  side: Color;
  /** Square (0x88), or undefined beside the board. */
  square?: number;
  /** 0..1: glows softly while hovered or chosen. */
  glow: number;
  wantGlow: number;
  seed: number;
  /** Place beside the board once captured. */
  slot?: number;
}

/** How long a captured piece is on its way beside the board (s). */
export const CAPTURE_TIME = 0.62;
const TOP = MAT.thick + BOARD.thick;
const TYPES = [PAWN, KNIGHT, 3, 4, QUEEN, KING];
/** Most pieces of one kind that can be on the table (promotions included). */
const ROOM = 20;

const seconds = (far: number) => 0.42 + far * 0.9;

/** Where a piece stands on a square. */
export const standing = (square: number) => {
  const [x, z] = squareCenter(fileOf(square), rankOf(square));
  return new THREE.Vector3(x, TOP, z);
};

export class ChessSet {
  /** Turned half round when the player has Black. */
  readonly group = new THREE.Group();
  readonly board: ChessBoard;
  pieces: Piece[] = [];
  private readonly meshes = new Map<number, THREE.InstancedMesh>();
  private readonly material: THREE.Material;
  private readonly inverse = new THREE.Matrix4();
  private stale = true;

  constructor(
    light: TableLight,
    private readonly hands: Hands,
    private readonly random: () => number,
  ) {
    this.group.name = 'chess-set';
    this.board = new ChessBoard(light);
    this.board.mesh.position.y = MAT.thick;
    this.group.add(this.board.mesh);
    this.material = pieceMaterial(light);
    for (const type of TYPES) {
      const geometry = pieceGeometry(type);
      const look = new THREE.InstancedBufferAttribute(
        new Float32Array(ROOM * 4),
        4,
      );
      look.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('piece', look);
      const mesh = new THREE.InstancedMesh(geometry, this.material, ROOM);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.name = `chess-${type}`;
      this.meshes.set(type, mesh);
      this.group.add(mesh);
    }
  }

  get casters(): THREE.Mesh[] {
    return [this.board.mesh, ...this.meshes.values()];
  }

  /** Puts the pieces up for a position; the player sits on `side`. */
  setUp(p: Position, side: Color) {
    this.hands.clear();
    this.group.rotation.y = side === WHITE ? 0 : Math.PI;
    this.group.updateMatrixWorld(true);
    this.pieces = [];
    this.board.clearMarks();
    p.board.forEach((code, square) => {
      if (code && !(square & 0x88))
        this.add(typeOf(code), colorOf(code), square);
    });
    this.stale = true;
  }

  private add(type: number, side: Color, square: number): Piece {
    const at = standing(square);
    // Nobody puts pieces exactly in the middle.
    at.x += (this.random() - 0.5) * 0.0024;
    at.z += (this.random() - 0.5) * 0.0024;
    const piece: Piece = {
      type,
      side,
      square,
      at,
      turn: this.facing(type, side, square),
      lean: 0,
      glow: 0,
      wantGlow: 0,
      seed: 0.5 + this.random() * 9,
    };
    this.pieces.push(piece);
    return piece;
  }

  /** Knights look inwards a little, so their heads are seen from the chair. */
  private facing(type: number, side: Color, square: number) {
    const forward = side === WHITE ? Math.PI : 0;
    if (type !== KNIGHT) return forward + (this.random() - 0.5) * 0.5;
    const inward = (fileOf(square) < 4 ? -1 : 1) * (side === WHITE ? 1 : -1);
    return forward + inward * 0.62 + (this.random() - 0.5) * 0.14;
  }

  on(square: number) {
    return this.pieces.find((p) => p.square === square);
  }

  /** Beside the board: captured pieces stand to the right of whoever took them. */
  private beside(p: Piece): THREE.Vector3 {
    const taken = this.pieces.filter(
      (q) =>
        q.side === p.side &&
        q.slot !== undefined &&
        (q.type === PAWN) === (p.type === PAWN),
    );
    const used = new Set(taken.map((q) => q.slot));
    let slot = 0;
    while (used.has(slot)) slot += 1;
    p.slot = slot;
    const hand = p.side === BLACK ? 1 : -1;
    const column =
      p.type === PAWN ? 0.258 : 0.302 + 0.036 * Math.floor(slot / 8);
    return new THREE.Vector3(
      hand * column,
      MAT.thick,
      hand * (0.2 - (slot % 8) * 0.043 - (p.type === PAWN ? 0 : 0.012)),
    );
  }

  /** How long a move between two squares takes (s). */
  secondsTo(a: number, z: number) {
    return seconds(standing(a).distanceTo(standing(z)));
  }

  /** Lifts a piece and sets it down on a square. */
  move(
    p: Piece,
    square: number,
    options: {
      quick?: boolean;
      delay?: number;
      begin?: () => void;
      end?: () => void;
    } = {},
  ) {
    const to = standing(square),
      far = Math.hypot(to.x - p.at.x, to.z - p.at.z);
    p.square = square;
    this.hands.carry(p, {
      to,
      lean: 0,
      // Over the heads of what stands in between; a dragged piece only drops.
      lift: options.quick
        ? 0
        : 0.03 + Math.min(0.045, far * 0.2) + (p.type === KNIGHT ? 0.03 : 0),
      time: options.quick ? 0.13 : seconds(far),
      delay: options.delay ?? 0,
      ...(options.begin ? { begin: options.begin } : {}),
      ...(options.end ? { end: options.end } : {}),
    });
  }

  /** Takes a piece off the board. */
  capture(p: Piece, options: { begin?: () => void; end?: () => void } = {}) {
    p.square = undefined;
    this.hands.carry(p, {
      to: this.beside(p),
      lift: 0.09,
      time: CAPTURE_TIME,
      turn: p.turn + (this.random() - 0.5) * 1.6,
      ...options,
    });
  }

  /** A captured piece comes back (take-back). */
  restore(p: Piece, square: number) {
    p.slot = undefined;
    this.move(p, square);
  }

  /** A pawn becomes another piece, or back. */
  become(p: Piece, type: number) {
    p.type = type;
    if (p.square !== undefined) p.turn = this.facing(type, p.side, p.square);
    this.stale = true;
  }

  /** The king falls: the game is lost. */
  layDown(p: Piece, end?: () => void) {
    this.hands.carry(p, {
      lean: Math.PI / 2 - 0.05,
      time: 0.75,
      delay: 0.35,
      ease: topple,
      ...(end ? { end } : {}),
    });
  }

  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly axis = new THREE.Vector3();
  private readonly spin = new THREE.Quaternion();
  private readonly at = new THREE.Vector3();
  private readonly one = new THREE.Vector3(1, 1, 1);
  private readonly up = new THREE.Vector3(0, 1, 0);

  /** Draw again after moving a piece by hand (dragging). */
  touch() {
    this.stale = true;
  }

  /** Writes the pieces' places; true when a shadow has changed. */
  update(dt: number, moving: boolean): boolean {
    this.board.update(dt);
    let glowing = false;
    for (const p of this.pieces) {
      if (p.glow === p.wantGlow) continue;
      const gap = p.wantGlow - p.glow;
      p.glow =
        Math.abs(gap) < 0.01
          ? p.wantGlow
          : p.glow + gap * (1 - Math.exp(-dt * 14));
      glowing = true;
    }
    if (!moving && !this.stale && !glowing) return false;
    const changed = moving || this.stale;
    this.stale = false;
    for (const [type, mesh] of this.meshes) {
      const look = mesh.geometry.getAttribute(
        'piece',
      ) as THREE.InstancedBufferAttribute;
      let n = 0;
      for (const p of this.pieces) {
        if (p.type !== type) continue;
        this.q.setFromAxisAngle(this.up, p.turn);
        this.at.copy(p.at);
        if (p.lean) {
          // Falls sideways over the edge of its base and comes to rest on it.
          this.axis.set(0, 0, -1);
          this.q.premultiply(this.spin.setFromAxisAngle(this.axis, p.lean));
          const r = SIZE[type]!.radius / 1000;
          this.at.x += r * (1 - Math.cos(p.lean)) * 0.4;
          this.at.y += Math.sin(p.lean) * r;
        }
        mesh.setMatrixAt(n, this.m.compose(this.at, this.q, this.one));
        look.setXYZW(n, p.seed, p.side === BLACK ? 1 : 0, p.glow, 0);
        n += 1;
      }
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.needsUpdate = true;
      look.needsUpdate = true;
    }
    return changed;
  }

  /** A ray from the table's frame into the board's. */
  private local(ray: THREE.Ray) {
    this.group.updateMatrix();
    return ray
      .clone()
      .applyMatrix4(this.inverse.copy(this.group.matrix).invert());
  }

  /** What the mouse points at: pieces from front to back, and the square on the board. */
  pick(tableRay: THREE.Ray): { pieces: Piece[]; square?: number } {
    const ray = this.local(tableRay);
    const hits: [distance: number, piece: Piece][] = [];
    for (const p of this.pieces) {
      if (p.square === undefined || p.lean) continue;
      const { radius, height } = SIZE[p.type]!;
      const t = hitUpright(
        ray,
        p.at.x,
        p.at.y,
        p.at.z,
        (radius * 0.82) / 1000,
        height / 1000,
      );
      if (t !== undefined) hits.push([t, p]);
    }
    const square = this.squareUnder(ray);
    return {
      pieces: hits.sort((a, b) => a[0] - b[0]).map((h) => h[1]),
      ...(square === undefined ? {} : { square }),
    };
  }

  private squareUnder(ray: THREE.Ray): number | undefined {
    const p = hitLevel(ray, TOP);
    if (!p) return undefined;
    const file = Math.floor(p[0] / SQUARE + 4),
      rank = Math.floor(4 - p[1] / SQUARE);
    return file >= 0 && file < 8 && rank >= 0 && rank < 8
      ? squareAt(file, rank)
      : undefined;
  }

  /** Point above the board where a dragged piece hangs. */
  hold(tableRay: THREE.Ray): THREE.Vector3 | undefined {
    const p = hitLevel(this.local(tableRay), TOP + 0.022);
    if (!p) return undefined;
    const limit = 0.34;
    return new THREE.Vector3(
      THREE.MathUtils.clamp(p[0], -limit, limit),
      TOP + 0.022,
      THREE.MathUtils.clamp(p[1], -limit, limit),
    );
  }
  /** Square below a hanging piece. */
  below(at: THREE.Vector3): number | undefined {
    const file = Math.floor(at.x / SQUARE + 4),
      rank = Math.floor(4 - at.z / SQUARE);
    return file >= 0 && file < 8 && rank >= 0 && rank < 8
      ? squareAt(file, rank)
      : undefined;
  }

  dispose() {
    this.group.removeFromParent();
    this.board.dispose();
    for (const mesh of this.meshes.values()) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.material.dispose();
  }
}
