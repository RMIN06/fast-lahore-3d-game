import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three';
import sports from '../../../data/details/sports.json';
import type { Court } from './courts';
import { paintLook } from './look';
import { fuse, lathe, piece, rod, rot, tube } from './props';
import type { Workshop } from './props';
import type { Sport } from './stands';

// What lies and stands beside a court while a game runs: bags, bottles, cones,
// chairs, a rope round the cricket field, a shamiana, a board with the score.
// Own work; no brands and no names. Places: data/details/sports.json, `things`.

type V = readonly [number, number, number];

const box = (
  size: V,
  color: number,
  at: V,
  rough = 0.6,
  metal = 0,
  turn?: Matrix4,
) => piece(new BoxGeometry(...size), color, rough, metal, at, turn);
const pole = (a: V, b: V, r: number, color: number, metal = 0.4) =>
  piece(rod(a, b, r), color, 0.4, metal);

const DARK = 0x23262b,
  STEEL = 0x9aa1a8,
  WHITE = 0xf1efe6;

/** Every thing stands on the ground at the origin, its front towards −Z. */
const MAKE = {
  bottle: (c: number) => [
    piece(
      lathe(
        [
          [0.0001, 0],
          [0.034, 0.002],
          [0.036, 0.06],
          [0.032, 0.09],
          [0.036, 0.12],
          [0.035, 0.17],
          [0.014, 0.205],
          [0.014, 0.215],
        ],
        14,
      ),
      c,
      0.18,
    ),
    piece(
      new CylinderGeometry(0.016, 0.016, 0.022, 12),
      DARK,
      0.5,
      0,
      [0, 0.226, 0],
    ),
  ],
  bag: (c: number) => [
    piece(
      new CapsuleGeometry(0.15, 0.32, 6, 14),
      c,
      0.85,
      0,
      [0, 0.15, 0],
      rot(0, 0, Math.PI / 2),
    ),
    box([0.02, 0.3, 0.31], DARK, [-0.12, 0.155, 0], 0.7),
    box([0.02, 0.3, 0.31], DARK, [0.12, 0.155, 0], 0.7),
    box([0.42, 0.008, 0.016], STEEL, [0, 0.302, 0], 0.3, 0.7),
    piece(
      tube(
        [
          [-0.12, 0.29, -0.05],
          [-0.08, 0.4, -0.06],
          [0.08, 0.4, -0.06],
          [0.12, 0.29, -0.05],
        ],
        0.011,
      ),
      DARK,
      0.7,
    ),
  ],
  backpack: (c: number) => [
    piece(
      new SphereGeometry(0.2, 16, 12).scale(0.8, 1.12, 0.5),
      c,
      0.85,
      0,
      [0, 0.22, 0],
      rot(-0.14),
    ),
    piece(
      new SphereGeometry(0.13, 14, 10).scale(0.95, 0.9, 0.5),
      c,
      0.8,
      0,
      [0, 0.15, -0.09],
      rot(-0.1),
    ),
    piece(
      tube(
        [
          [-0.05, 0.43, 0.03],
          [0, 0.49, 0.04],
          [0.05, 0.43, 0.03],
        ],
        0.009,
      ),
      DARK,
      0.7,
    ),
  ],
  cone: (c: number) => [
    piece(
      new ConeGeometry(0.095, 0.27, 18, 1, true),
      c,
      0.55,
      0,
      [0, 0.145, 0],
    ),
    piece(
      new CylinderGeometry(0.066, 0.078, 0.04, 18, 1, true),
      WHITE,
      0.5,
      0,
      [0, 0.14, 0],
    ),
    box([0.24, 0.018, 0.24], c, [0, 0.009, 0], 0.6),
  ],
  coolbox: (c: number) => [
    box([0.52, 0.3, 0.32], c, [0, 0.15, 0], 0.45),
    box([0.55, 0.07, 0.35], WHITE, [0, 0.335, 0], 0.4),
    piece(
      tube(
        [
          [-0.2, 0.36, -0.12],
          [-0.17, 0.43, -0.12],
          [0.17, 0.43, -0.12],
          [0.2, 0.36, -0.12],
        ],
        0.012,
      ),
      WHITE,
      0.4,
    ),
  ],
  towel: (c: number) => [
    box([0.42, 0.022, 0.26], c, [0, 0.012, 0], 0.95),
    box([0.42, 0.024, 0.03], WHITE, [0, 0.0125, 0.07], 0.95),
  ],
  chair: (c: number) => [
    box([0.44, 0.03, 0.42], c, [0, 0.43, 0], 0.4),
    box([0.42, 0.4, 0.025], c, [0, 0.68, 0.225], 0.4, 0, rot(0.16)),
    ...[-0.19, 0.19].flatMap((x) => [
      piece(rod([x, 0, -0.2], [x * 0.93, 0.42, -0.17], 0.018), c, 0.4),
      piece(rod([x, 0, 0.22], [x * 0.93, 0.42, 0.17], 0.018), c, 0.4),
      box([0.035, 0.02, 0.36], c, [x * 1.12, 0.63, 0.02], 0.4),
      piece(
        rod([x * 1.12, 0.42, -0.14], [x * 1.12, 0.63, -0.15], 0.014),
        c,
        0.4,
      ),
    ]),
  ],
  table: (c: number) => [
    box([1.2, 0.03, 0.55], c, [0, 0.735, 0], 0.45),
    ...[-0.52, 0.52].flatMap((x) =>
      [-0.21, 0.21].map((z) => pole([x, 0, z], [x, 0.72, z], 0.016, STEEL)),
    ),
  ],
  /** The referee sits 1.35 m above the court. */
  highchair: (c: number) => [
    ...[-1, 1].flatMap((s) => [
      pole([s * 0.42, 0, -0.62], [s * 0.26, 1.42, -0.2], 0.024, c, 0.2),
      pole([s * 0.42, 0, 0.55], [s * 0.26, 1.42, 0.2], 0.024, c, 0.2),
      pole([s * 0.26, 1.42, 0.2], [s * 0.25, 1.95, 0.27], 0.02, c, 0.2),
      pole([s * 0.3, 1.62, -0.2], [s * 0.3, 1.62, 0.22], 0.018, c, 0.2),
    ]),
    ...[0.3, 0.6].map((y) =>
      pole(
        [-0.4 + y * 0.11, y, -0.62 + y * 0.3],
        [0.4 - y * 0.11, y, -0.62 + y * 0.3],
        0.017,
        STEEL,
      ),
    ),
    box([0.56, 0.03, 0.2], STEEL, [0, 0.95, -0.42], 0.6, 0.3),
    box([0.56, 0.04, 0.46], c, [0, 1.42, 0], 0.5),
    box([0.52, 0.3, 0.03], c, [0, 1.82, 0.26], 0.5),
  ],
  ballrack: (c: number) => [
    ...[-0.5, 0.5].flatMap((x) => [
      pole([x, 0, -0.16], [x, 0.95, -0.16], 0.016, c, 0.3),
      pole([x, 0, 0.16], [x, 0.95, 0.16], 0.016, c, 0.3),
    ]),
    ...[0.22, 0.62].flatMap((y) => [
      pole([-0.5, y, -0.12], [0.5, y, -0.12], 0.012, c, 0.3),
      pole([-0.5, y, 0.12], [0.5, y, 0.12], 0.012, c, 0.3),
    ]),
  ],
  flag: (c: number) => [
    pole([0, 0, 0], [0, 1.5, 0], 0.013, WHITE, 0),
    box([0.34, 0.24, 0.006], c, [0.18, 1.36, 0], 0.8, 0, rot(0, 0, -0.08)),
  ],
} satisfies Record<string, (color: number) => BufferGeometry[]>;

export type Thing = keyof typeof MAKE;

interface Plan {
  board?: { kind: string; at: number[]; to: number[] };
  items?: {
    what: string;
    at: number[];
    turn?: number;
    color?: string;
    up?: number;
  }[];
  rope?: { every: number };
  tent?: { at: number[]; size: number[] };
  spare?: { ball: string; at: number[]; up?: number; n: number }[];
}
export const planOf = (sport: Sport): Plan =>
  (sports.things as Partial<Record<Sport, Plan>>)[sport] ?? {};

const world = (c: Court, a: number, b: number) =>
  [
    c.center[0] + c.u[0] * a + c.v[0] * b,
    c.center[1] + c.u[1] * a + c.v[1] * b,
  ] as const;

/** Everything that stands still, in one mesh (one draw call). */
export function equipment(
  sport: Sport,
  court: Court,
  shop: Workshop,
): Mesh | undefined {
  const plan = planOf(sport);
  const parts: BufferGeometry[] = [];
  const m = new Matrix4();
  /** Turn 0 looks along the court towards +u. */
  const along = Math.atan2(-court.u[0], -court.u[1]);
  for (const { what, at, turn = 0, color = '#2f5f9e', up = 0 } of plan.items ??
    []) {
    const [x, z] = world(court, at[0]!, at[1]!);
    m.makeRotationY(along + (turn * Math.PI) / 180).setPosition(
      x,
      court.y + up,
      z,
    );
    for (const g of MAKE[what as Thing](parseInt(color.slice(1), 16)))
      parts.push(g.applyMatrix4(m));
  }
  if (plan.rope) parts.push(...rope(court, plan.rope.every));
  if (!parts.length) return undefined;
  const mesh = shop.mesh(fuse(parts), 'paint', paintLook);
  mesh.name = 'equipment';
  return mesh;
}

/** A thick rope on the boundary, white with red pieces, and small flags. */
function rope(court: Court, every: number): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  const { edge, y } = court;
  let walked = 0,
    flags = 0;
  const colors = [0xc83a2e, 0x2f6fb0, 0xe0b12e, 0x2e8b57];
  edge.forEach((p, i) => {
    const q = edge[(i + 1) % edge.length]!;
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const n = Math.max(1, Math.round(l / 1.5));
    for (let k = 0; k < n; k += 1) {
      const at = (t: number): V => [
        p[0] + (q[0] - p[0]) * t,
        y + 0.035,
        p[1] + (q[1] - p[1]) * t,
      ];
      out.push(
        piece(
          rod(at(k / n), at((k + 1) / n), 0.04, 6),
          k % 4 === 3 ? 0xc2352b : 0xf3f0e6,
          0.8,
        ),
      );
      walked += l / n;
      if (walked < every) continue;
      walked = 0;
      const [x, , z] = at((k + 1) / n);
      const g = MAKE.flag(colors[(flags += 1) % colors.length]!);
      for (const f of g) out.push(f.translate(x, y, z));
    }
  });
  return out;
}

/**
 * Shamiana: the open tent of coloured cloth put up for matches and weddings.
 * The pattern is plain geometry.
 */
export function shamiana(
  court: Court,
  plan: NonNullable<Plan['tent']>,
): {
  mesh: Mesh;
  dispose(): void;
} {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d')!;
  const cloth = ['#a3231f', '#1f4b86', '#d9a521', '#1f6b45'];
  for (let i = 0; i < 4; i += 1) {
    c.fillStyle = cloth[i]!;
    c.fillRect(i * 64, 0, 64, 256);
    for (let y = 0; y < 256; y += 64) {
      c.fillStyle = cloth[(i + 2) % 4]!;
      c.beginPath();
      c.moveTo(i * 64 + 32, y + 6);
      c.lineTo(i * 64 + 58, y + 32);
      c.lineTo(i * 64 + 32, y + 58);
      c.lineTo(i * 64 + 6, y + 32);
      c.fill();
      c.fillStyle = '#f3e7c8';
      c.beginPath();
      c.arc(i * 64 + 32, y + 32, 8, 0, 7);
      c.fill();
    }
    c.fillStyle = '#f3e7c8';
    c.fillRect(i * 64, 0, 3, 256);
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.wrapS = map.wrapT = 1000;
  map.anisotropy = 4;
  const [w, d] = plan.size as [number, number];
  const low = 2.35,
    high = 3.1,
    drop = 0.4;
  const pos: number[] = [],
    uv: number[] = [];
  const quad = (p: V[], t: (readonly [number, number])[]) => {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      pos.push(...p[i]!);
      uv.push(...t[i]!);
    }
  };
  // The roof hangs a little between the ridge and the poles.
  const N = 12,
    M = 8;
  const roof = (i: number, k: number): V => {
    const x = i / N - 0.5,
      z = k / M - 0.5;
    const up = 1 - 2 * Math.max(Math.abs(x), Math.abs(z));
    return [x * w, low + (high - low) * up ** 1.35, z * d];
  };
  for (let i = 0; i < N; i += 1)
    for (let k = 0; k < M; k += 1) {
      const t = (a: number, b: number) =>
        [(a / N) * w * 0.4, (b / M) * d * 0.4] as const;
      quad(
        [roof(i, k), roof(i, k + 1), roof(i + 1, k + 1), roof(i + 1, k)],
        [t(i, k), t(i, k + 1), t(i + 1, k + 1), t(i + 1, k)],
      );
    }
  // Pointed edge all round, and the closed back wall.
  const corner = [
    [-w / 2, -d / 2],
    [w / 2, -d / 2],
    [w / 2, d / 2],
    [-w / 2, d / 2],
  ] as const;
  corner.forEach(([x, z], i) => {
    const [x2, z2] = corner[(i + 1) % 4]!;
    const n = Math.round(Math.hypot(x2 - x, z2 - z) / 0.5);
    for (let k = 0; k < n; k += 1) {
      const at = (t: number, y: number): V => [
        x + (x2 - x) * t,
        y,
        z + (z2 - z) * t,
      ];
      const s = k / n,
        e = (k + 1) / n;
      quad(
        [
          at(s, low),
          at(s, low - drop * 0.6),
          at((s + e) / 2, low - drop),
          at((s + e) / 2, low),
        ],
        [
          [s * 4, 1],
          [s * 4, 0.7],
          [s * 4 + 0.12, 0.6],
          [s * 4 + 0.12, 1],
        ],
      );
      quad(
        [
          at((s + e) / 2, low),
          at((s + e) / 2, low - drop),
          at(e, low - drop * 0.6),
          at(e, low),
        ],
        [
          [s * 4 + 0.12, 1],
          [s * 4 + 0.12, 0.6],
          [s * 4 + 0.25, 0.7],
          [s * 4 + 0.25, 1],
        ],
      );
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const look = new MeshStandardMaterial({
    map,
    roughness: 0.9,
    side: DoubleSide,
  });
  const mesh = new Mesh(g, look);
  mesh.name = 'shamiana';
  mesh.castShadow = mesh.receiveShadow = true;
  const poles = new Mesh(
    fuse([
      // The back is plain, so that the people in front of it are seen.
      box([w, low - 0.3, 0.015], 0xeadfc4, [0, (low + 0.3) / 2, d / 2], 0.95),
      ...corner.flatMap(([x, z]) => [
        pole([x, 0, z], [x, low + 0.06, z], 0.035, 0x7a5a34, 0),
        pole([x, low, z], [x * 1.28, 0, z * 1.3], 0.008, WHITE, 0),
      ]),
    ]),
    paintLook(),
  );
  poles.castShadow = true;
  mesh.add(poles);
  const [x, z] = world(court, plan.at[0]!, plan.at[1]!);
  mesh.position.set(x, court.y, z);
  // The open front looks at the middle of the field.
  mesh.rotation.y = Math.atan2(x - court.center[0], z - court.center[1]);
  return {
    mesh,
    dispose() {
      g.dispose();
      look.dispose();
      map.dispose();
      poles.geometry.dispose();
      (poles.material as MeshStandardMaterial).dispose();
    },
  };
}

/** What a board shows. */
export interface Score {
  left: string;
  right?: string;
  line?: string;
  /** Above the two numbers; for somebody who plays: YOU and THEM. */
  names?: readonly [string, string];
}
const PLAYER = ['YOU', 'THEM'] as const;
const BOARDS = {
  /** On a tripod beside a court, with cards that are turned over. */
  flip: { w: 0.78, h: 0.46, up: 1.02, px: 512 },
  /** On legs, as at the edge of a football field. */
  side: { w: 1.7, h: 0.95, up: 1.15, px: 640 },
  /** Large, for a whole cricket ground. */
  field: { w: 8.4, h: 3.6, up: 2.1, px: 1024 },
} as const;

/** A board that always tells the real score of the running game. */
export class ScoreBoard {
  readonly mesh: Mesh;
  private readonly canvas = document.createElement('canvas');
  private readonly map: CanvasTexture;
  private readonly look: MeshStandardMaterial;
  private readonly frame: Mesh;
  private shown = '';

  constructor(
    court: Court,
    plan: NonNullable<Plan['board']>,
    private readonly read: () => Score,
  ) {
    const kind = plan.kind as keyof typeof BOARDS;
    const { w, h, up, px } = BOARDS[kind];
    this.canvas.width = px;
    this.canvas.height = Math.round((px * h) / w);
    this.map = new CanvasTexture(this.canvas);
    this.map.colorSpace = SRGBColorSpace;
    this.map.anisotropy = 8;
    this.look = new MeshStandardMaterial({
      map: this.map,
      roughness: 0.55,
      emissive: '#ffffff',
      emissiveMap: this.map,
      emissiveIntensity: 0.25,
    });
    const face = new BoxGeometry(w, h, 0.02);
    // Only the front has the writing.
    const uv = face.getAttribute('uv'),
      n = face.getAttribute('normal');
    for (let i = 0; i < uv.count; i += 1)
      if (n.getZ(i) < 0.5) uv.setXY(i, 0.004, 0.004);
    this.mesh = new Mesh(face, this.look);
    this.mesh.name = 'scoreboard';
    this.mesh.castShadow = true;
    const t = Math.max(0.02, w * 0.018),
      low = -up - h / 2;
    const legs =
      kind === 'flip'
        ? [
            pole([0, -h / 2, -0.03], [0, low + 0.5, -0.03], 0.013, DARK),
            ...[0, 2.1, 4.2].map((a) =>
              pole(
                [0, low + 0.55, -0.03],
                [Math.sin(a) * 0.32, low, Math.cos(a) * 0.32 - 0.03],
                0.011,
                DARK,
              ),
            ),
          ]
        : [-1, 1].flatMap((s) => [
            pole(
              [s * w * 0.4, h / 2, -t * 2],
              [s * w * 0.4, low, -t * 2],
              t,
              0x4a4f55,
            ),
            pole(
              [s * w * 0.4, -h / 2, -t * 2],
              [s * w * 0.4, low, -up * 0.42],
              t * 0.7,
              0x4a4f55,
            ),
          ]);
    this.frame = new Mesh(
      fuse([
        ...legs,
        box([w + t * 2, t, 0.04], 0x3a3f45, [0, h / 2, 0]),
        box([w + t * 2, t, 0.04], 0x3a3f45, [0, -h / 2, 0]),
        box([t, h, 0.04], 0x3a3f45, [-w / 2, 0, 0]),
        box([t, h, 0.04], 0x3a3f45, [w / 2, 0, 0]),
      ]),
      paintLook(),
    );
    this.frame.castShadow = true;
    this.mesh.add(this.frame);
    const [x, z] = world(court, plan.at[0]!, plan.at[1]!);
    const [tx, tz] = world(court, plan.to[0]!, plan.to[1]!);
    this.mesh.position.set(x, court.y + up + h / 2, z);
    this.mesh.rotation.y = Math.atan2(tx - x, tz - z);
  }

  /** Draws again when the score has changed; the first time once the game runs. */
  refresh() {
    const { left, right, line, names = PLAYER } = this.read();
    const key = `${left}|${right}|${line}|${names[0]}|${names[1]}`;
    if (key === this.shown) return;
    this.shown = key;
    const { width: w, height: h } = this.canvas;
    const c = this.canvas.getContext('2d')!;
    c.fillStyle = '#10251c';
    c.fillRect(0, 0, w, h);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const write = (
      text: string,
      x: number,
      y: number,
      size: number,
      most: number,
      color: string,
    ) => {
      let s = size;
      do c.font = `800 ${s}px "Arial Narrow", Arial, sans-serif`;
      while (c.measureText(text).width > most && (s -= 3) > 12);
      c.fillStyle = color;
      c.fillText(text, x, y);
    };
    if (right === undefined) {
      write(left, w / 2, h * 0.38, h * 0.52, w * 0.92, '#ffe9a8');
      write(line ?? '', w / 2, h * 0.82, h * 0.2, w * 0.92, '#e9f2ea');
    } else {
      for (const [k, value, name] of [
        [0, left, names[0]],
        [1, right, names[1]],
      ] as const) {
        const x = w * (0.27 + 0.46 * k);
        c.fillStyle = k ? '#7c2a22' : '#1f4f86';
        c.fillRect(x - w * 0.18, h * 0.22, w * 0.36, h * 0.54);
        c.fillStyle = 'rgba(0,0,0,0.35)';
        c.fillRect(x - w * 0.18, h * 0.485, w * 0.36, 3);
        write(value, x, h * 0.5, h * 0.52, w * 0.33, '#ffffff');
        write(name, x, h * 0.12, h * 0.14, w * 0.3, '#e9f2ea');
      }
      write(line ?? '', w / 2, h * 0.88, h * 0.15, w * 0.9, '#ffe9a8');
    }
    this.map.needsUpdate = true;
  }

  dispose() {
    this.map.dispose();
    this.look.dispose();
    this.mesh.geometry.dispose();
    this.frame.geometry.dispose();
    (this.frame.material as MeshStandardMaterial).dispose();
  }
}

/** Places of the spare balls on a rack or on the ground, for `shop.ball`. */
export function spareBalls(sport: Sport, court: Court) {
  return (planOf(sport).spare ?? []).flatMap(({ ball, at, up = 0, n }) =>
    Array.from({ length: n }, (_, i) => {
      const [x, z] = world(court, at[0]! + (i - (n - 1) / 2) * 0.27, at[1]!);
      return { ball, at: new Vector3(x, court.y + up, z), turn: i * 1.7 };
    }),
  );
}
