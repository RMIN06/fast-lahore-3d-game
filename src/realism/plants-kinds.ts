import type { PlantKind } from './manifest';
import {
  clamp,
  LEAF,
  layer,
  Mesher,
  mix,
  PETAL,
  SHELL,
  smooth,
  TAU,
  UP,
  v3,
  WHITE,
  WOOD,
  type Look,
  type RGB,
  type Shade,
  type V3,
} from './plants-build';

// The species of the campus, each modelled at real size around (0, 0, 0) with y up.
// `lod` 0 is the close model, 1 the middle one with fewer, larger leaf cards.

/** Cells of the flower tile (art/leaves.py, bloom_sheet). */
const BLOOM = {
  roseRed: 0,
  rosePink: 1,
  orange: 2,
  yellow: 3,
  petunia: 4,
  petuniaPink: 5,
  magenta: 6,
  mossWhite: 7,
  mossYellow: 8,
  mossPink: 9,
  mossRed: 10,
  roseApricot: 11,
};

export interface Species {
  /** Different models; trees get more than one where it shows. */
  variants: number;
  /** Close and middle model are used up to these distances (m); mid 0 = no middle model. */
  near: number;
  mid: number;
  /** Not drawn beyond this distance (m). */
  gone: number;
  /** Random size range when the manifest gives none. */
  size: readonly [number, number];
  /** Height of the crown centre and of its lower edge as a share of the height (for the shadow card). */
  crown: readonly [number, number];
  /** Far picture: directions around the plant and pixels for its larger side. */
  views: number;
  pixels: number;
  /** Set in rows: no random turn or size. */
  module?: boolean;
  /** Boxes keep a real (very cheap) model instead of a far picture, and throw a box shadow [w, h, d]. */
  box?: readonly [number, number, number];
  build: (m: Mesher, lod: number, variant: number) => void;
}

const flat =
  (y0: number, y1: number, low = 0.35): ((p: V3) => number) =>
  (p) =>
    mix(low, 1, smooth(y0, y1, p.y));

/** Light of a leaf mass: rounded over the whole crown, darker inside and below. */
function crownShade(c: V3, r: V3, up = 0.25, core = 0.35): Shade {
  return {
    normal: (p) =>
      v3(
        (p.x - c.x) / r.x,
        (p.y - c.y) / r.y + up,
        (p.z - c.z) / r.z,
      ).normalize(),
    open: (p) => {
      const d = Math.hypot(
        (p.x - c.x) / r.x,
        (p.y - c.y) / r.y,
        (p.z - c.z) / r.z,
      );
      return (
        mix(core, 1, smooth(0.4, 1, d)) *
        mix(0.55, 1, smooth(-0.9, 0.3, (p.y - c.y) / r.y))
      );
    },
  };
}

interface Clump {
  c: V3;
  r: number;
}

/** Spreads leaf clumps evenly over a dome; `lumps` makes the outline uneven. */
function dome(
  m: Mesher,
  n: number,
  c: V3,
  r: V3,
  low: number,
  size: readonly [number, number],
  shell: readonly [number, number] = [0.72, 0.92],
  lumps = 0.12,
): Clump[] {
  const out: Clump[] = [],
    a0 = m.span(0, TAU),
    a1 = m.span(0, TAU);
  for (let i = 0; i < n; i++) {
    let best: V3 | undefined,
      far = -1;
    for (let t = 0; t < 14; t++) {
      const d = m.dir();
      if (d.y < -low) continue;
      const a = Math.atan2(d.z, d.x),
        k =
          m.span(...shell) *
          (1 +
            lumps * Math.sin(a * 3 + a0) +
            lumps * 0.7 * Math.sin(a * 5 + d.y * 4 + a1));
      const p = v3(
        c.x + d.x * r.x * k,
        c.y + d.y * r.y * k,
        c.z + d.z * r.z * k,
      );
      const gap = Math.min(...out.map((o) => o.c.distanceTo(p)), 99);
      if (gap > far) {
        far = gap;
        best = p;
      }
    }
    if (best) out.push({ c: best, r: m.span(...size) });
  }
  return out;
}

interface Foliage {
  look: Look;
  count: number;
  size: readonly [number, number];
  /** Height of a clump against its width. */
  squash?: number;
  /** 1 keeps the tile upright (hanging leaves), 0 turns it freely. */
  hang?: number;
  centre: V3;
  rad: V3;
  /** Spread of clump colour. */
  vary?: number;
  core?: number;
  loose?: number;
}

/** Fills clumps with leaf cards, each clump lit as its own little cushion. */
function foliage(m: Mesher, clumps: Clump[], f: Foliage): void {
  const squash = f.squash ?? 0.8,
    hang = f.hang ?? 0.6,
    whole = crownShade(f.centre, f.rad, 0.2, f.core ?? 0.35),
    tints = clumps.map(() => {
      const k = 1 + m.span(-1, 1) * (f.vary ?? 0.14),
        y = m.span(-0.06, 0.1),
        t = f.look.tint ?? WHITE;
      return [t[0] * k * (1 + y), t[1] * k, t[2] * k * (1 - y)] as RGB;
    });
  for (let i = 0; i < f.count; i++) {
    const n = i % clumps.length,
      { c, r } = clumps[n]!,
      d = m.dir().multiplyScalar(r * m.span(0.35, 0.95));
    d.y *= squash;
    const p = c.clone().add(d),
      out = whole.normal(p),
      g = d
        .clone()
        .normalize()
        .multiplyScalar(0.7)
        .add(out)
        .addScaledVector(m.dir(), 0.75)
        .normalize();
    if (Math.abs(g.y) > 0.92) g.set(g.x + 0.5, g.y * 0.6, g.z).normalize();
    const up = UP.clone()
      .addScaledVector(g, -g.y)
      .normalize()
      .applyAxisAngle(g, m.span(-1, 1) * (1 - hang) * Math.PI);
    const s = m.span(...f.size) / 2,
      top = out.clone().multiplyScalar(0.5).add(UP).normalize();
    m.card(
      p,
      v3().crossVectors(up, g).multiplyScalar(s),
      up.multiplyScalar(s),
      { ...f.look, kind: f.look.kind ?? LEAF, tint: tints[n] },
      {
        normal: (q) =>
          q
            .clone()
            .sub(c)
            .multiplyScalar(0.75 / r)
            .add(whole.normal(q))
            .addScaledVector(UP, 0.15)
            .normalize(),
        open: (q) => {
          const l = q
            .clone()
            .sub(c)
            .multiplyScalar(1 / (r * 1.1));
          return whole.open(q) * mix(0.35, 1, smooth(-0.55, 0.75, l.dot(top)));
        },
      },
    );
  }
}

/** Limbs from the trunk to every clump, forking on the way. */
function limbs(
  m: Mesher,
  trunk: V3[],
  radius: number,
  clumps: Clump[],
  count: number,
  look: Look,
  lod: number,
  open: (p: V3) => number,
): void {
  const groups: Clump[][] = Array.from({ length: count }, () => []),
    a0 = m.span(0, TAU),
    top = trunk[trunk.length - 1]!,
    low = trunk[Math.max(0, trunk.length - 2)]!;
  for (const c of clumps)
    groups[
      Math.floor(
        ((Math.atan2(c.c.z - top.z, c.c.x - top.x) - a0 + TAU * 4) / TAU) *
          count,
      ) % count
    ]!.push(c);
  for (const g of groups) {
    if (!g.length) continue;
    const mean = g
        .reduce((s, c) => s.add(c.c), v3())
        .multiplyScalar(1 / g.length),
      from = low.clone().lerp(top, m.span(0.35, 1));
    const bend = from
        .clone()
        .lerp(mean, 0.45)
        .addScaledVector(UP, m.span(-0.05, 0.18) * from.distanceTo(mean)),
      tip = from.clone().lerp(mean, 0.86),
      r = radius * m.span(0.5, 0.66);
    m.tube(
      [from, from.clone().lerp(bend, 0.55), bend, tip],
      [r, r * 0.8, r * 0.6, r * 0.32],
      lod ? 4 : 6,
      look,
      1,
      0.6,
      open,
    );
    for (const c of g) {
      if (lod && m.rnd() < 0.6) continue;
      const s = bend.clone().lerp(tip, m.span(-0.2, 0.9)),
        mid = s
          .clone()
          .lerp(c.c, 0.55)
          .addScaledVector(m.dir(), c.r * 0.3),
        q = r * 0.34;
      m.tube(
        [s, mid, c.c],
        [q, q * 0.65, q * 0.25],
        lod ? 3 : 4,
        look,
        1,
        0.8,
        open,
      );
    }
  }
}

/** Trunk with a slight lean and root flare. Returns its axis. */
function trunk(
  m: Mesher,
  h: number,
  r: number,
  lean: number,
  look: Look,
  sides: number,
  taper = 0.7,
  around = 2,
): V3[] {
  const a = m.span(0, TAU),
    axis = [0, 0.05, 0.16, 0.5, 1].map((t) =>
      v3(
        Math.cos(a) * lean * t * t * h,
        -0.15 + t * (h + 0.15),
        Math.sin(a) * lean * t * t * h,
      ),
    );
  m.tube(
    axis,
    [r * 1.5, r * 1.18, r, r * mix(1, taper, 0.5), r * taper],
    sides,
    look,
    around,
    0.5,
  );
  return axis;
}

/** Points and directions along a frond that leaves at `elev` and bends down by `droop` radians. */
function midrib(
  from: V3,
  az: number,
  elev: number,
  len: number,
  droop: number,
  segs: number,
): { path: V3[]; dirs: V3[] } {
  const path = [from.clone()],
    dirs: V3[] = [],
    p = from.clone();
  for (let i = 0; i <= segs; i++) {
    const e = elev - droop * (i / segs) ** 1.35,
      d = v3(
        Math.cos(az) * Math.cos(e),
        Math.sin(e),
        Math.sin(az) * Math.cos(e),
      );
    dirs.push(d);
    if (i < segs) path.push(p.addScaledVector(d, len / segs).clone());
  }
  return { path, dirs };
}

/** A pinnate frond. The leaflet tile repeats every `rep` metres. */
function frond(
  m: Mesher,
  from: V3,
  az: number,
  elev: number,
  len: number,
  droop: number,
  wide: number,
  segs: number,
  look: Look,
  o: {
    rep?: number;
    sag?: number;
    plume?: boolean;
    open?: (t: number) => number;
    loose?: boolean;
    bare?: number;
  } = {},
): void {
  const {
      rep = 1,
      sag = 0.35,
      plume = false,
      open = () => 1,
      loose = false,
      bare = 0,
    } = o,
    { path, dirs } = midrib(from, az, elev, len, droop, segs);
  const side = v3(-Math.sin(az), 0, Math.cos(az)),
    twist = m.span(-0.25, 0.25),
    v0 = m.span(0, 1);
  for (const [k, dark] of plume
    ? ([
        [0, 1],
        [1, 0.72],
      ] as const)
    : ([[0, 1]] as const))
    for (const s of [-1, 1]) {
      const rows = path.map((q, i) => {
        const t = i / segs,
          up = v3().crossVectors(side, dirs[i]!).multiplyScalar(-1);
        if (up.y < 0) up.multiplyScalar(-1);
        const w =
            wide *
              smooth(bare - 0.12, bare + 0.22, t) *
              mix(1, 0.12, smooth(0.55, 1, t) ** 1.5) +
            0.012,
          tilt = k ? -0.95 : -sag + twist * s;
        const out = side
          .clone()
          .multiplyScalar(s * Math.cos(tilt))
          .addScaledVector(up, Math.sin(tilt));
        const n = up
          .clone()
          .multiplyScalar(0.8)
          .addScaledVector(side, s * (k ? 0.8 : 0.35))
          .addScaledVector(v3(Math.cos(az), 0, Math.sin(az)), 0.25)
          .normalize();
        const v = v0 + (t * len) / rep,
          o1 = open(t) * dark;
        return [
          { p: q, n, u: 0.004, v, open: o1 * 0.75 },
          { p: q.clone().addScaledVector(out, w), n, u: 0.99, v, open: o1 },
        ];
      });
      m.grid(rows, { ...look, sway: look.sway ?? 0.05 }, loose);
    }
}

/**
 * A foxtail frond: leaflets stand out all round the midrib, like a bottle brush. `rows` flat rows
 * wind a little round it, so none shows as a plane, and the end stays a blunt bushy tail.
 */
function brush(
  m: Mesher,
  from: V3,
  az: number,
  elev: number,
  len: number,
  droop: number,
  wide: number,
  segs: number,
  rows: number,
  look: Look,
  age: number,
): void {
  const { path, dirs } = midrib(from, az, elev, len, droop, segs),
    rep = 0.65,
    side = v3(-Math.sin(az), 0, Math.cos(az)),
    front = v3(Math.cos(az), 0, Math.sin(az)),
    turn = m.span(0, TAU);
  for (let k = 0; k < rows; k++) {
    const v0 = m.span(0, 1);
    m.grid(
      path.map((q, i) => {
        const t = i / segs,
          a = turn + (k / rows) * TAU + 0.6 * t,
          out = side
            .clone()
            .multiplyScalar(Math.cos(a))
            .addScaledVector(v3().crossVectors(side, dirs[i]!), Math.sin(a)),
          w =
            wide * smooth(0.05, 0.28, t) * mix(1, 0.5, smooth(0.72, 1, t)) +
            0.016,
          // The last leaflets point forward past the midrib instead of being cut off square.
          tip = w * smooth(0.6, 1, t);
        // Lit like a round tail: bright on top, dark below and at the midrib.
        const n = out
            .clone()
            .multiplyScalar(0.75)
            .addScaledVector(UP, 0.55)
            .addScaledVector(front, 0.2)
            .normalize(),
          open =
            age *
            mix(0.5, 1, smooth(0, 0.3, t)) *
            mix(0.6, 1, out.y * 0.5 + 0.5),
          v = v0 + (t * len) / rep;
        return [
          { p: q, n, u: 0.004, v, open: open * 0.62 },
          {
            p: q.clone().addScaledVector(out, w).addScaledVector(dirs[i]!, tip),
            n,
            u: 0.99,
            v: v + tip / rep,
            open,
          },
        ];
      }),
      look,
    );
  }
}

/** A stiff fan leaf around `hub`, facing `n`, pointing along `d`. */
function fanLeaf(
  m: Mesher,
  hub: V3,
  d: V3,
  n: V3,
  r: number,
  look: Look,
  open: number,
  droop: number,
  sectors: number,
): void {
  const side = v3().crossVectors(d, n).normalize(),
    row = (k: number) =>
      Array.from({ length: sectors + 1 }, (_, i) => {
        const q = (i / sectors - 0.5) * 4.9,
          a = Math.abs(q / 2.45),
          R = (0.72 - 0.3 * a ** 1.6) * k,
          x = Math.sin(q) * R,
          y = Math.cos(q) * R,
          zig = i % 2 ? 0.03 : -0.03;
        const p = hub
          .clone()
          .addScaledVector(side, (x * r) / 0.68)
          .addScaledVector(d, (y * r) / 0.68)
          .addScaledVector(
            n,
            r * (zig * k - droop * k * k * (0.35 + 0.65 * a)),
          );
        const nn = n
          .clone()
          .addScaledVector(side, Math.sin(q) * 0.45 * k)
          .addScaledVector(d, Math.cos(q) * 0.3 * k)
          .normalize();
        return {
          p,
          n: nn,
          u: clamp(0.5 + x, 0.004, 0.996),
          v: clamp(0.3 + y, 0.004, 0.996),
          open: open * mix(0.7, 1, k),
        };
      });
  m.grid([row(0.03), row(0.55), row(1)], look);
}

/** Leaf cards on the skin of a clipped shape. `at` returns a point and its outward direction. */
function skin(
  m: Mesher,
  n: number,
  size: readonly [number, number],
  look: Look,
  at: () => [V3, V3],
  open: (p: V3) => number,
  tilt = 0.7,
  hang = 0,
): void {
  for (let i = 0; i < n; i++) {
    const [p, out] = at(),
      g = out.clone().addScaledVector(m.dir(), tilt).normalize(),
      s = m.span(...size) / 2;
    const ref = Math.abs(g.y) > 0.9 ? v3(1, 0, 0) : UP,
      up = ref
        .clone()
        .addScaledVector(g, -g.dot(ref))
        .normalize()
        .applyAxisAngle(g, m.span(-1, 1) * (1 - hang) * Math.PI);
    const k = m.span(0.86, 1.16),
      t = look.tint ?? WHITE;
    m.card(
      p,
      v3().crossVectors(up, g).multiplyScalar(s),
      up.multiplyScalar(s),
      {
        ...look,
        kind: LEAF,
        tint: [t[0] * k * m.span(0.96, 1.1), t[1] * k, t[2] * k],
      },
      { normal: () => g.clone().add(out).normalize(), open },
    );
  }
}

/** Curved sword leaves out of one point. */
function rosette(
  m: Mesher,
  at: V3,
  n: number,
  len: number,
  wide: number,
  low: number,
  high: number,
  droop: number,
  look: Look,
  segs = 3,
): void {
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + m.span(-0.2, 0.2),
      e = mix(high, low, (i / n) ** 0.8) + m.span(-0.1, 0.1),
      l = len * m.span(0.8, 1.1),
      path = [at.clone()],
      cell = Math.floor(m.rnd() * 4) / 4;
    for (let k = 0; k < segs; k++) {
      const q = e - droop * ((k + 0.5) / segs) ** 1.5;
      path.push(
        path[k]!.clone().add(
          v3(
            Math.cos(a) * Math.cos(q),
            Math.sin(q),
            Math.sin(a) * Math.cos(q),
          ).multiplyScalar(l / segs),
        ),
      );
    }
    const side = v3(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(wide / 2),
      n0 = v3(Math.cos(a) * 0.5, 0.8, Math.sin(a) * 0.5).normalize();
    m.band(
      path,
      () => side,
      { ...look, kind: SHELL, uv: [cell + 0.012, 0, cell + 0.238, 1] },
      {
        normal: () => n0,
        open: (p) => mix(0.35, 1, smooth(0.05, 0.6, p.distanceTo(at) / len)),
      },
      (k) => k / segs,
      false,
    );
  }
}

const L = (
  name: string,
  tint: RGB = WHITE,
  sway = 0.05,
  kind = LEAF,
): Look => ({ layer: layer(name), tint, sway, kind });
const bark = (tint: RGB = WHITE, tile = 'bark'): Look => ({
  layer: layer(tile),
  tint,
  kind: WOOD,
});

/** Clipped hedge module: a leafy box with loose leaves (tint `loose`) on its skin. */
function hedge(
  m: Mesher,
  lod: number,
  h: number,
  d: number,
  tile: string,
  sprig: string,
  tint: RGB,
  top: RGB,
  loose = tint,
): void {
  const w = 1,
    y0 = 0,
    z = d / 2 - 0.05,
    H = h - 0.04,
    n = lod ? 1 : 4;
  const wob = (x: number, y: number, s: number) =>
    lod
      ? 0
      : 0.028 * Math.sin(x * TAU + s) * Math.sin(y * 7 + s * 2) +
        0.018 * Math.sin(x * TAU * 2 + y * 9 + s);
  const look = L(tile, tint, 0.004, SHELL),
    cap = L(tile, top, 0.004, SHELL),
    open = (y: number) => mix(0.22, 0.95, smooth(0, h * 0.8, y));
  for (const s of [1, -1])
    m.grid(
      Array.from({ length: n + 1 }, (_, j) =>
        Array.from({ length: n + 1 }, (_, i) => {
          const x = (i / n - 0.5) * w,
            y = mix(y0, H, j / n);
          return {
            p: v3(x * s, y, s * (z + wob(i / n, y, s) - (j === 0 ? 0.03 : 0))),
            n: v3(0, 0.18, s).normalize(),
            u: i / n,
            v: y,
            open: open(y),
          };
        }),
      ),
      look,
    );
  const nz = lod ? 1 : 3;
  m.grid(
    Array.from({ length: nz + 1 }, (_, j) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const e = 1 - 2 * (j / nz),
          x = (i / n - 0.5) * w;
        return {
          p: v3(
            x,
            H + (Math.abs(e) < 1 ? wob(i / n, e, 5) * 0.8 : 0),
            e * (z + (Math.abs(e) === 1 ? wob(i / n, H, e) : 0)),
          ),
          n: v3(0, 1, e * 0.25).normalize(),
          u: i / n,
          v: 0.1 + (j / nz) * d,
          open: 1,
        };
      }),
    ),
    cap,
  );
  for (const s of [1, -1])
    m.grid(
      [y0, H].map((y) =>
        [1, -1].map((e) => ({
          p: v3(s * (w / 2 - 0.01), y, -s * e * z),
          n: v3(s, 0.1, 0).normalize(),
          u: (e * d) / 2,
          v: y,
          open: open(y),
        })),
      ),
      look,
    );
  if (lod) return;
  const roof = d / (d + h * 2);
  skin(
    m,
    64,
    [0.17, 0.26],
    L(sprig, loose, 0.012),
    () => {
      const x = m.span(-0.5, 0.5) * w;
      if (m.rnd() < roof)
        return [v3(x, H + m.span(-0.02, 0.02), m.span(-1, 1) * z), UP];
      const s = m.rnd() < 0.5 ? 1 : -1;
      return [
        v3(x, mix(0.05, H, m.rnd() ** 0.85), s * (z + m.span(-0.02, 0.012))),
        v3(0, 0.1, s).normalize(),
      ];
    },
    (p) => open(p.y) * 1.05,
    0.55,
  );
  for (let i = 0; i < 3; i++) {
    const x = m.span(-0.4, 0.4),
      q = m.span(-0.2, 0.2);
    m.tube(
      [v3(x, -0.05, q), v3(x + 0.03, 0.2, q)],
      [0.014, 0.012],
      3,
      bark([0.7, 0.65, 0.6]),
      1,
      1,
      () => 0.5,
    );
  }
}

/** Ball or egg of clipped small leaves. */
function ball(
  m: Mesher,
  c: V3,
  r: V3,
  cards: number,
  tint: RGB,
  size: readonly [number, number] = [0.18, 0.28],
): void {
  const sh = crownShade(c, r, 0.25, 0.5),
    open = (p: V3) => mix(0.3, 1, smooth(-0.95, 0.35, (p.y - c.y) / r.y)),
    rings = 6,
    sides = 10;
  m.grid(
    Array.from({ length: rings + 1 }, (_, i) =>
      Array.from({ length: sides + 1 }, (_, k) => {
        const a = Math.PI * (i / rings - 0.5),
          t = (k / sides) * TAU,
          p = v3(
            c.x + Math.cos(a) * Math.cos(t) * r.x * 0.93,
            c.y + Math.sin(a) * r.y * 0.93,
            c.z - Math.cos(a) * Math.sin(t) * r.z * 0.93,
          );
        return {
          p,
          n: sh.normal(p),
          u: (k / sides) * Math.round(TAU * r.x),
          v: (i / rings) * Math.PI * r.y,
          open: open(p) * 0.85,
        };
      }),
    ),
    L('hedge', tint, 0.006, SHELL),
  );
  skin(
    m,
    cards,
    size,
    L('sprig', tint, 0.014),
    () => {
      const d = m.dir(),
        p = v3(
          c.x + d.x * r.x * 0.95,
          c.y + d.y * r.y * 0.95,
          c.z + d.z * r.z * 0.95,
        );
      return [p, sh.normal(p)];
    },
    open,
    0.55,
  );
}

/** Clipped drum: used for flat-topped heads. */
function drum(
  m: Mesher,
  y0: number,
  y1: number,
  r0: number,
  r1: number,
  cards: number,
  tile: string,
  sprig: string,
  tint: RGB,
  top: RGB,
  o: {
    square?: number;
    size?: readonly [number, number];
    hang?: number;
    tilt?: number;
    /** Above 1 the side stays narrow and opens near the top, like a vase. */
    flare?: number;
  } = {},
): void {
  const {
      square = 0,
      size = [0.17, 0.26],
      hang = 0,
      tilt = 0.55,
      flare = 1,
    } = o,
    round = (a: number) =>
      1 /
      (Math.abs(Math.cos(a)) ** (2 + square * 5) +
        Math.abs(Math.sin(a)) ** (2 + square * 5)) **
        (1 / (2 + square * 5));
  const open = (y: number) =>
      mix(0.3, 1, smooth(y0 - 0.1, mix(y0, y1, 0.8), y)),
    sides = 12,
    at = (a: number, t: number) => mix(r0, r1, t ** flare) * round(a);
  m.grid(
    [0, 0.33, 0.66, 1].map((t) =>
      Array.from({ length: sides + 1 }, (_, k) => {
        const a = (k / sides) * TAU,
          y = mix(y0, y1, t),
          r = at(a, t) * 0.95;
        return {
          p: v3(Math.cos(a) * r, y, -Math.sin(a) * r),
          n: v3(Math.cos(a), 0.12, -Math.sin(a)).normalize(),
          u: (k / sides) * Math.max(1, Math.round(TAU * r1)),
          v: y,
          open: open(y),
        };
      }),
    ),
    L(tile, tint, 0.006, SHELL),
  );
  m.grid(
    [1, 0.01].map((q) =>
      Array.from({ length: sides + 1 }, (_, k) => {
        const a = (k / sides) * TAU,
          r = at(a, 1) * 0.95 * q;
        return {
          p: v3(Math.cos(a) * r, y1, -Math.sin(a) * r),
          n: UP,
          u: Math.cos(a) * r,
          v: Math.sin(a) * r,
          open: 1,
        };
      }),
    ),
    L(tile, top, 0.006, SHELL),
  );
  m.grid(
    [0.01, 1].map((q) =>
      Array.from({ length: sides + 1 }, (_, k) => {
        const a = (k / sides) * TAU,
          r = at(a, 0) * 0.95 * q;
        return {
          p: v3(Math.cos(a) * r, y0, -Math.sin(a) * r),
          n: v3(0, -1, 0),
          u: Math.cos(a) * r,
          v: Math.sin(a) * r,
          open: 0.22,
        };
      }),
    ),
    L(tile, tint, 0.006, SHELL),
  );
  const roof = r1 / (r1 + 2 * (y1 - y0));
  skin(
    m,
    cards,
    size,
    L(sprig, tint, 0.014),
    () => {
      const a = m.span(0, TAU);
      if (m.rnd() < roof) {
        const r = at(a, 1) * Math.sqrt(m.rnd()) * 0.95;
        return [v3(Math.cos(a) * r, y1, -Math.sin(a) * r), UP];
      }
      const t = m.rnd(),
        r = at(a, t) * 0.97;
      return [
        v3(Math.cos(a) * r, mix(y0, y1, t), -Math.sin(a) * r),
        v3(Math.cos(a), 0.15, -Math.sin(a)).normalize(),
      ];
    },
    (p) => open(p.y),
    tilt,
    hang,
  );
  // Hanging sprigs leave the cut edge bare: short tips stand along it.
  if (hang)
    for (let i = 0; i < 40; i++) {
      const a = ((i + m.rnd()) / 40) * TAU,
        q = i % 4 ? 0.95 : m.span(0.3, 0.8),
        r = at(a, 1) * q,
        out = v3(Math.cos(a), 0, -Math.sin(a)),
        h = m.span(0.045, 0.085);
      const up = UP.clone().addScaledVector(out, m.span(-0.3, 0.5)).normalize(),
        side = v3()
          .crossVectors(up, out)
          .normalize()
          .applyAxisAngle(up, m.span(-0.7, 0.7));
      m.card(
        out
          .clone()
          .multiplyScalar(r)
          .setY(y1 + h * 0.35),
        side.multiplyScalar(h),
        up.multiplyScalar(h),
        L(sprig, tint, 0.014),
        { normal: () => out.clone().add(UP).normalize(), open: () => 1 },
      );
    }
}

/** Low round flower plant. */
function mound(
  m: Mesher,
  r: number,
  h: number,
  leaf: Look,
  cards: number,
  size: readonly [number, number],
  blooms: number,
  cells: readonly number[],
  bloom: readonly [number, number],
  lift = 0.02,
): void {
  const c = v3(0, h * 0.35, 0),
    sh = crownShade(c, v3(r, h * 0.7, r), 0.5, 0.45);
  for (let i = 0; i < cards; i++) {
    const a = i * 2.39996,
      q = Math.sqrt((i + 0.5) / cards),
      p = v3(
        Math.cos(a) * r * q * 0.8,
        h * (0.62 - 0.38 * q * q) * m.span(0.7, 1),
        Math.sin(a) * r * q * 0.8,
      ),
      s = m.span(...size) / 2;
    const g = v3(Math.cos(a) * q, 0.55, Math.sin(a) * q)
        .addScaledVector(m.dir(), 0.7)
        .normalize(),
      up = UP.clone().addScaledVector(g, -g.y).normalize();
    m.card(
      p,
      v3().crossVectors(up, g).multiplyScalar(s),
      up.multiplyScalar(s),
      leaf,
      {
        normal: sh.normal,
        open: (k) => sh.open(k) * mix(0.35, 1, smooth(0, h * 0.7, k.y)),
      },
    );
  }
  for (let i = 0; i < blooms; i++) {
    const a = i * 2.39996 + m.span(-0.3, 0.3),
      q = Math.sqrt((i + 0.5) / blooms),
      d = v3(Math.cos(a) * q, mix(1, 0.35, q), Math.sin(a) * q),
      k = m.span(0.85, 1.15);
    m.bloom(
      v3(
        Math.cos(a) * r * q,
        h * (1 - 0.45 * q * q) + lift * m.rnd(),
        Math.sin(a) * r * q,
      ),
      d.addScaledVector(m.dir(), 0.25),
      m.span(...bloom),
      cells[i % cells.length]!,
      [k, k, k],
    );
  }
}

const GOLD: RGB = [1.75, 1.45, 0.9];

export const SPECIES: Record<PlantKind, Species> = {
  // Alstonia: tiers of whorled leaves on a tall dome.
  shade: {
    variants: 2,
    near: 27,
    mid: 64,
    gone: 900,
    size: [0.84, 1.16],
    crown: [0.6, 0.22],
    views: 8,
    pixels: 208,
    build(m, lod, variant) {
      const c = v3(0, 6.7, 0),
        r = v3(4.7, 4.7, 4.7),
        slim = bark([0.85, 0.82, 0.78]),
        axis = trunk(m, 4.2, variant ? 0.17 : 0.2, 0.03, slim, lod ? 6 : 9),
        dark = crownShade(c, r, 0, 0.3);
      // Many of these trees on campus stand on two slim stems.
      if (variant)
        m.tube(
          [
            v3(0.2, -0.15, 0.1),
            v3(0.3, 0.6, 0.16),
            v3(0.42, 2.2, 0.2),
            v3(0.75, 4.6, 0.34),
          ],
          [0.22, 0.15, 0.13, 0.09],
          lod ? 6 : 8,
          slim,
          2,
          0.5,
        );
      const clumps = dome(m, 70, c, r, 0.74, [0.9, 1.25], [0.6, 0.94], 0.08);
      limbs(
        m,
        axis,
        0.25,
        clumps,
        6,
        bark([0.8, 0.77, 0.72]),
        lod,
        (p) => dark.open(p) * 0.8,
      );
      foliage(m, clumps, {
        look: L('whorl', [1.1, 1.08, 1], 0.07),
        count: lod ? 300 : 1120,
        size: lod ? [1.7, 2.2] : [1.05, 1.45],
        squash: 0.52,
        hang: 0.75,
        centre: c,
        rad: r,
        vary: 0.18,
      });
    },
  },
  // Alstonia along the road: the same leaves on a taller bare stem, so the lanterns stand clear below the crown.
  avenue: {
    variants: 2,
    near: 27,
    mid: 64,
    gone: 900,
    size: [0.84, 1.16],
    crown: [0.62, 0.36],
    views: 8,
    pixels: 208,
    build(m, lod, variant) {
      const c = v3(0, 7.7, 0),
        r = v3(4.6, 4.1, 4.6),
        slim = bark([0.85, 0.82, 0.78]),
        axis = trunk(m, 5, variant ? 0.17 : 0.2, 0.02, slim, lod ? 6 : 9),
        dark = crownShade(c, r, 0, 0.3);
      if (variant)
        m.tube(
          [
            v3(0.2, -0.15, 0.1),
            v3(0.3, 0.6, 0.16),
            v3(0.42, 2.6, 0.2),
            v3(0.75, 5.6, 0.34),
          ],
          [0.22, 0.15, 0.13, 0.09],
          lod ? 6 : 8,
          slim,
          2,
          0.5,
        );
      const clumps = dome(m, 70, c, r, 0.42, [0.9, 1.25], [0.6, 0.94], 0.08);
      limbs(
        m,
        axis,
        0.25,
        clumps,
        6,
        bark([0.8, 0.77, 0.72]),
        lod,
        (p) => dark.open(p) * 0.8,
      );
      foliage(m, clumps, {
        look: L('whorl', [1.02, 1.04, 1], 0.07),
        count: lod ? 300 : 1120,
        size: lod ? [1.7, 2.2] : [1.05, 1.45],
        squash: 0.52,
        hang: 0.75,
        centre: c,
        rad: r,
        vary: 0.18,
      });
    },
  },
  // Mango: broad dark dome almost down to head height, long hanging leaves.
  mango: {
    variants: 2,
    near: 27,
    mid: 64,
    gone: 900,
    size: [0.85, 1.15],
    crown: [0.56, 0.18],
    views: 8,
    pixels: 208,
    build(m, lod) {
      const c = v3(0, 4.9, 0),
        r = v3(4.7, 3.7, 4.7),
        axis = trunk(m, 2.7, 0.25, 0.06, bark([0.72, 0.66, 0.6]), lod ? 6 : 9),
        dark = crownShade(c, r, 0, 0.3);
      const clumps = dome(m, 64, c, r, 0.68, [0.9, 1.25], [0.64, 0.95], 0.09);
      limbs(
        m,
        axis,
        0.28,
        clumps,
        5,
        bark([0.7, 0.64, 0.58]),
        lod,
        (p) => dark.open(p) * 0.8,
      );
      foliage(m, clumps, {
        look: L('mango', [1.25, 1.2, 1.1], 0.06),
        count: lod ? 290 : 1080,
        size: lod ? [1.6, 2.1] : [1.0, 1.4],
        squash: 0.75,
        hang: 0.85,
        centre: c,
        rad: r,
        vary: 0.16,
      });
    },
  },
  // Chir pine: slim grey-brown trunk, upswept branches ending in soft, dull olive mops of long needles.
  pine: {
    variants: 2,
    near: 27,
    mid: 62,
    gone: 900,
    size: [0.86, 1.18],
    crown: [0.66, 0.34],
    views: 8,
    pixels: 224,
    build(m, lod, variant) {
      const H = 12.6,
        axis = [
          v3(0, -0.15, 0),
          v3(0, 0.5, 0),
          v3(0.06, 4, 0.04),
          v3(0.12, 8.5, -0.06),
          v3(0.05, H - 0.6, 0.05),
        ];
      m.tube(
        axis,
        [0.23, 0.17, 0.14, 0.1, 0.03],
        lod ? 6 : 9,
        bark([0.58, 0.76, 0.98], 'barkpine'),
        3,
        1.2,
        (p) => mix(1, 0.5, smooth(4, 7, p.y)),
      );
      const c = v3(0, 8.6, 0),
        r = v3(3.4, 4.6, 3.4),
        sh = crownShade(c, r, 0.3, 0.24),
        twig = bark([0.44, 0.58, 0.74], 'barkpine');
      const tuft = (p: V3, d: V3, s: number, k: number) => {
        const a = v3()
            .crossVectors(d, Math.abs(d.y) > 0.9 ? v3(1, 0, 0) : UP)
            .normalize(),
          b = v3().crossVectors(d, a),
          mid = p.clone().addScaledVector(d, s * 0.42),
          h = d.clone().multiplyScalar(-s / 2);
        const shade: Shade = {
          normal: (q) =>
            q
              .clone()
              .sub(mid)
              .multiplyScalar(1.1 / s)
              .add(sh.normal(q))
              .addScaledVector(UP, 0.25)
              .normalize(),
          open: (q) =>
            sh.open(q) * mix(0.4, 1, smooth(-0.4, 0.45, (q.y - mid.y) / s)),
        };
        for (const [x, j] of (lod
          ? [[m.rnd() < 0.35 ? a : b, 1]]
          : [
              [a, 1],
              [b, 0.92],
            ]) as [V3, number][])
          m.card(
            mid,
            x.clone().multiplyScalar(s * 0.52),
            h,
            { ...L('needles', [k * 0.62, k * 0.56, k * 1.2], 0.06) },
            { ...shade, open: (q) => shade.open(q) * j },
          );
      };
      const levels = lod ? 11 : 13;
      for (let i = 0; i < levels; i++) {
        const t = i / (levels - 1),
          y = mix(4.4 + variant * 0.5, H - 0.9, t),
          n = i > levels - 3 ? 4 : 5,
          len =
            3.3 * Math.sin(Math.PI * (0.22 + 0.7 * t)) * m.span(0.85, 1.1) +
            0.3;
        for (let b = 0; b < n; b++) {
          const a = i * 1.1 + (b / n) * TAU + m.span(-0.3, 0.3),
            l = len * m.span(0.72, 1.12),
            d = v3(Math.cos(a), 0, Math.sin(a)),
            rise = m.span(0.05, 0.4) + t * 0.5;
          const at = (q: number) =>
            v3(
              d.x * l * q,
              y - 0.16 * l * Math.sin(q * 2.6) + rise * l * q * q,
              d.z * l * q,
            );
          m.tube(
            [0, 0.4, 0.75, 1].map(at),
            [0.055, 0.042, 0.028, 0.014].map((k) => k * (1.25 - 0.6 * t)),
            lod ? 3 : 4,
            twig,
            1,
            1,
            (p) => sh.open(p) * 0.8,
          );
          const tufts = lod ? 6 : 8 + Math.round(l * 2);
          for (let k = 0; k < tufts; k++) {
            const q = 1 - (k / tufts) * 0.62,
              side = (k % 2 ? 1 : -1) * (k ? m.span(0.2, 0.75) : 0),
              p = at(q).add(
                v3(-d.z * side, m.span(-0.05, 0.25) * (k ? 1 : 0), d.x * side),
              );
            const o = v3(
              d.x - d.z * side,
              m.span(-0.75, 0.35) + t * 0.6,
              d.z + d.x * side,
            ).normalize();
            tuft(
              p,
              o,
              (lod ? 1.7 : 1.12) * m.span(0.85, 1.15),
              m.span(0.82, 1.16),
            );
          }
        }
      }
      for (let k = 0; k < 5; k++)
        tuft(
          v3(0, H - 0.7, 0),
          v3(Math.cos(k * 1.3) * 0.6, 1, Math.sin(k * 1.3) * 0.6).normalize(),
          lod ? 1.2 : 0.8,
          1.1,
        );
    },
  },
  // Mast tree (ashoka): a narrow green column of hanging leaves.
  ashoka: {
    variants: 1,
    near: 25,
    mid: 60,
    gone: 900,
    size: [0.85, 1.12],
    crown: [0.53, 0.06],
    views: 6,
    pixels: 208,
    build(m, lod) {
      const H = 11,
        wide = (t: number) =>
          0.98 *
          smooth(-0.06, 0.12, t) *
          (1 - 0.86 * smooth(0.5, 1.02, t) ** 1.3);
      m.tube(
        [v3(0, -0.1, 0), v3(0, 0.4, 0), v3(0.02, 5, 0), v3(0, H - 0.6, 0)],
        [0.2, 0.14, 0.1, 0.03],
        lod ? 5 : 7,
        bark([0.8, 0.78, 0.74]),
        1,
        0.6,
        (p) => mix(1, 0.35, smooth(0.6, 1.4, p.y)),
      );
      const n = lod ? 190 : 640;
      for (let i = 0; i < n; i++) {
        const t = (i + m.rnd()) / n,
          y = 0.75 + t * (H - 0.9),
          a = i * 2.39996 + m.span(-0.4, 0.4),
          rr = wide(t),
          q = m.span(0.62, 1),
          out = v3(Math.cos(a), 0, Math.sin(a)),
          s = (lod ? 1.5 : 0.85) * m.span(0.85, 1.15) * mix(1, 0.7, t);
        const g = out
            .clone()
            .addScaledVector(UP, m.span(0.1, 0.5))
            .addScaledVector(m.dir(), 0.5)
            .normalize(),
          up = UP.clone().addScaledVector(g, -g.y).normalize(),
          k = m.span(0.82, 1.2),
          lump = 0.75 + 0.25 * Math.sin(y * 5.3 + a * 2);
        const p = out
          .clone()
          .multiplyScalar(rr * q)
          .setY(y);
        m.card(
          p,
          v3()
            .crossVectors(up, g)
            .multiplyScalar(s * 0.45),
          up.multiplyScalar(s * 0.55),
          L('ashoka', [k * 1.15, k * 1.12, k], 0.05),
          {
            normal: (v) =>
              v3(v.x, 0.35 * rr + (v.y - p.y) * 0.5, v.z).normalize(),
            open: (v) =>
              mix(
                0.3,
                1,
                smooth(0.35, 1, Math.hypot(v.x, v.z) / Math.max(rr, 0.1)),
              ) *
              mix(0.5, 1, smooth(-0.5, 0.35, (v.y - p.y) / s)) *
              lump,
          },
        );
      }
    },
  },
  // Royal palm: smooth ringed trunk, green crown shaft, feather fronds.
  palm: {
    variants: 1,
    near: 26,
    mid: 60,
    gone: 900,
    size: [0.75, 1.2],
    crown: [0.78, 0.62],
    views: 6,
    pixels: 208,
    build(m, lod) {
      const T = 4.7,
        sides = lod ? 7 : 12;
      m.lathe(
        [
          [0.3, -0.1],
          [0.27, 0.15],
          [0.2, 0.7],
          [0.19, 1.8],
          [0.2, 3],
          [0.165, T],
        ],
        sides,
        bark([1, 0.98, 0.95], 'ringtrunk'),
        1,
        0.5,
      );
      m.lathe(
        [
          [0.17, T - 0.02],
          [0.175, T + 0.15],
          [0.12, T + 0.9],
          [0.075, T + 1.35],
        ],
        sides,
        { layer: layer('plain'), tint: [0.42, 0.62, 0.22], kind: SHELL },
        1,
        1,
      );
      const n = lod ? 11 : 15,
        look = L('feather', [1.12, 1.12, 1], 0.09, SHELL);
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        frond(
          m,
          v3(0, T + 1.28 - 0.12 * t, 0),
          i * 2.39996,
          mix(1.35, 0.12, t ** 0.85),
          m.span(2.7, 3.2) * mix(0.8, 1, smooth(0, 0.25, t)),
          mix(1.0, 1.55, t),
          0.56,
          lod ? 5 : 9,
          look,
          {
            rep: 0.95,
            sag: 0.45,
            plume: !lod,
            open: (q) => mix(0.55, 1, smooth(0, 0.3, q)) * mix(1, 0.72, t),
          },
        );
      }
      m.tube(
        [v3(0, T + 1.2, 0), v3(0.03, T + 2.1, 0), v3(0.12, T + 2.9, 0.05)],
        [0.03, 0.018, 0.006],
        4,
        {
          layer: layer('plain'),
          tint: [0.55, 0.75, 0.25],
          kind: SHELL,
          sway: 0.05,
        },
      );
    },
  },
  // Foxtail palm: slim ringed grey trunk, pale green crown shaft, a few bushy fronds that hang over.
  foxtail: {
    variants: 1,
    near: 26,
    mid: 60,
    gone: 900,
    size: [0.8, 1.1],
    crown: [0.68, 0.5],
    views: 6,
    pixels: 208,
    build(m, lod) {
      const T = 3.8,
        sides = lod ? 5 : 10,
        n = 9;
      m.lathe(
        [
          [0.19, -0.1],
          [0.17, 0.12],
          [0.135, 0.65],
          [0.12, 1.9],
          [0.1, T],
        ],
        sides,
        bark([0.94, 0.94, 0.92], 'ringtrunk'),
        1,
        1,
      );
      m.lathe(
        [
          [0.104, T - 0.02],
          [0.122, T + 0.14],
          [0.095, T + 0.5],
          [0.05, T + 0.86],
        ],
        sides,
        { layer: layer('plain'), tint: [0.5, 0.65, 0.3], kind: SHELL },
        1,
        1,
      );
      // Same lengths at both levels, so the crown keeps its outline when the model changes.
      const long = Array.from({ length: n }, () => m.span(2.45, 2.9));
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1),
          elev = mix(1.42, -0.35, t ** 0.9);
        brush(
          m,
          v3(0, T + 0.8 - 0.1 * t, 0),
          i * 2.39996,
          elev,
          long[i]!,
          // Young fronds stand up, the others arch over until their ends hang straight down.
          Math.min(mix(0.75, 2.1, smooth(0, 0.45, t)), elev + 1.45),
          lod ? 0.5 : 0.46,
          lod ? 5 : 9,
          lod ? 3 : 6,
          L(
            'feather',
            [mix(1.02, 1.4, t ** 3), mix(1.14, 1.22, t ** 3), 0.9],
            0.08,
            SHELL,
          ),
          mix(1, 0.75, t),
        );
      }
    },
  },
  // Fan palm: silver-green pleated fans, dead brown skirt.
  fanpalm: {
    variants: 1,
    near: 26,
    mid: 60,
    gone: 900,
    size: [0.8, 1.15],
    crown: [0.8, 0.52],
    views: 6,
    pixels: 192,
    build(m, lod) {
      const T = 4.6;
      m.lathe(
        [
          [0.34, -0.1],
          [0.27, 0.25],
          [0.21, 1.2],
          [0.19, 3],
          [0.2, T],
          [0.12, T + 0.45],
        ],
        lod ? 7 : 10,
        bark([0.95, 0.92, 0.9], 'scales'),
        2,
        0.9,
      );
      const n = lod ? 20 : 30,
        head = v3(0, T + 0.3, 0);
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1),
          a = i * 2.39996,
          e = mix(1.4, -0.55, t),
          d = v3(
            Math.cos(a) * Math.cos(e),
            Math.sin(e),
            Math.sin(a) * Math.cos(e),
          ),
          l = m.span(0.95, 1.3),
          hub = head
            .clone()
            .addScaledVector(d, l)
            .addScaledVector(UP, -0.12 * l * (1 - t));
        const side = v3(-Math.sin(a), 0, Math.cos(a)),
          n0 = v3().crossVectors(side, d).normalize();
        if (n0.y < 0) n0.multiplyScalar(-1);
        m.tube(
          [head, head.clone().addScaledVector(d, l * 0.5), hub],
          [0.03, 0.022, 0.016],
          3,
          {
            layer: layer('plain'),
            tint: [0.58, 0.62, 0.44],
            kind: WOOD,
            sway: 0.02,
          },
          1,
          1,
        );
        const k = m.span(0.9, 1.12);
        fanLeaf(
          m,
          hub,
          d.clone().addScaledVector(n0, -0.15).normalize(),
          n0.applyAxisAngle(d, m.span(-0.6, 0.6)),
          m.span(0.85, 1.05),
          {
            layer: layer('fan'),
            tint: [k * 0.9, k * 0.85, k * 1.3], // silver-green, as in the photos of the courtyard
            sway: 0.06,
            kind: SHELL,
          },
          mix(1, 0.62, t),
          0.22 + 0.25 * t,
          lod ? 6 : 10,
        );
      }
      for (let i = 0; i < (lod ? 7 : 12); i++) {
        const a = i * 2.39996 + 1,
          o = v3(Math.cos(a), 0, Math.sin(a)),
          k = m.span(0.7, 1);
        fanLeaf(
          m,
          head
            .clone()
            .addScaledVector(o, 0.3)
            .setY(T - m.span(0.1, 0.8)),
          v3(o.x * 0.18, -1, o.z * 0.18).normalize(),
          o,
          m.span(0.7, 0.95),
          {
            layer: layer('fan'),
            tint: [k * 0.8, k * 0.55, k * 0.46],
            sway: 0.03,
            kind: SHELL,
          },
          0.75,
          0.5,
          6,
        );
      }
    },
  },
  // Cycad: stout scaly foot and a stiff dark rosette.
  cycad: {
    variants: 1,
    near: 22,
    mid: 0,
    gone: 220,
    size: [0.8, 1.25],
    crown: [0.45, 0],
    views: 5,
    pixels: 112,
    build(m) {
      m.lathe(
        [
          [0.24, -0.05],
          [0.25, 0.2],
          [0.21, 0.55],
          [0.1, 0.72],
        ],
        9,
        bark([0.8, 0.74, 0.7], 'scales'),
        2,
        1.4,
      );
      for (let i = 0; i < 40; i++) {
        const t = i / 39;
        frond(
          m,
          v3(0, 0.66, 0),
          i * 2.39996,
          mix(1.35, -0.1, t),
          m.span(1.05, 1.35),
          mix(0.7, 0.95, t),
          0.17,
          5,
          L('feather', [0.72, 0.8, 0.8], 0.02, SHELL),
          {
            rep: 0.5,
            sag: -0.35,
            open: (q) => mix(0.35, 1, smooth(0, 0.4, q)) * mix(1, 0.6, t),
            loose: true,
          },
        );
      }
    },
  },
  // Banana: slim stems, big torn dark green paddles.
  banana: {
    variants: 1,
    near: 24,
    mid: 0,
    gone: 400,
    size: [0.8, 1.2],
    crown: [0.6, 0.2],
    views: 6,
    pixels: 144,
    build(m) {
      for (const [x, z, h, n] of [
        [0, 0, 1.9, 9],
        [0.42, 0.2, 1.2, 7],
        [-0.3, 0.38, 0.8, 6],
      ] as const) {
        m.lathe(
          [
            [0.08, -0.05],
            [0.075, 0.3],
            [0.065, h * 0.7],
            [0.05, h],
          ],
          8,
          { layer: layer('plain'), tint: [0.2, 0.22, 0.09], kind: SHELL },
          1,
          1,
          (y) => mix(0.5, 1, smooth(0, 1, y)),
          v3(x, 0, z),
        );
        for (let i = 0; i < n; i++) {
          const t = i / (n - 1),
            a = i * 2.39996 + x * 9,
            e0 = mix(1.42, 0.55, t),
            len = h * m.span(0.85, 1.05) * mix(0.8, 1, t) + 0.35,
            segs = 6,
            path = [v3(x, h * 0.96, z)],
            droop = mix(0.5, 1.75, t);
          for (let k = 0; k < segs; k++) {
            const e = e0 - droop * ((k + 0.5) / segs) ** 1.4;
            path.push(
              path[k]!.clone().add(
                v3(
                  Math.cos(a) * Math.cos(e),
                  Math.sin(e),
                  Math.sin(a) * Math.cos(e),
                ).multiplyScalar(len / segs),
              ),
            );
          }
          const side = v3(-Math.sin(a), 0, Math.cos(a)),
            w = 0.3 * m.span(0.85, 1.1),
            k0 = m.span(0.85, 1.12);
          m.grid(
            path.map((p, k) =>
              [-1, 0, 1].map((s) => {
                const d = path[Math.min(k + 1, segs)]!.clone()
                    .sub(path[Math.max(k - 1, 0)]!)
                    .normalize(),
                  up = v3().crossVectors(side, d);
                if (up.y < 0) up.multiplyScalar(-1);
                return {
                  p: p
                    .clone()
                    .addScaledVector(side, s * w)
                    .addScaledVector(
                      up,
                      Math.abs(s) * w * mix(0.45, -0.25, k / segs),
                    ),
                  n: up
                    .clone()
                    .multiplyScalar(0.9)
                    .addScaledVector(side, s * 0.35)
                    .normalize(),
                  u: 0.5 + s * 0.496,
                  v: clamp(k / segs, 0.01, 0.99),
                  open: mix(0.45, 1, smooth(0, 0.35, k / segs)),
                };
              }),
            ),
            {
              layer: layer('banana'),
              tint: [k0 * 0.4, k0 * 0.44, k0 * 0.4],
              sway: 0.07,
              kind: SHELL,
            },
          );
        }
      }
    },
  },
  // Lady palm: a dense round clump of canes with finger leaves.
  ladypalm: {
    variants: 1,
    near: 17, // about 300 stand round the central garden; further off its picture is about as sharp as the screen
    mid: 0,
    gone: 260,
    size: [0.8, 1.2],
    crown: [0.5, 0],
    views: 5,
    pixels: 128,
    build(m) {
      const c = v3(0, 0.95, 0),
        r = v3(1.05, 1.05, 1.05),
        sh = crownShade(c, r, 0.4, 0.4);
      for (let i = 0; i < 16; i++) {
        const a = i * 2.39996,
          q = Math.sqrt(i / 16) * 0.4,
          h = m.span(0.8, 1.7) * (1 - q * 0.5);
        m.tube(
          [
            v3(Math.cos(a) * q, -0.05, Math.sin(a) * q),
            v3(Math.cos(a) * q * 1.5, h, Math.sin(a) * q * 1.5),
          ],
          [0.016, 0.013],
          3,
          { layer: layer('plain'), tint: [0.3, 0.32, 0.15], kind: WOOD },
          1,
          1,
          () => 0.4,
        );
      }
      skin(
        m,
        150,
        [0.6, 0.84],
        L('rhapis', [1.05, 1.05, 1], 0.03),
        () => {
          const d = m.dir();
          d.y = Math.abs(d.y) * 1.7 - 0.75;
          d.normalize();
          const p = c
            .clone()
            .add(
              v3(d.x * r.x, d.y * r.y, d.z * r.z).multiplyScalar(
                m.span(0.5, 0.86),
              ),
            );
          return [p, sh.normal(p)];
        },
        (p) => sh.open(p) * flat(0, 1.2)(p),
        0.6,
        0.85,
      );
    },
  },
  // Small spreading tree with feathery leaves and pink heads on top.
  blossom: {
    variants: 1,
    near: 26,
    mid: 60,
    gone: 900,
    size: [0.85, 1.15],
    crown: [0.7, 0.4],
    views: 8,
    pixels: 192,
    build(m, lod) {
      const c = v3(0, 3.1, 0),
        r = v3(3.3, 1.7, 3.3),
        axis = trunk(m, 2.1, 0.11, 0.12, bark([0.95, 0.9, 0.84]), lod ? 5 : 7),
        clumps = dome(m, 40, c, r, 0.12, [0.6, 0.9], [0.45, 0.95], 0.14);
      limbs(m, axis, 0.11, clumps, 5, bark([0.92, 0.86, 0.8]), lod, () => 0.7);
      foliage(m, clumps, {
        look: L('pinnate', [0.72, 0.78, 0.75], 0.07),
        count: lod ? 150 : 500,
        size: lod ? [1.35, 1.7] : [0.8, 1.1],
        squash: 0.45,
        hang: 0.2,
        centre: c,
        rad: r,
        core: 0.45,
      });
      const high = clumps.filter((q) => q.c.y > 3.3);
      for (let i = 0; i < (lod ? 60 : 210); i++) {
        const q = high[i % high.length]!,
          o = m.dir(),
          p = q.c
            .clone()
            .add(
              v3(
                o.x * q.r * 0.85,
                Math.abs(o.y) * q.r * 0.5 + 0.08,
                o.z * q.r * 0.85,
              ),
            ),
          s = (lod ? 0.36 : 0.2) * m.span(0.8, 1.25),
          g = v3(
            o.x + m.span(-0.6, 0.6),
            m.span(0.1, 0.7),
            o.z + m.span(-0.6, 0.6),
          ).normalize(),
          x = v3()
            .crossVectors(g, v3(1, 0, 0.3))
            .normalize();
        m.card(
          p,
          x.multiplyScalar(s),
          v3().crossVectors(x, g).normalize().multiplyScalar(s),
          L('pink', WHITE, 0.07, PETAL),
          { normal: () => g, open: () => 1 },
        );
      }
    },
  },
  hedge: {
    variants: 1,
    near: 15,
    mid: 0,
    gone: 900,
    size: [1, 1],
    crown: [0.5, 0],
    views: 0,
    pixels: 0,
    module: true,
    box: [1, 1.18, 0.74],
    // Dull olive with browner young leaves, as in the photos of the dry months.
    build: (m, lod) =>
      hedge(
        m,
        lod,
        1.2,
        0.8,
        'hedge',
        'sprig',
        lod ? [1.04, 0.79, 0.91] : [0.95, 0.76, 0.9], // from afar there are no loose leaves
        [1.3, 1.04, 1.05],
        [1.22, 0.84, 0.95],
      ),
  },
  redhedge: {
    variants: 1,
    near: 15,
    mid: 0,
    gone: 900,
    size: [1, 1],
    crown: [0.5, 0],
    views: 0,
    pixels: 0,
    module: true,
    box: [1, 0.88, 0.74],
    build(m, lod) {
      hedge(
        m,
        lod,
        0.9,
        0.8,
        'redhedge',
        'redsprig',
        [0.78, 0.92, 1.05],
        [1.05, 1.1, 1.2],
      );
      for (let i = 0; i < (lod ? 3 : 7); i++) {
        const top = i % 3 > 0,
          s = i % 2 ? 1 : -1;
        m.bloom(
          v3(
            m.span(-0.45, 0.45),
            top ? 0.92 : m.span(0.45, 0.8),
            top ? m.span(-0.3, 0.3) : s * 0.41,
          ),
          v3(m.span(-0.4, 0.4), top ? 1 : 0.4, s * 0.8),
          m.span(0.036, 0.05),
          BLOOM.roseRed,
          WHITE,
          0.01,
          true,
        );
      }
    },
  },
  // Clipped column: slim, dense and smooth, flat on top, on a short bare stem.
  column: {
    variants: 1,
    near: 20,
    mid: 0,
    gone: 220,
    size: [0.94, 1.06],
    crown: [0.5, 0],
    views: 4,
    pixels: 112,
    build(m) {
      m.tube(
        [v3(0, -0.05, 0), v3(0, 0.35, 0)],
        [0.05, 0.045],
        5,
        bark([0.7, 0.62, 0.55]),
        1,
        1,
      );
      drum(
        m,
        0.2,
        1.82,
        0.25,
        0.25,
        300,
        'hedge',
        'sprig',
        [0.66, 0.74, 0.72],
        [0.8, 0.86, 0.8],
        { square: 0.5, size: [0.09, 0.14], tilt: 0.3 },
      );
    },
  },
  ball: {
    variants: 1,
    near: 20,
    mid: 0,
    gone: 220,
    size: [0.85, 1.15],
    crown: [0.5, 0],
    views: 4,
    pixels: 96,
    build(m) {
      m.tube(
        [v3(0, -0.05, 0), v3(0, 0.3, 0)],
        [0.05, 0.04],
        5,
        bark([0.7, 0.65, 0.6]),
        1,
        1,
      );
      ball(m, v3(0, 0.72, 0), v3(0.62, 0.6, 0.62), 170, [1.05, 1.05, 1]);
    },
  },
  // Clipped urn: a tall belly, a leafy neck and a flat cap almost as wide as the belly.
  topiary: {
    variants: 1,
    near: 22,
    mid: 0,
    gone: 260,
    size: [0.9, 1.1],
    crown: [0.5, 0],
    views: 4,
    pixels: 128,
    build(m) {
      for (const x of [-0.05, 0.04, 0.01])
        m.tube(
          [v3(x, -0.05, x * 0.7), v3(x * 2.4, 0.5, -x)],
          [0.045, 0.035],
          5,
          bark([0.62, 0.55, 0.5]),
          1,
          1,
          () => 0.8,
        );
      ball(m, v3(0, 1, 0), v3(0.66, 0.78, 0.66), 190, [0.95, 1, 1]);
      drum(
        m,
        1.5,
        2.06,
        0.36,
        0.59,
        130,
        'hedge',
        'sprig',
        [1.05, 1.08, 1],
        [1.7, 1.5, 1],
        { flare: 2.6 },
      );
    },
  },
  // Thin twisted stem with a golden flat-topped head.
  lollipop: {
    variants: 1,
    near: 22,
    mid: 0,
    gone: 260,
    size: [0.88, 1.12],
    crown: [0.72, 0.5],
    views: 4,
    pixels: 112,
    build(m) {
      for (const k of [0, 2.1, 4.2])
        m.tube(
          [0, 0.35, 0.7, 1.05].map((y) =>
            v3(
              Math.cos(k + y * 3) * 0.035 * (1 + y),
              y - 0.03,
              Math.sin(k + y * 3) * 0.035 * (1 + y),
            ),
          ),
          [0.026, 0.022, 0.02, 0.018],
          4,
          bark([0.95, 0.9, 0.82]),
          1,
          1,
        );
      drum(
        m,
        0.92,
        1.58,
        0.2,
        0.42,
        150,
        'hedge',
        'sprig',
        GOLD,
        [2, 1.75, 1.1],
        { size: [0.18, 0.3], tilt: 0.7 },
      );
    },
  },
  // Rose bush: leggy thorny canes, sparse leaves near the top, a few blooms.
  rose: {
    variants: 2,
    near: 17,
    mid: 0,
    gone: 120,
    size: [0.8, 1.2],
    crown: [0.6, 0],
    views: 5,
    pixels: 96,
    build(m, _lod, variant) {
      const cane: Look = {
          layer: layer('plain'),
          tint: [0.13, 0.17, 0.07],
          kind: WOOD,
          sway: 0.02,
        },
        old: Look = { ...cane, tint: [0.15, 0.1, 0.065] },
        tips: V3[] = [],
        c = v3(0, 0.62, 0),
        sh = crownShade(c, v3(0.6, 0.6, 0.6), 0.4, 0.5);
      for (let i = 0; i < 8; i++) {
        const a = i * 2.39996 + m.span(-0.3, 0.3),
          h = m.span(0.72, 1.15),
          o = m.span(0.14, 0.42),
          at = (t: number) =>
            v3(
              Math.cos(a) * (0.05 + o * t ** 0.8),
              h * t - 0.04,
              Math.sin(a) * (0.05 + o * t ** 0.8),
            );
        m.tube(
          [0, 0.35, 0.7, 1].map(at),
          [0.0085, 0.007, 0.0055, 0.004],
          3,
          i % 3 ? cane : old,
          1,
          2,
          flat(0, 0.6, 0.5),
        );
        tips.push(at(1));
        for (let k = 0; k < 3; k++) {
          const s = at(m.span(0.35, 0.9)),
            b = a + m.span(-1.6, 1.6),
            l = m.span(0.12, 0.26),
            e = s
              .clone()
              .add(v3(Math.cos(b) * l * 0.7, l, Math.sin(b) * l * 0.7));
          m.tube([s, e], [0.0045, 0.003], 3, cane, 1, 2);
          tips.push(e);
        }
      }
      for (let i = 0; i < 80; i++) {
        const t = tips[i % tips.length]!,
          o = m.dir(),
          p = t
            .clone()
            .addScaledVector(o, 0.08)
            .addScaledVector(UP, i < 34 ? 0 : -(m.rnd() ** 2) * 0.4),
          g = o.clone().addScaledVector(UP, 0.7).normalize(),
          up = UP.clone()
            .addScaledVector(g, -g.y)
            .normalize()
            .applyAxisAngle(g, m.span(-1.2, 1.2)),
          s = m.span(0.1, 0.15),
          k = m.span(0.85, 1.25);
        m.card(
          p,
          v3().crossVectors(up, g).multiplyScalar(s),
          up.multiplyScalar(s),
          L('rose', [k * 1.1, k * 1.1, k], 0.025),
          {
            normal: (q) => sh.normal(q).add(g).normalize(),
            open: (q) => mix(0.45, 1, smooth(0.15, 0.95, q.y)),
          },
        );
      }
      const cells = variant
        ? [BLOOM.rosePink, BLOOM.rosePink, BLOOM.roseApricot]
        : [BLOOM.roseRed, BLOOM.roseRed, BLOOM.rosePink];
      for (let i = 0; i < 7; i++) {
        const t = tips[(i * 5) % tips.length]!;
        m.bloom(
          t.clone().addScaledVector(UP, 0.03),
          v3(t.x * 1.4, 0.8, t.z * 1.4).addScaledVector(m.dir(), 0.3),
          m.span(0.034, 0.05),
          cells[i % 3]!,
          WHITE,
          0.025,
          true,
        );
      }
    },
  },
  // Dahlias: leafy knee-high stems, wide open flowers held above the leaves.
  dahlia: {
    variants: 2,
    near: 19,
    mid: 0,
    gone: 120,
    size: [0.85, 1.15],
    crown: [0.6, 0],
    views: 4,
    pixels: 96,
    build(m, _lod, variant) {
      const c = v3(0, 0.45, 0),
        sh = crownShade(c, v3(0.45, 0.5, 0.45), 0.4, 0.4),
        stem: Look = {
          layer: layer('plain'),
          tint: [0.12, 0.2, 0.06],
          kind: WOOD,
          sway: 0.02,
        },
        cells = variant
          ? [BLOOM.magenta, BLOOM.mossRed, BLOOM.magenta, BLOOM.mossWhite]
          : [BLOOM.mossYellow, BLOOM.mossYellow, BLOOM.mossWhite];
      for (let i = 0; i < 11; i++) {
        const a = i * 2.39996,
          o = 0.1 + 0.3 * Math.sqrt(i / 11),
          h = m.span(0.72, 1.05) - o * 0.4,
          top = v3(Math.cos(a) * o * 1.25, h, Math.sin(a) * o * 1.25);
        m.tube(
          [v3(Math.cos(a) * o * 0.5, -0.04, Math.sin(a) * o * 0.5), top],
          [0.007, 0.004],
          3,
          stem,
          1,
          1,
          flat(0, 0.6, 0.4),
        );
        if (i % 4 < 3)
          m.bloom(
            top,
            v3(top.x * 1.6, 0.7, top.z * 1.6).addScaledVector(m.dir(), 0.25),
            m.span(0.05, 0.075),
            cells[i % cells.length]!,
            WHITE,
            0.03,
          );
      }
      for (let i = 0; i < 70; i++) {
        const a = m.span(0, TAU),
          y = m.span(0.08, 0.78),
          o = 0.4 * Math.sqrt(m.rnd()) * mix(1.1, 0.75, y),
          g = v3(Math.cos(a), m.span(0.5, 1.4), Math.sin(a)).normalize(),
          up = UP.clone()
            .addScaledVector(g, -g.y)
            .normalize()
            .applyAxisAngle(g, m.span(-1.4, 1.4)),
          s = m.span(0.12, 0.18),
          k = m.span(0.6, 0.95);
        m.card(
          v3(Math.cos(a) * o, y, Math.sin(a) * o),
          v3().crossVectors(up, g).multiplyScalar(s),
          up.multiplyScalar(s),
          L('rose', [k * 0.8, k, k * 0.75], 0.02),
          { normal: (q) => sh.normal(q).add(g).normalize(), open: sh.open },
        );
      }
    },
  },
  // Young gulmohar: thin leaning stems under a flat, feathery umbrella.
  umbrella: {
    variants: 1,
    near: 26,
    mid: 60,
    gone: 900,
    size: [0.9, 1.1],
    crown: [0.85, 0.66],
    views: 8,
    pixels: 176,
    build(m, lod) {
      const c = v3(0, 2.35, 0),
        r = v3(2.3, 0.5, 2.3),
        wood = bark([0.62, 0.56, 0.5]),
        clumps: Clump[] = [];
      for (let i = 0; i < 26; i++) {
        const a = i * 2.39996,
          o = 2.1 * Math.sqrt((i + 0.4) / 26);
        clumps.push({
          c: v3(
            Math.cos(a) * o,
            2.62 - 0.11 * o * o + m.span(-0.07, 0.07),
            Math.sin(a) * o,
          ),
          r: m.span(0.42, 0.62),
        });
      }
      for (let i = 0; i < 3; i++) {
        const a = i * 2.1 + 0.4,
          axis = [0, 0.45, 1].map((t) =>
            v3(
              Math.cos(a) * (0.06 + 0.5 * t * t),
              -0.1 + 1.9 * t,
              Math.sin(a) * (0.06 + 0.5 * t * t),
            ),
          );
        m.tube(axis, [0.06, 0.045, 0.036], lod ? 4 : 6, wood, 1, 0.6);
        limbs(
          m,
          axis,
          0.05,
          clumps.filter((_, k) => k % 3 === i),
          3,
          wood,
          lod,
          () => 0.6,
        );
      }
      foliage(m, clumps, {
        look: L('pinnate', [0.62, 0.8, 0.6], 0.07),
        count: lod ? 90 : 300,
        size: lod ? [1.2, 1.5] : [0.75, 1.05],
        squash: 0.3,
        hang: 0.15,
        centre: c,
        rad: r,
        core: 0.5,
      });
    },
  },
  marigold: {
    variants: 2,
    near: 16,
    mid: 0,
    gone: 100,
    size: [0.8, 1.2],
    crown: [0.5, 0],
    views: 3,
    pixels: 64,
    build: (m, _lod, v) =>
      mound(
        m,
        0.25,
        0.4,
        L('ferny', [1, 1, 1], 0.015),
        30,
        [0.24, 0.34],
        18,
        v
          ? [BLOOM.yellow, BLOOM.yellow, BLOOM.orange]
          : [BLOOM.orange, BLOOM.orange, BLOOM.orange, BLOOM.yellow],
        [0.032, 0.046],
      ),
  },
  petunia: {
    variants: 1,
    near: 16,
    mid: 0,
    gone: 100,
    size: [0.8, 1.2],
    crown: [0.5, 0],
    views: 3,
    pixels: 64,
    build: (m) =>
      mound(
        m,
        0.3,
        0.24,
        L('soft', [1.05, 1.1, 1], 0.012),
        26,
        [0.2, 0.3],
        22,
        [
          BLOOM.petunia,
          BLOOM.petuniaPink,
          BLOOM.petunia,
          BLOOM.petuniaPink,
          BLOOM.mossWhite,
        ],
        [0.032, 0.045],
      ),
  },
  magenta: {
    variants: 1,
    near: 16,
    mid: 0,
    gone: 100,
    size: [0.8, 1.2],
    crown: [0.5, 0],
    views: 3,
    pixels: 64,
    build: (m) =>
      mound(
        m,
        0.27,
        0.36,
        L('soft', [0.95, 1, 0.95], 0.015),
        28,
        [0.2, 0.3],
        30,
        [BLOOM.magenta],
        [0.022, 0.034],
      ),
  },
  // Cockscomb: tall velvet crests in deep red.
  cockscomb: {
    variants: 1,
    near: 19,
    mid: 0,
    gone: 120,
    size: [0.8, 1.15],
    crown: [0.6, 0],
    views: 4,
    pixels: 96,
    build(m) {
      for (const [x, z, h] of [
        [0, 0, 1.0],
        [0.14, 0.08, 0.8],
        [-0.12, 0.1, 0.72],
        [0.02, -0.15, 0.86],
      ] as const) {
        const a = m.span(0, 3),
          s = h * 0.36,
          c = v3(x * 1.4, h - s * 0.98, z * 1.4),
          sh = crownShade(
            v3(c.x, c.y + s * 0.3, c.z),
            v3(0.3, 0.5, 0.3),
            0.4,
            0.7,
          );
        m.tube(
          [v3(x * 0.6, -0.04, z * 0.6), v3(c.x, c.y - s * 0.7, c.z)],
          [0.013, 0.012],
          4,
          {
            layer: layer('plain'),
            tint: [0.55, 0.13, 0.15],
            kind: WOOD,
            sway: 0.01,
          },
          1,
          1,
        );
        for (let k = 0; k < 3; k++) {
          const b = a + (k / 3) * Math.PI,
            w = s * [1.05, 0.7, 0.85][k]!;
          m.card(
            c,
            v3(Math.cos(b) * w, 0, Math.sin(b) * w),
            v3(0, s, 0),
            L('plume', [0.27, 0.27, 0.36], 0.03, PETAL),
            {
              normal: sh.normal,
              open: (q) => mix(0.55, 1, smooth(c.y - s, c.y + s * 0.5, q.y)),
            },
            false,
          );
        }
      }
      for (let i = 0; i < 26; i++) {
        const a = i * 2.39996,
          y = m.span(0.08, 0.5),
          g = v3(Math.cos(a), 0.5, Math.sin(a)).normalize(),
          up = UP.clone().addScaledVector(g, -g.y).normalize(),
          s = m.span(0.12, 0.17),
          red = i % 3 === 0;
        m.card(
          v3(Math.cos(a) * 0.14, y, Math.sin(a) * 0.14),
          v3().crossVectors(up, g).multiplyScalar(s),
          up.multiplyScalar(s),
          L('soft', red ? [1.3, 0.5, 0.75] : [0.9, 0.85, 0.85], 0.02),
          { normal: () => g, open: flat(0, 0.5) },
        );
      }
    },
  },
  // Moss rose: a one-metre mat of needle leaves dotted with small flowers.
  mossrose: {
    variants: 2,
    near: 15,
    mid: 0,
    gone: 120,
    size: [1, 1],
    crown: [0.5, 0],
    views: 4,
    pixels: 80,
    module: true,
    build(m) {
      // A low green floor, so no lawn shows between the tufts.
      m.grid(
        [-0.52, 0.52].map((x) =>
          [-0.52, 0.52].map((z) => ({
            p: v3(x, 0.035, z),
            n: UP,
            u: x * 2.5,
            v: z * 2.5,
            open: 0.5,
          })),
        ),
        { ...L('moss', [0.8, 0.85, 0.7], 0), kind: SHELL },
      );
      for (let i = 0; i < 80; i++) {
        const x = ((i % 8) + m.rnd()) / 8 - 0.5,
          z = ((Math.floor(i / 8) % 8) + m.rnd()) / 8 - 0.5,
          g = v3(m.span(-0.8, 0.8), 0.75, m.span(-0.8, 0.8)).normalize(),
          a = v3()
            .crossVectors(g, v3(m.span(-1, 1), 0, m.span(-1, 1)).normalize())
            .normalize(),
          s = m.span(0.11, 0.16),
          k = m.span(0.85, 1.15);
        m.card(
          v3(x, m.span(0.05, 0.12), z),
          a.clone().multiplyScalar(s),
          v3().crossVectors(g, a).multiplyScalar(s),
          L('moss', [k, k, k], 0.008),
          {
            normal: (q) =>
              v3(q.x - x, 0.3, q.z - z)
                .normalize()
                .lerp(g, 0.4),
            open: flat(0, 0.16, 0.3),
          },
        );
      }
      const cells = [
        BLOOM.mossWhite,
        BLOOM.mossYellow,
        BLOOM.mossPink,
        BLOOM.mossRed,
      ];
      for (let i = 0; i < 90; i++)
        m.bloom(
          v3(m.span(-0.5, 0.5), m.span(0.13, 0.2), m.span(-0.5, 0.5)),
          v3(m.span(-0.6, 0.6), 1, m.span(-0.6, 0.6)),
          m.span(0.013, 0.023),
          cells[Math.floor(m.rnd() * 4)]!,
          WHITE,
          0.01,
        );
    },
  },
  poinsettia: {
    variants: 1,
    near: 19,
    mid: 0,
    gone: 120,
    size: [0.8, 1.2],
    crown: [0.5, 0],
    views: 4,
    pixels: 96,
    build(m) {
      const c = v3(0, 0.5, 0),
        r = v3(0.45, 0.48, 0.45),
        sh = crownShade(c, r, 0.4, 0.45);
      for (let i = 0; i < 6; i++)
        m.tube(
          [
            v3(0, -0.04, 0),
            v3(Math.cos(i * 2.4) * 0.2, 0.6, Math.sin(i * 2.4) * 0.2),
          ],
          [0.012, 0.007],
          3,
          bark([0.8, 0.75, 0.6]),
          1,
          2,
          () => 0.6,
        );
      skin(
        m,
        44,
        [0.26, 0.36],
        L('soft', [0.75, 0.82, 0.8], 0.02),
        () => {
          const d = m.dir(),
            p = c
              .clone()
              .add(
                v3(d.x * r.x, d.y * r.y, d.z * r.z).multiplyScalar(
                  m.span(0.5, 0.85),
                ),
              );
          return [p, sh.normal(p)];
        },
        (p) => sh.open(p) * flat(0, 0.7)(p),
        0.5,
        0.7,
      );
      for (let i = 0; i < 15; i++) {
        const a = i * 2.39996,
          q = Math.sqrt((i + 0.5) / 15),
          p = v3(
            Math.cos(a) * 0.42 * q,
            0.98 - 0.36 * q * q,
            Math.sin(a) * 0.42 * q,
          ),
          g = v3(Math.cos(a) * q, 1.1 - 0.5 * q, Math.sin(a) * q).normalize(),
          x = v3()
            .crossVectors(g, v3(1, 0, 0.2))
            .normalize(),
          s = m.span(0.13, 0.18);
        m.card(
          p,
          x.clone().multiplyScalar(s),
          v3().crossVectors(g, x).multiplyScalar(s),
          L('star', WHITE, 0.02, PETAL),
          {
            normal: (v) =>
              g.clone().addScaledVector(v.clone().sub(p), 3).normalize(),
            open: () => 1,
          },
          false,
        );
      }
    },
  },
  // Maroon pot with a pale rim and a small palm.
  pot: {
    variants: 1,
    near: 22,
    mid: 0,
    gone: 160,
    size: [0.9, 1.15],
    crown: [0.6, 0],
    views: 5,
    pixels: 112,
    build(m) {
      const clay: Look = {
        layer: layer('plain'),
        tint: [0.24, 0.045, 0.055],
        kind: WOOD,
      };
      m.lathe(
        [
          [0.02, 0.002],
          [0.165, 0.002],
          [0.17, 0.02],
          [0.215, 0.36],
        ],
        16,
        clay,
        2,
        1,
        (y) => mix(0.6, 1, smooth(0, 0.12, y)),
      );
      m.lathe(
        [
          [0.215, 0.36],
          [0.238, 0.362],
          [0.242, 0.43],
          [0.225, 0.436],
          [0.205, 0.4],
        ],
        16,
        { ...clay, tint: [1.15, 1.12, 1.08] },
        2,
        1,
      );
      m.lathe(
        [
          [0.208, 0.402],
          [0.01, 0.41],
        ],
        10,
        bark([0.45, 0.36, 0.3]),
        1,
        1,
        () => 0.6,
      );
      for (let k = 0; k < 3; k++)
        m.tube(
          [
            v3(0.02 * k, 0.38, 0),
            v3(Math.cos(k * 2) * 0.05, 0.62, Math.sin(k * 2) * 0.05),
          ],
          [0.02, 0.012],
          5,
          { layer: layer('plain'), tint: [0.5, 0.55, 0.26], kind: WOOD },
        );
      for (let i = 0; i < 17; i++) {
        const t = i / 16;
        frond(
          m,
          v3(0, 0.56, 0),
          i * 2.39996,
          mix(1.42, 0.5, t),
          m.span(0.62, 0.9),
          mix(0.8, 1.7, t),
          0.15,
          6,
          L('feather', [1.15, 1.2, 1.05], 0.03, SHELL),
          {
            rep: 0.62,
            sag: 0.1,
            bare: 0.2,
            open: (q) => mix(0.5, 1, smooth(0, 0.4, q)) * mix(1, 0.75, t),
          },
        );
      }
    },
  },
  // Yucca: a few bare canes with heads of sword leaves.
  yucca: {
    variants: 1,
    near: 22,
    mid: 0,
    gone: 260,
    size: [0.85, 1.2],
    crown: [0.6, 0.1],
    views: 5,
    pixels: 112,
    build(m) {
      for (const [x, z, h, n] of [
        [0, 0, 1.15, 34],
        [0.17, 0.08, 0.7, 30],
        [-0.13, 0.15, 0.42, 28],
      ] as const) {
        const top = v3(x * 1.8, h, z * 1.8);
        m.tube(
          [v3(x, -0.05, z), v3(x * 1.3, h * 0.5, z * 1.3), top],
          [0.05, 0.042, 0.038],
          6,
          bark([1, 0.92, 0.8]),
          1,
          1.2,
          () => 0.85,
        );
        rosette(
          m,
          top,
          n,
          0.66,
          0.055,
          -0.55,
          1.45,
          0.75,
          L('blades', [0.9, 0.95, 0.95], 0.03),
        );
      }
    },
  },
  // River gum: pale peeling trunk, long limbs, airy hanging leaves.
  eucalyptus: {
    variants: 2,
    near: 30,
    mid: 72,
    gone: 900,
    size: [0.9, 1.1],
    crown: [0.66, 0.36],
    views: 8,
    pixels: 256,
    build(m, lod, variant) {
      const gum = bark(WHITE, 'gumbark'),
        a0 = m.span(0, TAU),
        axis = [0, 0.03, 0.25, 0.5, 0.75, 1].map((t) =>
          v3(
            Math.sin(t * 4.6 + a0) * 0.8 * t,
            -0.2 + t * 14.4,
            Math.cos(t * 3.4 + a0) * 0.8 * t,
          ),
        );
      m.tube(
        axis,
        [0.42, 0.3, 0.25, 0.19, 0.13, 0.06],
        lod ? 6 : 10,
        gum,
        2,
        0.35,
      );
      const clumps: Clump[] = [],
        n = 11;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1),
          y = mix(6 + variant, 13.6, t),
          a = i * 2.39996 + a0,
          l = mix(4.6, 2.6, t) * m.span(0.8, 1.15),
          s = axis[2]!.clone().lerp(axis[5]!, (y - 3.4) / 10.8),
          dir = v3(Math.cos(a), 0, Math.sin(a));
        s.y = y;
        const e = s
            .clone()
            .addScaledVector(dir, l)
            .addScaledVector(UP, l * m.span(0.9, 1.35)),
          k = s
            .clone()
            .lerp(e, 0.5)
            .addScaledVector(dir, l * 0.12),
          r = mix(0.13, 0.07, t);
        m.tube(
          [s, k, e],
          [r, r * 0.7, r * 0.3],
          lod ? 4 : 6,
          gum,
          1,
          0.5,
          () => 0.85,
        );
        for (let j = 0; j < 5; j++) {
          const q = [0.45, 0.62, 0.78, 0.92, 1][j]!,
            b =
              q < 0.5 ? s.clone().lerp(k, q * 2) : k.clone().lerp(e, q * 2 - 1),
            o = v3(
              Math.cos(a + m.span(-1.7, 1.7)),
              m.span(0.2, 0.9),
              Math.sin(a + m.span(-1.7, 1.7)),
            ).multiplyScalar(j < 4 ? m.span(1.0, 2.0) : 0.4),
            p = b.clone().add(o);
          if (!lod)
            m.tube(
              [b, b.clone().lerp(p, 0.6).addScaledVector(UP, 0.15), p],
              [r * 0.4, r * 0.25, 0.012],
              4,
              gum,
              1,
              0.6,
              () => 0.8,
            );
          clumps.push({ c: p, r: m.span(0.6, 1.05) });
        }
      }
      for (let i = 0; i < 5; i++)
        clumps.push({
          c: axis[5]!
            .clone()
            .add(v3(m.span(-1, 1), m.span(0.2, 2.6), m.span(-1, 1))),
          r: m.span(0.8, 1.1),
        });
      foliage(m, clumps, {
        look: L('eucalyptus', [1.05, 1.05, 1], 0.14),
        count: lod ? 230 : 800,
        size: lod ? [1.8, 2.3] : [1.05, 1.5],
        squash: 1.05,
        hang: 0.93,
        centre: v3(0, 12.2, 0),
        rad: v3(5, 7, 5),
        vary: 0.14,
        core: 0.6,
      });
    },
  },
  // Twin-hoop steel arch over a 2 m path (the path runs along local z), wrapped in small leaves.
  ivyarch: {
    variants: 1,
    near: 26,
    mid: 0,
    gone: 400,
    size: [1, 1],
    crown: [0.5, 0],
    views: 6,
    pixels: 160,
    module: true,
    build(m) {
      const R = 1.14,
        S = 1.55,
        D = 0.26,
        len = S * 2 + Math.PI * R,
        at = (t: number): [V3, V3] => {
          const d = t * len;
          if (d < S) return [v3(-R, d, 0), v3(-1, 0, 0)];
          if (d > len - S) return [v3(R, len - d, 0), v3(1, 0, 0)];
          const a = Math.PI - (d - S) / R;
          return [
            v3(Math.cos(a) * R, S + Math.sin(a) * R, 0),
            v3(Math.cos(a), Math.sin(a), 0),
          ];
        };
      const steel: Look = {
        layer: layer('plain'),
        tint: [0.09, 0.26, 0.2],
        kind: WOOD,
      };
      for (const z of [-D, D])
        m.tube(
          Array.from({ length: 21 }, (_, i) => at(i / 20)[0].setZ(z)),
          Array(21).fill(0.019),
          5,
          steel,
          1,
          1,
        );
      for (let i = 1; i < 12; i++) {
        const p = at(i / 12)[0];
        m.tube(
          [p.clone().setZ(-D), p.clone().setZ(D)],
          [0.011, 0.011],
          4,
          steel,
          1,
          1,
        );
      }
      skin(
        m,
        430,
        [0.2, 0.32],
        L('sprig', [0.82, 0.9, 0.86], 0.02),
        () => {
          const [p, o] = at(m.rnd()),
            a = m.span(0, TAU),
            out = o
              .clone()
              .multiplyScalar(Math.cos(a))
              .add(v3(0, 0, Math.sin(a))),
            thick = 0.1 + 0.05 * Math.sin(p.y * 6 + p.x * 4);
          return [
            p
              .addScaledVector(o, Math.cos(a) * thick)
              .setZ(Math.sin(a) * (D + 0.05)),
            out,
          ];
        },
        (p) => {
          const inner = Math.hypot(p.x, Math.max(0, p.y - S)) / R;
          return (
            mix(0.3, 1, smooth(0.86, 1.08, inner)) *
            mix(0.6, 1, smooth(0, 1.2, p.y))
          );
        },
        0.7,
      );
    },
  },
  // Small tree whose thin branches hang like a curtain.
  weeping: {
    variants: 1,
    near: 26,
    mid: 60,
    gone: 900,
    size: [0.85, 1.15],
    crown: [0.62, 0.22],
    views: 6,
    pixels: 192,
    build(m, lod) {
      const c = v3(0, 3.3, 0),
        r = v3(2.3, 2.4, 2.3),
        axis = trunk(m, 2.7, 0.13, 0.05, bark([0.8, 0.74, 0.66]), lod ? 5 : 7),
        heads = dome(
          m,
          34,
          v3(0, 3.7, 0),
          v3(1.9, 1.7, 1.9),
          0.05,
          [0.4, 0.6],
          [0.4, 0.98],
          0.1,
        );
      limbs(m, axis, 0.13, heads, 5, bark([0.78, 0.7, 0.62]), lod, () => 0.7);
      const n = lod ? 80 : 230,
        sh = crownShade(c, r, 0.25, 0.4);
      for (let i = 0; i < n; i++) {
        const h = heads[i % heads.length]!.c.clone().addScaledVector(
            m.dir(),
            0.35,
          ),
          a = Math.atan2(h.z, h.x) + m.span(-0.7, 0.7),
          o = v3(Math.cos(a), 0, Math.sin(a)),
          len = m.span(1.2, 2.3) * smooth(0.4, 3, h.y),
          w = (lod ? 0.6 : 0.36) * m.span(0.8, 1.2),
          x = v3(-o.z, 0, o.x).applyAxisAngle(UP, m.span(-0.8, 0.8)),
          k = m.span(0.85, 1.15);
        // The band starts going outwards, then falls.
        const path = [
          h,
          h
            .clone()
            .addScaledVector(o, 0.22)
            .addScaledVector(UP, -len * 0.18),
          h
            .clone()
            .addScaledVector(o, 0.36)
            .addScaledVector(UP, -len * 0.55),
          h.clone().addScaledVector(o, 0.4).addScaledVector(UP, -len),
        ];
        m.band(
          path,
          () => x.clone().multiplyScalar(w),
          { ...L('weep', [k * 1.05, k, k], 0.16), kind: SHELL },
          {
            normal: (q) => sh.normal(q).add(o).normalize(),
            open: (q) => sh.open(q),
          },
          (j) => [0.99, 0.82, 0.45, 0.02][j]!,
        );
      }
    },
  },
  // Egg-shaped conifer (it looks like an oriental thuja): upright sprays, dense down to the ground, a soft point.
  thuja: {
    variants: 1,
    near: 22,
    mid: 0,
    gone: 240,
    size: [0.9, 1.1],
    crown: [0.42, 0],
    views: 5,
    pixels: 112,
    build(m) {
      const H = 1.34,
        R = 0.5,
        belly = 0.34,
        /** Share of the full radius at a share of the height. */
        wide = (t: number) =>
          t < belly
            ? mix(0.7, 1, Math.sin((t / belly) * (Math.PI / 2)))
            : (1 - ((t - belly) / (1 - belly)) ** 1.9) ** 0.8,
        out = (t: number, a: number) =>
          v3(Math.cos(a), mix(-0.1, 0.95, t ** 1.4), Math.sin(a)).normalize(),
        open = (y: number) => mix(0.3, 1, smooth(-0.05, H * 0.62, y));
      m.grid(
        [0, 0.17, 0.36, 0.58, 0.78, 0.93, 1].map((t) =>
          Array.from({ length: 11 }, (_, k) => {
            const a = -(k / 10) * TAU,
              r = wide(t) * R * 0.86;
            return {
              p: v3(Math.cos(a) * r, t * H * 0.93, Math.sin(a) * r),
              n: out(t, a),
              u: (k / 10) * 3,
              v: t * H,
              open: open(t * H) * 0.8,
            };
          }),
        ),
        L('cypresswall', [1.25, 1.3, 1.1], 0.004, SHELL),
      );
      const n = 420;
      for (let i = 0; i < n; i++) {
        // Even over the skin: high up the rings are short and take fewer sprays.
        let t = m.rnd();
        while (m.rnd() > wide(t) + 0.12) t = m.rnd();
        const a = i * 2.39996 + m.span(-0.2, 0.2),
          o = out(t, a),
          s = m.span(0.15, 0.21) * mix(1, 0.8, t),
          k = m.span(0.82, 1.2) * mix(0.9, 1.25, smooth(0.35, 1, t));
        // The spray stands up and leans out a little; its foot is in the shade of its neighbours.
        const up = UP.clone()
            .addScaledVector(o, m.span(0.05, 0.42) * (1 - t * 0.7))
            .addScaledVector(m.dir(), 0.12)
            .normalize(),
          g = o
            .clone()
            .addScaledVector(up, -o.dot(up))
            .normalize()
            .applyAxisAngle(up, m.span(-0.95, 0.95)),
          r = wide(t) * R * m.span(0.88, 1),
          p = v3(Math.cos(a) * r, t * (H - 0.12) + 0.03, Math.sin(a) * r);
        m.card(
          p,
          v3().crossVectors(up, g).multiplyScalar(s),
          up.multiplyScalar(s),
          L('cypress', [k * 1.5, k * 1.5, k * 1.15], 0.012),
          {
            normal: () => g.clone().multiplyScalar(0.5).add(o).normalize(),
            open: (q) =>
              open(q.y) * mix(0.5, 1, smooth(-0.8, 0.7, (q.y - p.y) / s)),
          },
        );
      }
    },
  },
};
