import * as THREE from 'three';
import type { Vec3 } from '../types';
import { melt, part } from './toy';

// What the boxes are hidden under and behind: things that lie about on every
// campus. The box stands at the origin, whoever comes along comes from +z.

export const COVERS = [
  'carton',
  'buckets',
  'cloth',
  'crate',
  'cone',
  'pot',
] as const;
export type CoverKind = (typeof COVERS)[number];

/** Middle and size of a simple box that stands for a part (m). */
export type Shade = readonly [Vec3, Vec3];

interface Cover {
  /** Parts that stay where they are, and those that make way. */
  fixed?: (lift: number) => THREE.BufferGeometry[];
  loose: (lift: number) => THREE.BufferGeometry[];
  /** What covers the box, roughly: for the test, and for nobody else. */
  shade: (lift: number) => Shade[];
  /** How the loose parts make way; `k` 0..1. */
  move: (g: THREE.Object3D, k: number, lift: number) => void;
  /** Half sizes of what stops a walker; without it one may push through. */
  solid?: (lift: number) => Vec3;
}

const CARD = 0xb08a5a,
  CARD_IN = 0x8d6b42,
  WOOD = 0x9c7447,
  WOOD_OLD = 0x7f5d3a,
  STRAW = 0xd9b95e,
  CLOTH = 0x3f6485,
  BRICK = 0x9a4f3a;
const slab = (w: number, h: number, d: number) =>
  new THREE.BoxGeometry(w, h, d);
const chance = (n: number) => {
  const s = Math.sin(n * 91.7 + 4.1) * 24634.63;
  return s - Math.floor(s);
};

/** A cloth that lies over the box and leaves one corner free. */
function cloth(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 0.9, 26, 24).rotateX(-Math.PI / 2);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i),
      z = p.getZ(i);
    // How far outside the tin, and down it falls.
    const out = Math.max(Math.abs(x) - 0.21, Math.abs(z + 0.01) - 0.16, 0);
    const fall = Math.min(1, out / 0.1),
      // The clock and the spring hold it up.
      top =
        0.29 + 0.15 * Math.exp(-((x + 0.07) ** 2 + (z + 0.02) ** 2) / 0.018),
      fold =
        0.018 * Math.sin(x * 31 + z * 9) + 0.014 * Math.sin(z * 37 - x * 8);
    p.setXYZ(
      i,
      x * (1 - 0.12 * fall),
      Math.max(
        0.012,
        top * (1 - fall * fall * (3 - 2 * fall)) + fold * (0.4 + fall),
      ),
      z * (1 - 0.12 * fall),
    );
  }
  // One corner is turned back.
  const index = [...g.index!.array].filter((_, i, all) => {
    const t = i - (i % 3);
    let x = 0,
      z = 0;
    for (let a = 0; a < 3; a += 1) {
      x += p.getX(all[t + a]!) / 3;
      z += p.getZ(all[t + a]!) / 3;
    }
    return !(x > 0.075 && z > 0.02 && x + z > 0.17);
  });
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const bucket = (x: number, z: number, color: number, ring: number) => [
  part(new THREE.CylinderGeometry(0.15, 0.125, 0.32, 18, 1), color, [
    x,
    0.16,
    z,
  ]),
  part(
    new THREE.TorusGeometry(0.15, 0.009, 5, 18),
    0xd8d8d2,
    [x, 0.32, z],
    [Math.PI / 2, 0, 0],
  ),
  part(new THREE.CylinderGeometry(0.152, 0.146, 0.07, 18, 1, true), ring, [
    x,
    0.2,
    z,
  ]),
  // Paint that ran down.
  part(slab(0.03, 0.11, 0.012), ring, [x + 0.03, 0.26, z + 0.139]),
  part(
    new THREE.TorusGeometry(0.15, 0.005, 4, 16, Math.PI),
    0x8f9498,
    [x, 0.3, z],
    [-0.9, 0, 0],
  ),
];

export const COVER: Record<CoverKind, Cover> = {
  /** A cardboard box put over it; one flap of its front hangs open. */
  carton: {
    loose: () => [
      part(slab(0.66, 0.014, 0.52), CARD, [0, 0.5, 0], [0.03, 0, 0]),
      part(slab(0.66, 0.5, 0.014), CARD, [0, 0.25, -0.26]),
      part(slab(0.014, 0.5, 0.52), CARD_IN, [-0.33, 0.25, 0]),
      part(slab(0.014, 0.5, 0.52), CARD_IN, [0.33, 0.25, 0]),
      part(slab(0.41, 0.5, 0.014), CARD, [-0.125, 0.25, 0.26]),
      part(slab(0.25, 0.48, 0.012), CARD, [0.42, 0.25, 0.34], [0, 0.72, 0]),
      // Tape, and an arrow that nobody has kept to.
      part(slab(0.07, 0.02, 0.525), 0xcdb489, [0, 0.503, 0], [0.03, 0, 0]),
      part(slab(0.03, 0.17, 0.004), 0x5d4327, [-0.17, 0.27, 0.269]),
      part(slab(0.09, 0.03, 0.004), 0x5d4327, [-0.17, 0.36, 0.269]),
    ],
    shade: () => [
      [
        [0, 0.5, 0],
        [0.66, 0.02, 0.52],
      ],
      [
        [-0.33, 0.25, 0],
        [0.014, 0.5, 0.52],
      ],
      [
        [0.33, 0.25, 0],
        [0.014, 0.5, 0.52],
      ],
      [
        [-0.125, 0.25, 0.26],
        [0.41, 0.5, 0.014],
      ],
    ],
    // Over its rear edge.
    move: (g, k) => {
      const a = 1.65 * k;
      g.rotation.x = -a;
      g.position.set(0, 0.26 * Math.sin(a), 0.26 * Math.cos(a) - 0.26);
    },
    solid: () => [0.33, 0.25, 0.26],
  },
  /** Two buckets of paint stand in front of it. */
  buckets: {
    fixed: () => bucket(-0.27, 0.34, 0xdadbd6, 0x2f7f86),
    loose: () => bucket(0.03, 0.38, 0xcfd2ce, 0xd9982b),
    shade: () => [
      [
        [-0.27, 0.16, 0.34],
        [0.27, 0.32, 0.26],
      ],
      [
        [0.03, 0.16, 0.38],
        [0.27, 0.32, 0.26],
      ],
    ],
    move: (g, k) => {
      g.position.set(0.52 * k, 0.05 * Math.sin(k * Math.PI), 0.06 * k);
      g.rotation.z = 0.24 * Math.sin(k * Math.PI);
    },
  },
  cloth: {
    loose: () => [part(cloth(), CLOTH)],
    shade: () => [
      [
        [0, 0.3, -0.05],
        [0.48, 0.03, 0.26],
      ],
      [
        [-0.09, 0.15, 0.2],
        [0.33, 0.3, 0.05],
      ],
      [
        [-0.24, 0.15, 0],
        [0.05, 0.3, 0.4],
      ],
    ],
    move: (g, k) => {
      g.position.set(-0.12 * k, 0.12 * Math.sin(k * Math.PI), -0.62 * k);
      g.scale.set(1 - 0.2 * k, 1 - 0.75 * k, 1 - 0.3 * k);
    },
  },
  /** An old crate with straw; its front leans loose. */
  crate: {
    fixed: () => [
      ...[0, 1, 2].flatMap((i) => [
        part(slab(0.68, 0.115, 0.018), i % 2 ? WOOD : WOOD_OLD, [
          0,
          0.07 + i * 0.145,
          -0.25,
        ]),
        ...[-1, 1].map((s) =>
          part(slab(0.018, 0.115, 0.5), i % 2 ? WOOD_OLD : WOOD, [
            s * 0.34,
            0.07 + i * 0.145,
            0,
          ]),
        ),
      ]),
      ...Array.from({ length: 34 }, (_, i) =>
        part(
          slab(0.2 + 0.12 * chance(i), 0.007, 0.01),
          i % 3 ? STRAW : 0xb9943f,
          [
            (chance(i + 50) - 0.5) * 0.5,
            0.02 + 0.03 * chance(i + 80),
            (chance(i + 90) - 0.5) * 0.42,
          ],
          [0, chance(i + 20) * 3, 0.24 * (chance(i + 30) - 0.5)],
        ),
      ),
    ],
    loose: () => [
      ...[0, 1, 2].map((i) =>
        part(slab(0.68, 0.118, 0.018), i % 2 ? WOOD_OLD : WOOD, [
          i === 1 ? -0.025 : 0,
          0.07 + i * 0.145,
          0.25,
        ]),
      ),
      ...[-1, 1].map((s) =>
        part(slab(0.05, 0.42, 0.02), WOOD_OLD, [s * 0.29, 0.21, 0.268]),
      ),
      ...Array.from({ length: 16 }, (_, i) =>
        part(
          slab(0.16 + 0.1 * chance(i + 7), 0.008, 0.011),
          STRAW,
          [(chance(i + 3) - 0.6) * 0.5, 0.41, 0.19 + 0.09 * chance(i)],
          [0.5 * chance(i + 1), chance(i + 9) * 3, 0.5 * (chance(i + 2) - 0.5)],
        ),
      ),
    ],
    shade: () => [
      ...[0, 1, 2].map((i): Shade => [
        [0, 0.07 + i * 0.145, 0.25],
        [0.68, 0.118, 0.018],
      ]),
      [
        [-0.34, 0.21, 0],
        [0.018, 0.42, 0.5],
      ],
      [
        [0.34, 0.21, 0],
        [0.018, 0.42, 0.5],
      ],
    ],
    // Falls towards the finder.
    move: (g, k) => {
      g.rotation.x = 1.5 * k * k;
      g.position.z = 0.25 * (1 - Math.cos(1.5 * k * k));
      g.position.y = 0.012 + 0.25 * Math.sin(1.5 * k * k);
    },
    solid: () => [0.34, 0.21, 0.26],
  },
  /** A traffic cone, a bit too big, right in front of it. */
  cone: {
    loose: () => [
      part(slab(0.5, 0.035, 0.5), 0x9c3218, [-0.03, 0.018, 0.42]),
      part(
        new THREE.CylinderGeometry(0.035, 0.2, 0.74, 20),
        0xe0501f,
        [-0.03, 0.4, 0.42],
      ),
      part(
        new THREE.CylinderGeometry(0.097, 0.138, 0.15, 20, 1, true),
        0xf1efe8,
        [-0.03, 0.45, 0.42],
      ),
    ],
    shade: () => [
      [
        [-0.03, 0.08, 0.42],
        [0.37, 0.12, 0.3],
      ],
      [
        [-0.03, 0.21, 0.42],
        [0.31, 0.14, 0.25],
      ],
      [
        [-0.03, 0.4, 0.42],
        [0.21, 0.24, 0.18],
      ],
    ],
    move: (g, k) => {
      // Over the left edge of its foot.
      const a = 1.35 * k * k;
      g.rotation.z = a;
      g.position.set(-0.28 + 0.28 * Math.cos(a), 0.28 * Math.sin(a), 0);
    },
  },
  /** On a low wall, behind a pot with a plant. */
  pot: {
    fixed: (lift) => {
      const rows = Math.max(1, Math.round(lift / 0.1)),
        h = lift / rows;
      return Array.from({ length: rows }, (_, r) =>
        [0, 1, 2, 3].map((i) =>
          part(
            slab(0.268, h - 0.012, 0.56 - 0.02 * chance(r * 7 + i)),
            [BRICK, 0xa85b43, 0x8a4634][(r + i) % 3]!,
            [(i - 1.5) * 0.28 + (r % 2 ? 0.03 : -0.03), (r + 0.5) * h, 0.06],
          ),
        ),
      )
        .flat()
        .concat(
          part(slab(1.1, Math.max(0.05, lift - 0.03), 0.5), 0xb3a690, [
            0,
            (lift - 0.02) / 2,
            0.06,
          ]),
        );
    },
    loose: (lift) => [
      part(new THREE.CylinderGeometry(0.15, 0.105, 0.24, 16), 0xb5613c, [
        -0.03,
        lift + 0.12,
        0.24,
      ]),
      part(new THREE.CylinderGeometry(0.165, 0.165, 0.045, 16), 0xa4532f, [
        -0.03,
        lift + 0.225,
        0.24,
      ]),
      ...Array.from({ length: 11 }, (_, i) => {
        const a = i * 2.4,
          r = 0.05 + 0.1 * chance(i);
        return part(
          new THREE.IcosahedronGeometry(0.075 + 0.04 * chance(i + 4), 0).scale(
            1,
            0.7,
            1,
          ),
          [0x3f7a3a, 0x2f6431, 0x5a8f45][i % 3]!,
          [
            -0.05 + Math.cos(a) * r,
            lift + 0.31 + 0.15 * chance(i + 8),
            0.24 + Math.sin(a) * r,
          ],
          [i, i * 2, 0],
        );
      }),
    ],
    shade: (lift) => [
      [
        [0, lift / 2 - 0.02, 0.06],
        [1.1, lift, 0.5],
      ],
      [
        [-0.03, lift + 0.12, 0.24],
        [0.28, 0.25, 0.26],
      ],
      [
        [-0.05, lift + 0.36, 0.24],
        [0.3, 0.22, 0.3],
      ],
    ],
    move: (g, k) => {
      g.position.set(-0.36 * k, 0.03 * Math.sin(k * Math.PI), 0);
    },
    solid: (lift) => [0.55, lift / 2, 0.28],
  },
};

/** The shared paint of all covers. */
export const coverSkin = () =>
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
    side: THREE.DoubleSide,
  });

/** One cover standing in the campus. */
export class CoverUp {
  readonly group = new THREE.Group();
  private readonly loose = new THREE.Group();
  private readonly made: THREE.BufferGeometry[] = [];

  constructor(
    parent: THREE.Object3D,
    skin: THREE.Material,
    private readonly kind: CoverKind,
    at: Readonly<Vec3>,
    /** Turned so that its front looks at whoever comes. */
    yaw: number,
    private readonly lift: number,
  ) {
    const { fixed, loose } = COVER[kind];
    const add = (to: THREE.Object3D, parts: THREE.BufferGeometry[]) => {
      const g = melt(parts),
        mesh = new THREE.Mesh(g, skin);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.shared = true;
      this.made.push(g);
      to.add(mesh);
    };
    if (fixed) add(this.group, fixed(lift));
    add(this.loose, loose(lift));
    this.group.add(this.loose);
    this.group.position.set(...at);
    this.group.rotation.y = yaw;
    parent.add(this.group);
  }
  /** 0 hides, 1 out of the way. */
  open(k: number) {
    COVER[this.kind].move(this.loose, k, this.lift);
  }
  dispose() {
    this.made.forEach((g) => g.dispose());
    this.group.removeFromParent();
  }
}

/** How much of the tin is free from `eye` (local coordinates), 0..1. */
export function freeShare(
  shades: readonly Shade[],
  size: { wide: number; high: number; deep: number },
  lift: number,
  eye: Readonly<Vec3>,
): number {
  let seen = 0,
    all = 0;
  const free = (p: Vec3) =>
    !shades.some(([m, s]) => {
      let from = 0,
        to = 1;
      for (let a = 0; a < 3; a += 1) {
        const d = p[a]! - eye[a]!,
          lo = m[a]! - s[a]! / 2 - eye[a]!,
          hi = m[a]! + s[a]! / 2 - eye[a]!;
        if (Math.abs(d) < 1e-9) {
          if (lo > 0 || hi < 0) return false;
          continue;
        }
        from = Math.max(from, Math.min(lo / d, hi / d));
        to = Math.min(to, Math.max(lo / d, hi / d));
      }
      return from < to && from < 0.999;
    });
  // Its front as one sees it: 20 by 12 points.
  for (let i = 0; i < 20; i += 1)
    for (let j = 0; j < 12; j += 1) {
      all += 1;
      if (
        free([
          ((i + 0.5) / 20 - 0.5) * size.wide,
          lift + ((j + 0.5) / 12) * size.high,
          size.deep / 2,
        ])
      )
        seen += 1;
    }
  return seen / all;
}
