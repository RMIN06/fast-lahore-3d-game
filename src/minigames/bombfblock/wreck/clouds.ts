import type { Plan } from './cut';
import type { Hit } from './fall';
import { BIG, CORNERS, LATE } from './fall';
import { dice } from './solid';

// Where and when dust begins and where it goes, in the coordinates of the
// block. Every ball of dust has a way that can be worked out for any moment,
// so the film of the fall may run slowly, stop or begin again.

export interface Puff {
  at: readonly [number, number, number];
  /** First speed (m/s); the air brakes it. */
  v: readonly [number, number, number];
  drag: number;
  /** Warm air carries it up (m/s at first). */
  rise: number;
  begin: number;
  life: number;
  /** How fast it swells (1/s). */
  swell: number;
  small: number;
  big: number;
  thick: number;
  /** 0 dark smoke .. 1 pale dust. */
  pale: number;
  /** Glows for a moment. */
  hot: number;
  spin: number;
  turn: number;
  cell: number;
}

export function makeClouds(plan: Plan, hits: readonly Hit[]): Puff[] {
  const r = dice(1234),
    out: Puff[] = [];
  const [x0, x1, z0, z1] = plan.room;
  const mx = (x0 + x1) / 2,
    mz = (z0 + z1) / 2,
    wide = x1 - x0,
    deep = z1 - z0;
  const span = (a: number, b: number) => a + (b - a) * r();
  const add = (
    p: Partial<Puff> & Pick<Puff, 'at' | 'v' | 'begin' | 'life' | 'small' | 'big'>,
  ) =>
    out.push({
      drag: 1.2,
      swell: 1.1,
      rise: 0.2,
      thick: 0.85,
      pale: 0.8,
      hot: 0,
      spin: span(-0.35, 0.35),
      turn: r() * Math.PI * 2,
      cell: Math.floor(r() * 16),
      ...p,
    });
  /** A point on the outline and the way out. */
  const rim = (s: number): [number, number, number, number] => {
    let d = (((s % 1) + 1) % 1) * 2 * (wide + deep);
    if (d < wide) return [x0 + d, z0, 0, -1];
    d -= wide;
    if (d < deep) return [x1, z0 + d, 1, 0];
    d -= deep;
    if (d < wide) return [x1 - d, z1, 0, 1];
    return [x0, z1 - (d - wide), -1, 0];
  };

  // The four corners: a flash, a fast grey burst, then a small mushroom.
  const corners = [
    [x1, z0],
    [x0, z0],
    [x0, z1],
    [x1, z1],
  ] as const;
  corners.forEach(([x, z], k) => {
    const t = CORNERS[k]!,
      sx = Math.sign(x - mx),
      sz = Math.sign(z - mz);
    for (let i = 0; i < 5; i += 1)
      add({
        at: [x + sx * 0.5, 2.6 + r(), z + sz * 0.5],
        v: [sx * span(1, 7), span(0, 5), sz * span(1, 7)],
        drag: 4,
        begin: t + i * 0.012,
        life: span(0.5, 0.9),
        small: 1.6,
        big: span(5.5, 7.5),
        swell: 7,
        hot: 1,
        pale: 0.3,
      });
    for (let i = 0; i < 17; i += 1) {
      const a = span(-1.1, 1.1) + Math.atan2(sz, sx),
        v = span(9, 27);
      add({
        at: [x, span(1.4, 4), z],
        v: [Math.cos(a) * v, span(0.5, 9), Math.sin(a) * v],
        drag: span(1.9, 2.8),
        rise: span(0.1, 0.9),
        begin: t + r() * 0.12,
        life: span(5, 11),
        small: span(1.4, 2.6),
        big: span(7, 12),
        swell: 1.8,
        pale: span(0.35, 0.8),
        thick: 0.8,
      });
    }
  });

  // The big one: from every window of the ground floor at once, from the middle outwards.
  for (let i = 0; i < 90; i += 1) {
    const [x, z, nx, nz] = rim((i + r() * 0.8) / 90),
      v = span(12, 30);
    const t = BIG + Math.abs(x - mx) / 60 + r() * 0.08;
    add({
      at: [x + nx, span(1.8, 4.2), z + nz],
      v: [
        nx * v + span(-3, 3),
        span(-0.5, 3),
        nz * v + span(-3, 3),
      ],
      drag: span(1.7, 2.6),
      rise: span(0, 0.6),
      begin: t,
      life: span(5, 9),
      small: span(1.4, 2.6),
      big: span(7, 11.5),
      swell: 2.1,
      pale: span(0.4, 0.85),
      thick: 0.85,
      hot: i % 4 === 0 ? 0.9 : 0,
    });
  }
  // Every storey presses its air out of the windows as it folds.
  for (let s = 1; s < plan.levels.length - 1; s += 1)
    for (let i = 0; i < 20; i += 1) {
      const [x, z, nx, nz] = rim((i + r()) / 20),
        v = span(5, 12);
      add({
        at: [x + nx * 0.4, plan.levels[s]! + 1 - s * 0.6, z + nz * 0.4],
        v: [nx * v, span(-3, 0.5), nz * v],
        drag: 1.5,
        begin: BIG + 0.55 + s * 0.28 + Math.abs(x - mx) / 42 + r() * 0.3,
        life: span(4.5, 8),
        small: 2,
        big: span(7.5, 12),
        swell: 1.5,
        pale: span(0.7, 1),
        thick: 0.75,
      });
    }
  // The wave along the ground: a wall of dust that rolls out on all sides, the
  // front together, behind it slower and higher ones that close the gaps.
  for (let ring = 0; ring < 5; ring += 1) {
    const n = ring ? 40 : 56;
    for (let i = 0; i < n; i += 1) {
      const [x, z, nx, nz] = rim((i + r()) / n);
      // Round the corners the ways spread like a fan.
      const ox = nx + (0.75 * (x - mx)) / (wide / 2),
        oz = nz + (0.75 * (z - mz)) / (deep / 2),
        l = Math.hypot(ox, oz) || 1,
        v = [20, 17, 13, 9, 5][ring]! * span(0.88, 1.1);
      add({
        at: [x + nx * 1.5, span(1, 3) + (ring % 2) * span(1, 5), z + nz * 1.5],
        v: [(ox / l) * v, span(0, 1.4), (oz / l) * v],
        drag: 0.27 + ring * 0.02 + span(0, 0.05),
        rise: span(0.12, 0.6) + ring * 0.06,
        begin: BIG + 1 + ring * 0.32 + r() * 0.45 + Math.abs(x - mx) / 60,
        life: span(13, 22) - ring,
        small: span(3.4, 5),
        big: span(17, 25),
        swell: 0.42,
        pale: span(0.75, 1),
        thick: 0.92 - ring * 0.05,
        spin: span(-0.22, 0.22),
      });
    }
  }
  // The column over the ruins.
  for (let i = 0; i < 64; i += 1) {
    const s = i / 64;
    add({
      at: [
        mx + (r() - 0.5) * wide * 0.95,
        span(3, 13) * (1 - s * 0.4),
        mz + (r() - 0.5) * deep * 0.9,
      ],
      v: [span(-3, 3), span(1.5, 5), span(-3, 3)],
      drag: 0.5,
      rise: span(0.9, 2.7),
      begin: BIG + 0.9 + s * 3.4,
      life: span(12, 22),
      small: span(5, 8),
      big: span(18, 29),
      swell: 0.4,
      pale: span(0.7, 1),
      thick: 0.8,
      spin: span(-0.15, 0.15),
    });
  }
  // Every heavy piece that hits the ground.
  for (const h of hits.filter((q) => q.y < 9).slice(0, 110)) {
    if (r() > 0.55 && h.t < LATE - 1) continue;
    const a = r() * Math.PI * 2;
    add({
      at: [h.x, Math.max(0.6, h.y - 0.5), h.z],
      v: [Math.cos(a) * 4, span(0.5, 2.5), Math.sin(a) * 4],
      drag: 1.6,
      begin: h.t,
      life: span(3, 7),
      small: 1.2,
      big: span(4.5, 8.5),
      pale: 0.95,
      thick: 0.65,
    });
  }
  // The last pillar comes down towards the people.
  for (let i = 0; i < 16; i += 1)
    add({
      at: [mx - 6 + span(-6, 6), span(0.6, 2), z0 - span(1, 7)],
      v: [span(-7, 7), span(0, 2), -span(2, 11)],
      drag: 0.9,
      begin: LATE + 1.35 + r() * 0.5,
      life: span(5, 10),
      small: 1.6,
      big: span(7, 11),
      pale: 1,
      thick: 0.7,
    });
  // What hangs in the air for minutes.
  for (let i = 0; i < 22; i += 1)
    add({
      at: [
        mx + (r() - 0.5) * wide * 1.7,
        span(2, 7),
        mz + (r() - 0.5) * deep * 2.2,
      ],
      v: [span(-1, 1), 0, span(-1, 1)],
      drag: 0.1,
      rise: 0.15,
      begin: BIG + 8 + r() * 5,
      life: span(28, 55),
      small: 14,
      big: 26,
      swell: 0.2,
      pale: 1,
      thick: 0.2,
    });
  return out.sort((a, b) => a.begin - b.begin);
}

/** Writes place, size, turn, thickness and heat of one ball at `t`; false: not there. */
export function puffAt(p: Puff, t: number, out: Float32Array, o: number): boolean {
  const a = t - p.begin;
  if (a < 0 || a > p.life) return false;
  const s = a / p.life,
    way = (1 - Math.exp(-p.drag * a)) / p.drag,
    up = (p.rise * (1 - Math.exp(-0.22 * a))) / 0.22;
  // Quick at first, then slower and slower.
  const size =
    p.small + (p.big - p.small) * (1 - Math.exp(-p.swell * a)) * (0.8 + 0.3 * s);
  out[o] = p.at[0] + p.v[0] * way;
  out[o + 1] = Math.max(size * 0.36, p.at[1] + p.v[1] * way + up);
  out[o + 2] = p.at[2] + p.v[2] * way;
  out[o + 3] = size;
  out[o + 4] = p.turn + p.spin * p.life * 0.4 * (1 - Math.exp(-2.5 * s));
  out[o + 5] = p.cell;
  const come = Math.min(1, a / (p.hot ? 0.03 : 0.16)),
    go = 1 - s * s * (3 - 2 * s);
  out[o + 6] = p.thick * come * Math.sqrt(go);
  out[o + 7] = p.hot * Math.max(0, 1 - a / 0.2);
  out[o + 8] = p.pale;
  // It frays as it gets old.
  out[o + 9] = 0.55 * s;
  return true;
}
