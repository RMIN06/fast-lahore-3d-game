import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh } from 'three';
import type { Material } from 'three';
import type { Flight } from './flight';

// Nets that hang, bulge and ripple: points joined by strings, moved in fixed
// steps. A resting net costs nothing.

export interface NetPlan {
  cols: number;
  rows: number;
  /** Joined into a tube (basket net). */
  round?: boolean;
  /** Rest place of a point; also gives picture coordinates in metres. */
  at(c: number, r: number, out: [number, number, number, number, number]): void;
  /** 0 free … 1 fixed (posts, cords). */
  held(c: number, r: number): number;
  /** Pull back to the rest shape (1/s²) and calming (1/s). */
  pull: number;
  calm: number;
  /** How much a stretched string pulls back per pass, 0…1. */
  tight: number;
}

const DT = 1 / 90;

export class Net {
  readonly mesh: Mesh;
  /** Points now, one step ago and at rest. */
  readonly p: Float32Array;
  private readonly before: Float32Array;
  private readonly rest: Float32Array;
  private readonly free: Float32Array;
  private readonly links: Uint16Array;
  private readonly lengths: Float32Array;
  private readonly attribute: BufferAttribute;
  private left = 0;
  private quiet = 0;
  /** Points of the net without the doubled seam of a round one. */
  private readonly count: number;
  private readonly wide: number;

  constructor(
    private readonly plan: NetPlan,
    material: Material,
  ) {
    const { cols, rows, round } = plan;
    const wide = (this.wide = cols + 1);
    this.count = wide * (rows + 1);
    const n = this.count;
    this.p = new Float32Array(n * 3);
    this.free = new Float32Array(n);
    const uv = new Float32Array(n * 2);
    const o: [number, number, number, number, number] = [0, 0, 0, 0, 0];
    for (let r = 0; r <= rows; r += 1)
      for (let c = 0; c <= cols; c += 1) {
        const i = r * wide + c;
        plan.at(c, r, o);
        this.p.set([o[0], o[1], o[2]], i * 3);
        uv.set([o[3], o[4]], i * 2);
        this.free[i] = 1 - plan.held(round ? c % cols : c, r);
      }
    this.before = this.p.slice();
    this.rest = this.p.slice();
    const links: number[] = [];
    for (let r = 0; r <= rows; r += 1)
      for (let c = 0; c <= cols; c += 1) {
        const i = r * wide + c;
        if (c < cols) links.push(i, i + 1);
        if (r < rows && !(round && c === cols)) links.push(i, i + wide);
      }
    this.links = Uint16Array.from(links);
    this.lengths = new Float32Array(links.length / 2);
    for (let k = 0; k < this.lengths.length; k += 1)
      this.lengths[k] = this.gap(links[k * 2]!, links[k * 2 + 1]!);
    const index: number[] = [];
    for (let r = 0; r < rows; r += 1)
      for (let c = 0; c < cols; c += 1) {
        const i = r * wide + c;
        index.push(i, i + wide, i + 1, i + 1, i + wide, i + wide + 1);
      }
    const g = new BufferGeometry();
    this.attribute = new BufferAttribute(this.p, 3).setUsage(DynamicDrawUsage);
    g.setAttribute('position', this.attribute);
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    // Lit by its flat side (see netLook); a normal is only needed to compile.
    const normal = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) normal[i * 3 + 1] = 1;
    g.setAttribute('normal', new BufferAttribute(normal, 3));
    g.setIndex(index);
    g.computeBoundingSphere();
    g.boundingSphere!.radius += 0.6;
    this.mesh = new Mesh(g, material);
    this.mesh.receiveShadow = true;
    this.quiet = 1;
  }

  private gap(i: number, j: number) {
    const p = this.p;
    return Math.hypot(
      p[i * 3]! - p[j * 3]!,
      p[i * 3 + 1]! - p[j * 3 + 1]!,
      p[i * 3 + 2]! - p[j * 3 + 2]!,
    );
  }

  get asleep() {
    return this.quiet > 0.6;
  }
  wake() {
    this.quiet = 0;
  }
  calm() {
    this.p.set(this.rest);
    this.before.set(this.rest);
    this.attribute.needsUpdate = true;
    this.quiet = 1;
  }

  /** Something round passes: points inside `r` are pushed out and along. */
  poke(
    x: number,
    y: number,
    z: number,
    r: number,
    vx: number,
    vy: number,
    vz: number,
    drag = 0.35,
  ) {
    const { p, free } = this;
    let hit = false;
    for (let i = 0; i < this.count; i += 1) {
      const w = free[i]!;
      if (w === 0) continue;
      const k = i * 3;
      const dx = p[k]! - x,
        dy = p[k + 1]! - y,
        dz = p[k + 2]! - z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= r * r) continue;
      const d = Math.sqrt(d2) || 1e-4,
        out = ((r - d) / d) * 0.6 * w,
        s = drag * DT * w * (1 - d / r);
      p[k] = p[k]! + dx * out + vx * s;
      p[k + 1] = p[k + 1]! + dy * out + vy * s;
      p[k + 2] = p[k + 2]! + dz * out + vz * s;
      hit = true;
    }
    if (hit) this.quiet = 0;
    return hit;
  }

  /** A knock spreading from a point (ball in the cord, post shaking). */
  shake(
    x: number,
    y: number,
    z: number,
    r: number,
    vx: number,
    vy: number,
    vz: number,
  ) {
    const { before, p, free } = this;
    for (let i = 0; i < this.count; i += 1) {
      const k = i * 3;
      const d2 = (p[k]! - x) ** 2 + (p[k + 1]! - y) ** 2 + (p[k + 2]! - z) ** 2;
      if (d2 > r * r) continue;
      const w = free[i]! * (1 - Math.sqrt(d2) / r) * DT;
      before[k] = before[k]! - vx * w;
      before[k + 1] = before[k + 1]! - vy * w;
      before[k + 2] = before[k + 2]! - vz * w;
    }
    this.quiet = 0;
  }

  update(dt: number) {
    if (this.asleep) return;
    this.left = Math.min(this.left + dt, 0.12);
    let moved = false;
    while (this.left >= DT) {
      this.left -= DT;
      this.step();
      moved = true;
    }
    if (moved) this.attribute.needsUpdate = true;
  }

  private step() {
    const { p, before, rest, free, links, lengths, plan } = this;
    const keep = Math.max(0, 1 - plan.calm * DT),
      pull = plan.pull * DT * DT;
    let most = 0;
    for (let i = 0; i < this.count; i += 1) {
      const w = free[i]!;
      if (w === 0) continue;
      for (let k = i * 3; k < i * 3 + 3; k += 1) {
        const now = p[k]!;
        let v = (now - before[k]!) * keep + (rest[k]! - now) * pull;
        if (v > 0.12) v = 0.12;
        else if (v < -0.12) v = -0.12;
        before[k] = now;
        p[k] = now + v * w;
        most = Math.max(most, Math.abs(v), Math.abs(rest[k]! - now) * 0.02);
      }
    }
    for (let pass = 0; pass < 3; pass += 1)
      for (let k = 0; k < lengths.length; k += 1) {
        const i = links[k * 2]! * 3,
          j = links[k * 2 + 1]! * 3;
        const wi = free[i / 3]!,
          wj = free[j / 3]!,
          w = wi + wj;
        if (w === 0) continue;
        const dx = p[j]! - p[i]!,
          dy = p[j + 1]! - p[i + 1]!,
          dz = p[j + 2]! - p[i + 2]!;
        const d = Math.hypot(dx, dy, dz);
        // Strings only pull; they never push.
        if (d <= lengths[k]!) continue;
        const s = ((d - lengths[k]!) / d / w) * plan.tight;
        p[i] = p[i]! + dx * s * wi;
        p[i + 1] = p[i + 1]! + dy * s * wi;
        p[i + 2] = p[i + 2]! + dz * s * wi;
        p[j] = p[j]! - dx * s * wj;
        p[j + 1] = p[j + 1]! - dy * s * wj;
        p[j + 2] = p[j + 2]! - dz * s * wj;
      }
    if (plan.round)
      for (let r = 0; r <= plan.rows; r += 1) {
        // The first and last column are the same string.
        const i = r * this.wide * 3,
          j = i + plan.cols * 3;
        for (let k = 0; k < 3; k += 1) {
          const m = (p[i + k]! + p[j + k]!) / 2;
          p[i + k] = p[j + k] = m;
        }
      }
    this.quiet = most < 0.00025 ? this.quiet + DT : 0;
  }

  dispose() {
    this.mesh.geometry.dispose();
  }
}

/** One flat side of a goal net as the ball feels it: soft, and it holds. */
export interface Sheet {
  /** A point on it, its outward normal, and its size around that point. */
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
}

/**
 * Ball pushing into soft net sheets from inside. Slows it like a net does and
 * returns the deepest push (m).
 */
export function catchBall(ball: Flight, sheets: readonly Sheet[], dt: number) {
  let deep = 0;
  for (let i = 0; i < sheets.length; i += 1) {
    const s = sheets[i]!;
    const d =
      (ball.x - s.x) * s.nx +
      (ball.y - s.y) * s.ny +
      (ball.z - s.z) * s.nz +
      ball.spec.radius;
    if (d <= 0 || d > 1.2) continue;
    deep = Math.max(deep, d);
    const v = ball.vx * s.nx + ball.vy * s.ny + ball.vz * s.nz;
    // Loose string: weak pull that grows, strong braking, hardly any rebound.
    const pull = 70 * d + 420 * d * d;
    const brake = v > 0 ? 9 + 26 * d : 5;
    const a = Math.min((pull + brake * v) * dt, Math.max(0, v) + 1.1);
    ball.vx -= a * s.nx;
    ball.vy -= a * s.ny;
    ball.vz -= a * s.nz;
    const k = Math.max(0, 1 - 2.4 * dt);
    ball.vx *= k;
    ball.vz *= k;
    ball.wx *= k;
    ball.wy *= k;
    ball.wz *= k;
    if (ball.rolling && Math.abs(ball.vy) > 0.2) ball.rolling = false;
  }
  return deep;
}
