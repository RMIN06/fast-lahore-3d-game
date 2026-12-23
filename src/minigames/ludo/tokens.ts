import * as THREE from 'three';
import type { Hands, Movable } from '../board/motion';
import type { TableLight } from '../board/light';
import { plasticMaterial } from '../board/materials';
import { arc, curve, Mesh } from '../board/mesh';
import { hitUpright } from '../board/seat';
import { CELL, cellPoint } from './board';
import { INK } from './print';
import { cellOf, COLORS, HOME, homeSpot, YARD, yardSpot } from './rules';
import type { Ludo, Seat } from './rules';

// Sixteen turned plastic tokens. They share cells the way people push them
// together: side by side, never inside each other.

export interface Token extends Movable {
  seat: Seat;
  index: number;
  glow: number;
  wantGlow: number;
}
const R = 7.7;
export const TOKEN = { radius: R / 1000, height: 0.0245 };

function tokenGeometry(): THREE.BufferGeometry {
  const m = new Mesh();
  m.turn(
    [
      [
        [0, 0],
        [R - 0.6, 0],
      ],
      arc(R - 1.3, 1.5, 1.3, -85, 70, 4),
      curve(
        [
          [R - 1.0, 2.7],
          [R - 2.3, 4.2],
          [3.6, 8.5],
          [2.7, 12.6],
          [2.6, 14.6],
        ],
        2,
      ),
      [[2.6, 14.6], ...arc(3.5, 15.5, 0.7, -70, 80, 2), [2.7, 16.2]],
      arc(0, 20.0, 4.5, -56, 90, 7),
    ],
    22,
  );
  return m.build();
}

/** Places for n tokens in one cell (metres from its middle). */
function spread(n: number, i: number): [number, number] {
  if (n === 1) return [0, 0];
  const s = R / 1000 + 0.0002;
  if (n === 2) return [(i * 2 - 1) * s, 0];
  if (n <= 4) return [((i % 2) * 2 - 1) * s, (Math.floor(i / 2) * 2 - 1) * s];
  // Rare crowd on a safe square: closer together.
  const cols = 3,
    rows = Math.ceil(n / cols),
    step = 0.0118;
  return [
    ((i % cols) - 1) * step,
    (Math.floor(i / cols) - (rows - 1) / 2) * step,
  ];
}

export class Tokens {
  readonly mesh: THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshPhysicalMaterial
  >;
  list: Token[] = [];
  private stale = true;

  constructor(
    light: TableLight,
    private readonly hands: Hands,
  ) {
    const geometry = tokenGeometry();
    geometry.setAttribute(
      'piece',
      new THREE.InstancedBufferAttribute(new Float32Array(16 * 4), 4).setUsage(
        THREE.DynamicDrawUsage,
      ),
    );
    this.mesh = new THREE.InstancedMesh(geometry, plasticMaterial(light), 16);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'ludo-tokens';
  }

  setUp(g: Ludo) {
    this.hands.clear();
    this.list = g.seats.flatMap((seat) =>
      g.tokens[seat]!.map((_, index): Token => ({
        seat,
        index,
        at: new THREE.Vector3(),
        turn: 0,
        lean: 0,
        glow: 0,
        wantGlow: 0,
      })),
    );
    for (const t of this.list) t.at.copy(this.spot(g, t.seat, t.index));
    this.stale = true;
  }

  find(seat: Seat, index: number) {
    return this.list.find((t) => t.seat === seat && t.index === index)!;
  }

  /** Where a token stands now, next to the others on its cell. */
  spot(g: Ludo, seat: Seat, index: number): THREE.Vector3 {
    const steps = g.tokens[seat]![index]!;
    if (steps === YARD) return cellPoint(yardSpot(seat, index));
    if (steps === HOME) return cellPoint(homeSpot(seat, index));
    const cell = cellOf(seat, steps);
    const together = this.list.filter((t) => {
      const s = g.tokens[t.seat]![t.index]!;
      if (s === YARD || s === HOME) return false;
      const c = cellOf(t.seat, s);
      return c[0] === cell[0] && c[1] === cell[1];
    });
    const [dx, dz] = spread(
      together.length,
      together.findIndex((t) => t.seat === seat && t.index === index),
    );
    const p = cellPoint(cell);
    p.x += dx;
    p.z += dz;
    return p;
  }

  /** Pushes tokens aside where they share a cell. */
  tidy(g: Ludo, except?: Token) {
    for (const t of this.list) {
      if (t === except) continue;
      const to = this.spot(g, t.seat, t.index);
      if (to.distanceToSquared(t.at) > 1e-8)
        this.hands.carry(t, { to, time: 0.16 });
    }
  }

  touch() {
    this.stale = true;
  }

  private readonly m = new THREE.Matrix4();
  private readonly color = new THREE.Color();

  /** Writes the tokens' places; true when a shadow has changed. */
  update(dt: number, moving: boolean): boolean {
    let glowing = false;
    for (const t of this.list) {
      if (t.glow === t.wantGlow) continue;
      const gap = t.wantGlow - t.glow;
      t.glow =
        Math.abs(gap) < 0.01
          ? t.wantGlow
          : t.glow + gap * (1 - Math.exp(-dt * 14));
      glowing = true;
    }
    const changed = moving || this.stale;
    if (!changed && !glowing) return false;
    this.stale = false;
    const look = this.mesh.geometry.getAttribute(
      'piece',
    ) as THREE.InstancedBufferAttribute;
    this.list.forEach((t, i) => {
      this.mesh.setMatrixAt(i, this.m.makeTranslation(t.at.x, t.at.y, t.at.z));
      this.color.set(INK[COLORS[t.seat]!]);
      look.setXYZW(i, this.color.r, this.color.g, this.color.b, t.glow);
    });
    this.mesh.count = this.list.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    look.needsUpdate = true;
    return changed;
  }

  /** The token the ray meets first, with some grace around it. */
  pick(ray: THREE.Ray): Token | undefined {
    let best = Infinity,
      found: Token | undefined;
    for (const t of this.list) {
      const d = hitUpright(
        ray,
        t.at.x,
        t.at.y,
        t.at.z,
        Math.min(TOKEN.radius * 1.2, CELL / 2),
        TOKEN.height,
      );
      if (d !== undefined && d < best) [best, found] = [d, t];
    }
    return found;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
