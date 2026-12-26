import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Matrix4,
  Mesh,
  Shape,
  ShapeGeometry,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import type { Material, Object3D } from 'three';
import {
  mergeGeometries,
  toCreasedNormals,
} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  ashLook,
  basketballLook,
  canvasLook,
  cricketBallLook,
  featherLook,
  futsalBallLook,
  paintLook,
  rubberLook,
  stringLook,
  tableBallLook,
  tableLook,
  willowLook,
} from './look';
import { BALLS } from './flight';

// Real-size sports equipment made from lathes, tubes and lofts. Own work.
// Things held in a hand have their grip at the origin, point along +Y and
// hit with the +Z side.

type RGB = number;
export const rot = (x = 0, y = 0, z = 0) =>
  new Matrix4()
    .makeRotationX(x)
    .premultiply(new Matrix4().makeRotationY(y))
    .premultiply(new Matrix4().makeRotationZ(z));

/** Gives a shape a colour and shine and drops what merging does not need. */
export function piece(
  g: BufferGeometry,
  color: RGB,
  rough = 0.6,
  metal = 0,
  at?: readonly [number, number, number],
  turn?: Matrix4,
): BufferGeometry {
  if (turn) g.applyMatrix4(turn);
  if (at) g.translate(at[0], at[1], at[2]);
  const flat = g.index ? g.toNonIndexed() : g;
  if (flat !== g) g.dispose();
  flat.deleteAttribute('uv');
  const n = flat.getAttribute('position').count;
  const c = new Color(color);
  const colors = new Float32Array(n * 3),
    gloss = new Float32Array(n * 2);
  for (let i = 0; i < n; i += 1) {
    colors.set([c.r, c.g, c.b], i * 3);
    gloss.set([rough, metal], i * 2);
  }
  flat.setAttribute('color', new Float32BufferAttribute(colors, 3));
  flat.setAttribute('gloss', new Float32BufferAttribute(gloss, 2));
  return flat;
}

export const fuse = (parts: BufferGeometry[]): BufferGeometry => {
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  if (!g) throw new Error('Sports equipment could not be merged');
  g.computeBoundingSphere();
  return g;
};

/** Skin through rings of points with the same count, closed at both ends. */
export function loft(rings: Vector3[][], crease = 0.6): BufferGeometry {
  const n = rings[0]!.length;
  const pos: number[] = [];
  const tri = (p: Vector3, q: Vector3, r: Vector3) =>
    pos.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z);
  for (let i = 0; i + 1 < rings.length; i += 1)
    for (let k = 0; k < n; k += 1) {
      const a = rings[i]![k]!,
        b = rings[i]![(k + 1) % n]!,
        c = rings[i + 1]![k]!,
        d = rings[i + 1]![(k + 1) % n]!;
      tri(a, b, c);
      tri(b, d, c);
    }
  for (const [ring, flip] of [
    [rings[0]!, true],
    [rings.at(-1)!, false],
  ] as const) {
    const mid = ring.reduce((s, p) => s.add(p), new Vector3()).divideScalar(n);
    for (let k = 0; k < n; k += 1) {
      const a = ring[k]!,
        b = ring[(k + 1) % n]!;
      if (flip) tri(b, a, mid);
      else tri(a, b, mid);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  const soft = toCreasedNormals(g, crease);
  if (soft !== g) g.dispose();
  return soft;
}

export const lathe = (
  rows: readonly (readonly [number, number])[],
  around = 12,
) =>
  new LatheGeometry(
    rows.map(([r, y]) => new Vector2(r, y)),
    around,
  );

export const tube = (
  points: readonly (readonly [number, number, number])[],
  r: number,
  closed = false,
  steps = points.length * 3,
  around = 6,
) =>
  new TubeGeometry(
    new CatmullRomCurve3(
      points.map((p) => new Vector3(...p)),
      closed,
    ),
    steps,
    r,
    around,
    closed,
  );

/** Straight bar between two points. */
export function rod(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  r: number,
  around = 8,
) {
  const p = new Vector3(...a),
    q = new Vector3(...b);
  const g = new CylinderGeometry(r, r, p.distanceTo(q), around);
  const d = q.clone().sub(p).normalize();
  const m = new Matrix4().lookAt(
    new Vector3(),
    d,
    Math.abs(d.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0),
  );
  g.applyMatrix4(new Matrix4().makeRotationX(Math.PI / 2));
  g.applyMatrix4(m);
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return g;
}

/** Everything made for one game; dispose() frees it all. */
export class Workshop {
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: Material[] = [];
  private readonly shared = new Map<string, Material>();

  own<T extends BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }
  material(key: string, make: () => Material): Material {
    let m = this.shared.get(key);
    if (!m) {
      this.shared.set(key, (m = make()));
      this.materials.push(m);
    }
    return m;
  }
  mesh(g: BufferGeometry, key: string, make: () => Material): Mesh {
    const mesh = new Mesh(this.own(g), this.material(key, make));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
  painted(parts: BufferGeometry[]): Mesh {
    return this.mesh(fuse(parts), 'paint', paintLook);
  }

  // ---------------------------------------------------------- balls

  ball(kind: 'cricket' | 'futsal' | 'basketball' | 'tabletennis'): Mesh {
    const make = {
      cricket: cricketBallLook,
      futsal: futsalBallLook,
      basketball: basketballLook,
      tabletennis: tableBallLook,
    }[kind];
    const big = kind === 'futsal' || kind === 'basketball';
    const m = this.mesh(
      new SphereGeometry(BALLS[kind].radius, big ? 40 : 24, big ? 28 : 16),
      kind,
      make,
    );
    m.name = `ball-${kind}`;
    return m;
  }

  /** Feather shuttle: cork, sixteen feathers and two thread rings. +Y is the cork end. */
  shuttle(): Group {
    const g = new Group();
    g.name = 'shuttle';
    const pos: number[] = [],
      card: number[] = [],
      normal: number[] = [];
    const n = 16;
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2;
      const c = Math.cos(a),
        s = Math.sin(a);
      // Each feather leans out from the cork and turns a little over the next.
      const base = [c * 0.0105, -0.004, s * 0.0105],
        top = [c * 0.0325, -0.066, s * 0.0325];
      const tw = 0.42;
      const tx = -s * Math.cos(tw) + c * Math.sin(tw),
        tz = c * Math.cos(tw) + s * Math.sin(tw);
      const w = 0.0068;
      const v = (k: number, y: number) => {
        const x = base[0]! + (top[0]! - base[0]!) * y + tx * w * k,
          yy = base[1]! + (top[1]! - base[1]!) * y,
          z = base[2]! + (top[2]! - base[2]!) * y + tz * w * k;
        pos.push(x, yy, z);
        card.push(k, y);
        normal.push(c * 0.94, 0.33, s * 0.94);
      };
      v(-1, 0);
      v(1, 0);
      v(-1, 1);
      v(1, 0);
      v(1, 1);
      v(-1, 1);
    }
    const feathers = new BufferGeometry();
    feathers.setAttribute('position', new Float32BufferAttribute(pos, 3));
    feathers.setAttribute('normal', new Float32BufferAttribute(normal, 3));
    feathers.setAttribute('card', new Float32BufferAttribute(card, 2));
    g.add(this.mesh(feathers, 'feather', featherLook));
    const ring = (y: number) => {
      const r = 0.0105 + ((-0.004 - y) / 0.062) * 0.022;
      return piece(
        new TorusGeometry(r + 0.0004, 0.0006, 4, 24),
        0xd9d6cc,
        0.8,
        0,
        [0, y, 0],
        rot(Math.PI / 2),
      );
    };
    g.add(
      this.painted([
        piece(
          lathe(
            [
              [0.0001, -0.003],
              [0.0131, -0.003],
              [0.0131, 0.004],
              [0.0128, 0.011],
              [0.0102, 0.0175],
              [0.006, 0.0212],
              [0.0001, 0.022],
            ],
            16,
          ),
          0xe8dcc4,
          0.7,
        ),
        piece(
          new CylinderGeometry(0.01335, 0.01335, 0.005, 16, 1, true),
          0x1f6b3c,
          0.5,
          0,
          [0, 0.0005, 0],
        ),
        ring(-0.02),
        ring(-0.031),
      ]),
    );
    return g;
  }

  // ---------------------------------------------------------- cricket

  /** Cricket bat, 0.86 m; the origin lies between the hands. */
  bat(grip: RGB): Group {
    const g = new Group();
    g.name = 'bat';
    // Blade cross-sections: flat face, thick edges, a spine that swells low down.
    const rings: Vector3[][] = [];
    const L0 = 0.16,
      L1 = 0.72;
    for (let i = 0; i <= 14; i += 1) {
      const u = i / 14,
        y = L0 + (L1 - L0) * u;
      const shoulder = Math.min(1, 0.3 + Math.sqrt(Math.max(0, u)) * 2.6);
      const toe =
        u > 0.9 ? Math.sqrt(Math.max(0, 1 - ((u - 0.9) / 0.1) ** 2 * 0.65)) : 1;
      const w = 0.054 * shoulder * toe;
      const swell =
        0.02 + 0.021 * Math.exp(-(((u - 0.68) / 0.27) ** 2)) + 0.006 * u;
      const spine = swell * toe * Math.min(1, 0.65 + u * 3),
        edge = (0.012 + 0.016 * Math.exp(-(((u - 0.68) / 0.3) ** 2))) * toe;
      const f = 0.012,
        bow = 0.003 * Math.sin(Math.PI * u);
      const p = (x: number, z: number) => new Vector3(x, y, z - bow);
      rings.push([
        p(-w * 0.96, f),
        p(-w * 0.4, f + 0.0015),
        p(w * 0.4, f + 0.0015),
        p(w * 0.96, f),
        p(w, f - 0.004),
        p(w, f - edge),
        p(w * 0.55, f - edge * 0.75 - spine * 0.45),
        p(w * 0.13, f - spine - 0.004),
        p(-w * 0.13, f - spine - 0.004),
        p(-w * 0.55, f - edge * 0.75 - spine * 0.45),
        p(-w, f - edge),
        p(-w, f - 0.004),
      ]);
    }
    // The rings run the other way round as seen from the handle.
    rings.forEach((r) => r.reverse());
    const blade = loft(rings, 0.55);
    blade.deleteAttribute('uv');
    g.add(this.mesh(blade, 'willow', willowLook));
    // Handle with a rubber grip: rows of ribs.
    const ribs: [number, number][] = [
      [0.0001, -0.142],
      [0.0165, -0.141],
      [0.0178, -0.136],
    ];
    for (let y = -0.13; y < 0.135; y += 0.0088)
      ribs.push([0.0168, y], [0.0178, y + 0.0044]);
    ribs.push([0.0165, 0.138], [0.0155, 0.17]);
    g.add(
      this.painted([
        piece(lathe(ribs, 14), grip, 0.75),
        piece(
          new CylinderGeometry(0.0168, 0.0155, 0.022, 12),
          0x23201d,
          0.7,
          0,
          [0, 0.147, 0],
        ),
      ]),
    );
    return g;
  }

  /** Three stumps and two bails, standing on y 0, in a row along Z. */
  wicket(gap: number): { group: Group; stumps: Mesh[]; bails: Mesh[] } {
    const group = new Group();
    group.name = 'wicket';
    const stump = this.own(
      lathe(
        [
          [0.0001, -0.05],
          [0.0175, -0.05],
          [0.018, 0.02],
          [0.018, 0.08],
          [0.0172, 0.083],
          [0.0172, 0.09],
          [0.018, 0.093],
          [0.018, 0.62],
          [0.017, 0.623],
          [0.017, 0.63],
          [0.018, 0.633],
          [0.018, 0.695],
          [0.0165, 0.704],
          [0.012, 0.709],
          [0.007, 0.7105],
          [0.0001, 0.7085],
        ],
        14,
      ),
    );
    stump.deleteAttribute('uv');
    const bail = this.own(
      lathe(
        [
          [0.0001, -0.056],
          [0.0045, -0.056],
          [0.0055, -0.045],
          [0.0055, -0.034],
          [0.0088, -0.03],
          [0.0098, -0.018],
          [0.0075, -0.008],
          [0.0088, 0],
          [0.0075, 0.008],
          [0.0098, 0.018],
          [0.0088, 0.03],
          [0.0055, 0.034],
          [0.0055, 0.045],
          [0.0045, 0.056],
          [0.0001, 0.056],
        ].map(([r, y]) => [r!, y!] as const),
        10,
      ),
    );
    bail.deleteAttribute('uv');
    const look = this.material('ash', ashLook);
    const stumps = [-1, 0, 1].map((k) => {
      const s = new Mesh(stump, look);
      s.position.z = k * gap;
      s.rotation.y = k * 1.3;
      return s;
    });
    const bails = [-0.5, 0.5].map((k) => {
      const b = new Mesh(bail, look);
      b.position.set(0, 0.716, k * gap);
      b.rotation.x = Math.PI / 2;
      return b;
    });
    for (const o of [...stumps, ...bails]) {
      o.castShadow = o.receiveShadow = true;
      group.add(o);
    }
    return { group, stumps, bails };
  }

  /** Batting pad on the shin: origin at the knee, −Y to the ankle, −Z front. */
  pad(length: number, side: -1 | 1, tone: RGB = 0xe9e6dc): Mesh {
    const parts: BufferGeometry[] = [];
    const low = -length * 0.97;
    // Radius of the pad around the leg by height, and where its middle is.
    const wide = (y: number) =>
      0.074 + 0.018 * Math.min(1, Math.max(0, 1 + y / 0.3));
    const at = (a: number, y: number, more = 0): [number, number, number] => {
      const r = wide(y) + more;
      return [Math.sin(a) * r, y, -Math.cos(a) * r * 1.08 + 0.004];
    };
    // Seven upright foam rolls round the front of the leg.
    for (let i = 0; i < 7; i += 1) {
      const a = ((i - 3) / 3) * 1.42;
      const end = low + Math.abs(i - 3) * 0.012;
      const pts = [0, 0.25, 0.5, 0.75, 1].map((u) =>
        at(a, -0.065 + (end + 0.065) * u),
      );
      parts.push(piece(tube(pts, 0.0185, false, 8, 7), tone, 0.8));
      parts.push(piece(new SphereGeometry(0.0185, 7, 5), tone, 0.8, 0, pts[4]));
    }
    // A thin shell closes the grooves between the rolls.
    parts.push(
      piece(
        new CylinderGeometry(
          0.09,
          0.078,
          -low - 0.05,
          18,
          1,
          true,
          Math.PI - 1.5,
          3,
        ),
        tone,
        0.85,
        0,
        [0, (low - 0.05) / 2, 0.004],
      ),
    );
    // Three knee rolls lie across, then the flap over the thigh.
    const across = (y: number, r: number, span: number, more: number) =>
      parts.push(
        piece(
          tube(
            [-1, -0.5, 0, 0.5, 1].map((k) => at(k * span, y, more)),
            r,
            false,
            12,
            7,
          ),
          tone,
          0.8,
        ),
        piece(new SphereGeometry(r, 7, 5), tone, 0.8, 0, at(-span, y, more)),
        piece(new SphereGeometry(r, 7, 5), tone, 0.8, 0, at(span, y, more)),
      );
    across(-0.05, 0.021, 1.5, 0.008);
    across(-0.012, 0.022, 1.5, 0.012);
    across(0.027, 0.021, 1.45, 0.012);
    for (let i = 0; i < 5; i += 1) {
      const a = ((i - 2) / 2) * 1.05;
      const pts = [0, 0.5, 1].map((u) =>
        at(a, 0.045 + (0.12 - Math.abs(i - 2) * 0.018) * u, 0.008),
      );
      parts.push(
        piece(tube(pts, 0.021, false, 4, 7), tone, 0.8),
        piece(new SphereGeometry(0.021, 7, 5), tone, 0.8, 0, pts[2]),
      );
    }
    // Straps close it behind the leg; the buckle sits on the outside.
    for (const y of [-0.03, -length * 0.42, -length * 0.78])
      parts.push(
        piece(
          new CylinderGeometry(
            wide(y) - 0.004,
            wide(y) - 0.006,
            0.036,
            14,
            1,
            true,
            -1.75,
            3.5,
          ),
          0x30343a,
          0.8,
          0,
          [0, y, 0],
        ),
        piece(new BoxGeometry(0.008, 0.03, 0.026), 0xb8bcc0, 0.35, 0.8, [
          side * (wide(y) - 0.001),
          y,
          0.022,
        ]),
      );
    return this.mesh(fuse(parts), 'canvas', canvasLook);
  }

  /** Batting glove over a fist: origin at the wrist, −Y to the fingers, −Z the back of the hand. */
  glove(side: -1 | 1, tone: RGB = 0xe9e6dc): Mesh {
    const parts: BufferGeometry[] = [];
    const roll = (pts: [number, number, number][], r: number, color = tone) => {
      parts.push(piece(tube(pts, r, false, pts.length * 2, 7), color, 0.8));
      for (const p of [pts[0]!, pts.at(-1)!])
        parts.push(piece(new SphereGeometry(r, 7, 5), color, 0.8, 0, p));
    };
    for (let i = 0; i < 4; i += 1) {
      const x = (i - 1.5) * 0.0235;
      // Padded back of the hand, then two sausages bent round each finger.
      roll(
        [
          [x * 0.85, 0.004, -0.024],
          [x, -0.05, -0.032],
        ],
        0.0145,
      );
      roll(
        [
          [x, -0.068, -0.03],
          [x, -0.1, -0.02],
          [x, -0.112, 0.004],
        ],
        0.0142,
      );
      roll(
        [
          [x, -0.108, 0.024],
          [x, -0.092, 0.044],
          [x, -0.07, 0.048],
        ],
        0.0128,
      );
    }
    roll(
      [
        [-side * 0.045, -0.02, -0.006],
        [-side * 0.056, -0.055, 0.012],
        [-side * 0.036, -0.08, 0.034],
      ],
      0.0155,
    );
    // Towelling cuff with two bands.
    parts.push(
      piece(
        new CylinderGeometry(0.044, 0.037, 0.085, 14, 1, true),
        tone,
        0.9,
        0,
        [0, 0.044, 0],
      ),
      piece(
        new CylinderGeometry(0.0445, 0.0425, 0.02, 14, 1, true),
        0x1d3f63,
        0.85,
        0,
        [0, 0.068, 0],
      ),
      piece(
        new CylinderGeometry(0.0415, 0.0395, 0.012, 14, 1, true),
        0x1d3f63,
        0.85,
        0,
        [0, 0.036, 0],
      ),
      piece(
        new TorusGeometry(0.043, 0.0035, 5, 14),
        tone,
        0.9,
        0,
        [0, 0.086, 0],
        rot(Math.PI / 2),
      ),
    );
    return this.mesh(fuse(parts), 'canvas', canvasLook);
  }

  /** Wicketkeeper's glove over an open hand: long padded fingers, a web at the thumb, rubber palm. */
  keeperGlove(side: -1 | 1, tone: RGB = 0xe4dfd0, palm: RGB = 0x2c5a48): Mesh {
    const parts: BufferGeometry[] = [];
    const roll = (pts: [number, number, number][], r: number, color: RGB) => {
      parts.push(piece(tube(pts, r, false, pts.length * 3, 8), color, 0.8));
      for (const p of [pts[0]!, pts.at(-1)!])
        parts.push(piece(new SphereGeometry(r, 8, 6), color, 0.8, 0, p));
    };
    const lump = (
      r: [number, number, number],
      at: [number, number, number],
      color: RGB,
    ) => {
      const g = new SphereGeometry(1, 14, 10);
      g.scale(...r);
      parts.push(piece(g, color, 0.8, 0, at));
    };
    lump([0.055, 0.068, 0.028], [0, -0.055, -0.003], tone);
    lump([0.05, 0.062, 0.026], [0, -0.062, 0.016], palm);
    // Along the joints of an open, easy hand: first finger … little finger.
    const fingers = [
      [
        [-0.029, -0.055, -0.003],
        [-0.029, -0.113, 0.001],
        [-0.033, -0.142, 0.015],
        [-0.036, -0.165, 0.035],
        [-0.038, -0.182, 0.058],
      ],
      [
        [0, -0.055, -0.005],
        [0, -0.115, -0.002],
        [0.005, -0.15, 0.014],
        [0.007, -0.177, 0.035],
        [0.009, -0.198, 0.061],
      ],
      [
        [0.022, -0.055, -0.004],
        [0.022, -0.11, -0.001],
        [0.032, -0.14, 0.011],
        [0.038, -0.163, 0.031],
        [0.041, -0.182, 0.055],
      ],
      [
        [0.042, -0.05, 0],
        [0.044, -0.099, 0.004],
        [0.052, -0.119, 0.015],
        [0.057, -0.133, 0.029],
        [0.061, -0.149, 0.051],
      ],
    ] as const;
    for (const f of fingers) {
      roll(
        f.map(([x, y, z]) => [side * x, y, z]),
        0.0178,
        tone,
      );
      roll(
        f.slice(1).map(([x, y, z]) => [side * x, y + 0.006, z + 0.0085]),
        0.0145,
        palm,
      );
    }
    roll(
      [
        [-side * 0.022, -0.028, 0.004],
        [-side * 0.046, -0.052, 0.027],
        [-side * 0.067, -0.08, 0.05],
        [-side * 0.08, -0.105, 0.07],
      ],
      0.0195,
      tone,
    );
    // The web: a thin sheet from the thumb to the first finger.
    const web = new PlaneGeometry(1, 1, 4, 4);
    const w = web.getAttribute('position');
    for (let i = 0; i < w.count; i += 1) {
      const u = w.getX(i) + 0.5,
        v = 0.5 - w.getY(i);
      // From the thumb's side (u = 0) to the finger's side (u = 1).
      const outer = [0.05 + v * 0.03, -0.056 - v * 0.05, 0.03 + v * 0.038],
        inner = [0.03 + v * 0.008, -0.075 - v * 0.095, 0.008 + v * 0.042];
      const mix = (k: number) => outer[k]! + (inner[k]! - outer[k]!) * u;
      w.setXYZ(
        i,
        -side * mix(0),
        mix(1),
        mix(2) - Math.sin(u * Math.PI) * 0.008,
      );
    }
    web.computeVertexNormals();
    const back = web.clone();
    back.setIndex([...back.getIndex()!.array].reverse());
    back.computeVertexNormals();
    parts.push(piece(web, palm, 0.8), piece(back, palm, 0.8));
    // Stiff gauntlet with a coloured edge.
    parts.push(
      piece(
        new CylinderGeometry(0.058, 0.043, 0.105, 16, 1, true),
        tone,
        0.85,
        0,
        [0, 0.045, 0],
      ),
      piece(
        new CylinderGeometry(0.0592, 0.0555, 0.022, 16, 1, true),
        palm,
        0.85,
        0,
        [0, 0.082, 0],
      ),
      piece(
        new TorusGeometry(0.058, 0.0042, 6, 16),
        tone,
        0.85,
        0,
        [0, 0.097, 0],
        rot(Math.PI / 2),
      ),
    );
    return this.mesh(fuse(parts), 'canvas', canvasLook);
  }

  /** Batting helmet for a head of radius r (origin in its middle): shell, peak, steel grille. */
  helmet(r: number, tone: RGB): Mesh {
    // The rim runs above the brow, down over the ears and round the neck.
    const rim = (a: number) => {
      const c = Math.cos(a);
      return c > 0 ? 0.62 + (0.4 - 0.62) * c ** 0.55 : 0.62 + 0.02 * c;
    };
    const cols = 30,
      rows = 12;
    const at = (a: number, t: number, k = 1): [number, number, number] => {
      const s = Math.sin(t) * r * 1.2 * k;
      return [
        Math.sin(a) * s,
        Math.cos(t) * r * 1.24 * k,
        -Math.cos(a) * s * 1.13 + r * 0.03,
      ];
    };
    const pos: number[] = [],
      index: number[] = [];
    for (let j = 0; j <= rows; j += 1)
      for (let i = 0; i <= cols; i += 1) {
        const a = (i / cols) * Math.PI * 2 - Math.PI;
        pos.push(...at(a, (j / rows) * rim(a) * Math.PI));
        if (i < cols && j < rows) {
          const k = j * (cols + 1) + i;
          index.push(k, k + 1, k + cols + 1, k + 1, k + cols + 2, k + cols + 1);
        }
      }
    const shell = new BufferGeometry();
    shell.setAttribute('position', new Float32BufferAttribute(pos, 3));
    shell.setIndex(index);
    shell.computeVertexNormals();
    // Which way round the faces run follows from the first normal.
    const n = shell.getAttribute('normal'),
      m = (rows >> 1) * (cols + 1) + 3;
    if (n.getX(m) * pos[m * 3]! + n.getZ(m) * pos[m * 3 + 2]! < 0) {
      shell.setIndex(
        index.map((_, i) => index[i - (i % 3) + [0, 2, 1][i % 3]!]!),
      );
      shell.computeVertexNormals();
    }
    const edge = Array.from({ length: 24 }, (_, i) => {
      const a = (i / 24) * Math.PI * 2;
      return at(a, rim(a) * Math.PI, 0.995);
    });
    const parts = [
      piece(shell, tone, 0.34),
      piece(tube(edge, r * 0.045, true, 48, 5), 0x15181c, 0.7),
    ];
    // Air slots and the button on top.
    for (const s of [-1, 1])
      for (const k of [0, 1])
        parts.push(
          piece(
            new BoxGeometry(r * 0.08, r * 0.05, r * 0.5),
            0x0d0f12,
            0.8,
            0,
            [s * r * (0.42 + k * 0.32), r * (1.12 - k * 0.27), r * 0.1],
            rot(0, 0, -s * (0.36 + k * 0.32)),
          ),
        );
    parts.push(
      piece(new SphereGeometry(r * 0.09, 8, 5), tone, 0.4, 0, [
        0,
        r * 1.24,
        r * 0.03,
      ]),
    );
    const peak: Vector3[][] = [];
    for (let i = 0; i <= 8; i += 1) {
      const a = ((i - 4) / 4) * 1.05;
      const inR = r * 1.17,
        out = r * (1.2 + 0.48 * Math.cos(a) ** 1.5);
      const x = Math.sin(a),
        z = -Math.cos(a);
      const y = r * 0.36 - 0.012 * Math.cos(a);
      peak.push([
        new Vector3(x * inR, y + 0.006, z * inR * 1.1),
        new Vector3(x * out, y - 0.016, z * out * 1.1),
        new Vector3(x * out, y - 0.021, z * out * 1.1),
        new Vector3(x * inR, y - 0.003, z * inR * 1.1),
      ]);
    }
    parts.push(piece(loft(peak, 0.5), tone, 0.4));
    for (let k = 0; k < 4; k += 1) {
      const y = -r * (0.02 + k * 0.3);
      const pts: [number, number, number][] = [];
      for (let i = 0; i <= 8; i += 1) {
        const a = ((i - 4) / 4) * 1.4;
        pts.push([
          Math.sin(a) * r * 1.2,
          y - 0.008 * Math.cos(a),
          -Math.cos(a) * r * (1.62 - k * 0.05),
        ]);
      }
      parts.push(piece(tube(pts, 0.0034, false, 16, 5), 0xc9ced2, 0.25, 0.9));
    }
    return this.painted(parts);
  }

  /** Cloth cap or sun hat for the field. */
  cap(r: number, tone: RGB): Mesh {
    const dome = new SphereGeometry(
      r * 1.13,
      18,
      10,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.47,
    );
    dome.scale(1, 0.95, 1.08);
    const brim: Vector3[][] = [];
    for (let i = 0; i <= 8; i += 1) {
      const a = ((i - 4) / 4) * 1.0;
      const inR = r * 1.1,
        out = r * (1.12 + 0.68 * Math.cos(a) ** 1.3);
      const x = Math.sin(a),
        z = -Math.cos(a);
      const y = 0.012 - 0.03 * Math.sin(Math.abs(a));
      brim.push([
        new Vector3(x * inR, y + 0.003, z * inR * 1.06),
        new Vector3(x * out, y - 0.014, z * out * 1.06),
        new Vector3(x * out, y - 0.018, z * out * 1.06),
        new Vector3(x * inR, y - 0.003, z * inR * 1.06),
      ]);
    }
    return this.painted([
      piece(dome, tone, 0.85),
      piece(loft(brim, 0.6), tone, 0.85),
      piece(new SphereGeometry(0.008, 6, 5), tone, 0.8, 0, [0, r * 1.07, 0]),
    ]);
  }

  // ---------------------------------------------------------- rackets and bats

  /** Badminton racket, 0.675 m, grip at the origin. */
  racket(frame: RGB, grip: RGB): Group {
    const g = new Group();
    g.name = 'racket';
    const cy = 0.4625,
      rx = 0.102,
      ry = 0.127;
    const oval: [number, number, number][] = [];
    for (let i = 0; i < 28; i += 1) {
      const a = (i / 28) * Math.PI * 2;
      // Slightly square at the top, like today's rackets.
      const k = 1 + 0.035 * Math.sin(2 * a) ** 2;
      oval.push([Math.sin(a) * rx * k, cy - Math.cos(a) * ry * k, 0]);
    }
    const head = tube(oval, 0.0047, true, 64, 7);
    head.scale(1, 1, 1.25);
    const handle: [number, number][] = [
      [0.0001, -0.082],
      [0.0152, -0.081],
      [0.0156, -0.07],
      [0.0136, -0.062],
    ];
    for (let y = -0.055; y < 0.085; y += 0.012)
      handle.push([0.0132, y], [0.0138, y + 0.009]);
    handle.push([0.0125, 0.092], [0.0085, 0.112], [0.0055, 0.12]);
    g.add(
      this.painted([
        piece(head, frame, 0.28, 0.25),
        piece(
          new CylinderGeometry(0.0034, 0.0037, 0.225, 8),
          0x1d1f24,
          0.3,
          0.3,
          [0, 0.226, 0],
        ),
        piece(
          new CylinderGeometry(0.006, 0.0042, 0.02, 8),
          frame,
          0.3,
          0.2,
          [0, 0.334, 0],
        ),
        piece(lathe(handle, 8), grip, 0.85),
      ]),
    );
    const bed = new Shape();
    for (let i = 0; i <= 32; i += 1) {
      const a = (i / 32) * Math.PI * 2;
      const x = Math.sin(a) * (rx - 0.003),
        y = cy - Math.cos(a) * (ry - 0.003);
      if (i) bed.lineTo(x, y);
      else bed.moveTo(x, y);
    }
    const strings = this.mesh(new ShapeGeometry(bed), 'strings', stringLook);
    strings.castShadow = false;
    strings.renderOrder = 2;
    g.add(strings);
    return g;
  }

  /** Table tennis bat: plywood blade, black and red rubber, flared handle. */
  paddle(): Group {
    const g = new Group();
    g.name = 'paddle';
    const cy = 0.118;
    const outline = (r: number, z: number, cut: number) => {
      const ring: Vector3[] = [];
      for (let i = 0; i < 30; i += 1) {
        const a = (i / 30) * Math.PI * 2;
        const x = Math.sin(a) * (0.075 + r),
          y = cy - Math.cos(a) * (0.079 + r);
        ring.push(new Vector3(x, Math.max(y, cut), z));
      }
      return ring.reverse();
    };
    g.add(
      this.mesh(
        fuse([
          piece(
            loft(
              [
                outline(-0.001, 0.0062, 0.062),
                outline(0, 0.0056, 0.0615),
                outline(0, 0.0034, 0.0615),
              ].reverse(),
              0.5,
            ),
            0x9e1414,
            0.45,
          ),
          piece(
            loft(
              [
                outline(-0.001, -0.0062, 0.062),
                outline(0, -0.0056, 0.0615),
                outline(0, -0.0034, 0.0615),
              ],
              0.5,
            ),
            0x101012,
            0.45,
          ),
        ]),
        'rubber',
        rubberLook,
      ),
    );
    const handle: Vector3[][] = [];
    for (let i = 0; i <= 8; i += 1) {
      const u = i / 8,
        y = -0.052 + 0.104 * u;
      const w = 0.0142 + 0.0042 * (1 - u) ** 2 + (u > 0.9 ? 0.004 : 0),
        d = 0.0112 + 0.0012 * (1 - u);
      const ring: Vector3[] = [];
      for (let j = 0; j < 12; j += 1) {
        const a = (j / 12) * Math.PI * 2;
        const e = (v: number) => Math.sign(v) * Math.abs(v) ** 0.7;
        ring.push(new Vector3(e(Math.cos(a)) * w, y, e(Math.sin(a)) * d));
      }
      handle.push(ring.reverse());
    }
    g.add(
      this.painted([
        piece(
          loft(
            [
              outline(0.0006, 0.0034, 0.036),
              outline(0.0006, -0.0034, 0.036),
            ].reverse(),
            0.4,
          ),
          0xc9a26b,
          0.55,
        ),
        piece(loft(handle, 0.8), 0x8f5a2e, 0.5),
        piece(
          new BoxGeometry(0.0045, 0.1, 0.0252),
          0x24211e,
          0.5,
          0,
          [0, 0, 0],
        ),
      ]),
    );
    return g;
  }

  // ---------------------------------------------------------- table

  /** Competition table with folding frame and wheels, long side along X. */
  table(top: number): Group {
    const g = new Group();
    g.name = 'table';
    const slabs = [-1, 1].map((s) => {
      const b = new BoxGeometry(1.367, 0.022, 1.525);
      b.translate(s * 0.6865, top - 0.011, 0);
      return b.index ? b.toNonIndexed() : b;
    });
    const slab = fuse(slabs);
    slab.deleteAttribute('uv');
    g.add(this.mesh(slab, 'table-top', tableLook));
    const parts: BufferGeometry[] = [];
    const steel = 0x24272c;
    const apron = (x: number, z: number, w: number, d: number) =>
      parts.push(
        piece(new BoxGeometry(w, 0.045, d), steel, 0.45, 0.3, [
          x,
          top - 0.0445,
          z,
        ]),
      );
    for (const s of [-1, 1]) {
      apron(s * 0.6865, 0.72, 1.3, 0.02);
      apron(s * 0.6865, -0.72, 1.3, 0.02);
      apron(s * 1.33, 0, 0.02, 1.45);
      for (const z of [-0.58, 0.58]) {
        // Legs lean outwards to levelling feet.
        parts.push(
          piece(
            rod([s * 1.12, top - 0.05, z], [s * 1.2, 0.03, z], 0.018, 10),
            steel,
            0.4,
            0.4,
          ),
          piece(new CylinderGeometry(0.026, 0.03, 0.03, 12), 0x141416, 0.8, 0, [
            s * 1.2,
            0.015,
            z,
          ]),
          piece(
            rod([s * 0.3, top - 0.05, z], [s * 0.42, 0.075, z], 0.018, 10),
            steel,
            0.4,
            0.4,
          ),
          piece(
            rod([s * 0.95, top - 0.06, z], [s * 0.39, 0.32, z], 0.01, 8),
            0x8d9196,
            0.35,
            0.8,
          ),
        );
        const wheel = new CylinderGeometry(0.05, 0.05, 0.024, 18);
        parts.push(
          piece(wheel, 0x17181a, 0.7, 0, [s * 0.42, 0.05, z], rot(Math.PI / 2)),
          piece(
            new CylinderGeometry(0.022, 0.022, 0.027, 12),
            0xb9bdc1,
            0.35,
            0.7,
            [s * 0.42, 0.05, z],
            rot(Math.PI / 2),
          ),
        );
      }
      parts.push(
        piece(
          rod([s * 1.2, 0.16, -0.58], [s * 1.2, 0.16, 0.58], 0.013, 8),
          steel,
          0.4,
          0.4,
        ),
        piece(
          rod([s * 0.42, 0.12, -0.58], [s * 0.42, 0.12, 0.58], 0.013, 8),
          steel,
          0.4,
          0.4,
        ),
      );
    }
    // Net posts with screw clamps.
    for (const z of [-1, 1])
      parts.push(
        piece(
          new CylinderGeometry(0.008, 0.008, 0.18, 10),
          0x1b3f7c,
          0.4,
          0.4,
          [0, top + 0.068, z * 0.915],
        ),
        piece(new BoxGeometry(0.04, 0.012, 0.17), 0x1b3f7c, 0.45, 0.3, [
          0,
          top + 0.007,
          z * 0.835,
        ]),
        piece(new BoxGeometry(0.04, 0.07, 0.014), 0x1b3f7c, 0.45, 0.3, [
          0,
          top - 0.03,
          z * 0.778,
        ]),
        piece(new CylinderGeometry(0.006, 0.006, 0.05, 8), 0xb9bdc1, 0.3, 0.9, [
          0,
          top - 0.062,
          z * 0.745,
        ]),
        piece(
          new CylinderGeometry(0.014, 0.014, 0.006, 10),
          0xb9bdc1,
          0.3,
          0.9,
          [0, top - 0.088, z * 0.745],
        ),
      );
    g.add(this.painted(parts));
    return g;
  }

  // ---------------------------------------------------------- hoop

  /** Orange steel ring with net hooks and its bracket; ring centre at the origin, board towards +X. */
  ring(radius: number, board: number): Mesh {
    const orange = 0xc4481c;
    const parts = [
      piece(
        new TorusGeometry(radius, 0.0095, 10, 48),
        orange,
        0.42,
        0.35,
        [0, 0, 0],
        rot(Math.PI / 2),
      ),
      piece(new BoxGeometry(0.02, 0.13, 0.17), orange, 0.45, 0.35, [
        board - 0.012,
        -0.02,
        0,
      ]),
      piece(new BoxGeometry(board - radius, 0.012, 0.13), orange, 0.45, 0.35, [
        (board + radius) / 2,
        -0.004,
        0,
      ]),
    ];
    for (const s of [-1, 1])
      parts.push(
        piece(
          rod(
            [board - 0.02, -0.075, s * 0.05],
            [radius * 0.93, -0.012, s * 0.1],
            0.007,
            6,
          ),
          orange,
          0.45,
          0.35,
        ),
      );
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      parts.push(
        piece(
          new TorusGeometry(0.009, 0.0022, 4, 8, Math.PI * 1.4),
          orange,
          0.45,
          0.35,
          [Math.cos(a) * radius, -0.014, Math.sin(a) * radius],
          rot(0, -a, 0),
        ),
      );
    }
    return this.painted(parts);
  }

  dispose() {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.geometries.length = this.materials.length = 0;
    this.shared.clear();
  }
}

/** Triangles drawn by an object and everything in it. */
export function trianglesOf(o: Object3D): number {
  let n = 0;
  o.traverse((x) => {
    if (!(x instanceof Mesh)) return;
    const g = x.geometry as BufferGeometry;
    n += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
  });
  return n;
}
