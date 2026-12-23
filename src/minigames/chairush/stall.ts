import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { paintLook } from '../sports/look';
import { fuse, lathe, piece, rod, rot, tube } from '../sports/props';
import { CASH, SHELF, TIME } from './rules';
import type { Cash, Food, Pan } from './rules';

// The tea counter seen from behind: burners, pans, oil, griddle, jars, the
// shelf, the money. It stands where one piece of the cafe's food counter
// stands, in that piece's frame: x to the right, y up from the floor, z towards
// the person who works here; customers are at −z. Own work.

export const TOP = 0.9;
export const AT = {
  oil: [-0.74, -0.01],
  griddle: [-0.3, -0.01],
  pans: [
    [0.14, -0.01],
    [0.52, -0.01],
  ],
  ice: [0.98, -0.03],
  milk: [0.02, 0.28],
  leaves: [0.27, 0.28],
  sugar: [0.48, 0.28],
  cash: [
    [0.76, 0.28],
    [0.9, 0.28],
    [1.04, 0.28],
    [1.18, 0.28],
  ],
  bin: [-0.92, 0.3],
  shelf: (i: number) => [-0.8 + i * 0.235, -0.3] as const,
} as const;
export const SHELF_TOP = TOP + 0.075;

const STEEL = 0xb9bec2,
  DARK = 0x24272a;
type XYZ = readonly [number, number, number];
const box = (
  w: number,
  h: number,
  d: number,
  color: number,
  at: XYZ,
  rough = 0.6,
  metal = 0,
  r = 0.004,
  turn?: THREE.Matrix4,
) =>
  piece(new RoundedBoxGeometry(w, h, d, 2, r), color, rough, metal, at, turn);
const turned = (
  rows: readonly (readonly [number, number])[],
  color: number,
  at: XYZ,
  rough = 0.5,
  metal = 0,
  around = 28,
) => piece(lathe(rows, around), color, rough, metal, at);

export const TEA_COLOR: Record<'chai' | 'karak' | 'pheeki', number> = {
  chai: 0xb87842,
  karak: 0x8a4a1f,
  pheeki: 0xd0a272,
};

/** Glass of tea on a small saucer; the saucer tells the teas apart. */
function teaGlass(tea: keyof typeof TEA_COLOR) {
  const rim = { chai: 0xf2efe6, karak: 0xb5301f, pheeki: 0x3f8f5a }[tea];
  return [
    turned(
      [
        [0.0001, 0],
        [0.026, 0],
        [0.046, 0.008],
        [0.05, 0.012],
        [0.045, 0.0125],
        [0.0001, 0.006],
      ],
      rim,
      [0, 0, 0],
      0.25,
    ),
    turned(
      [
        [0.0001, 0.007],
        [0.021, 0.007],
        [0.0225, 0.02],
        [0.0265, 0.066],
        [0.0001, 0.066],
      ],
      TEA_COLOR[tea],
      [0, 0, 0],
      0.12,
    ),
    turned(
      [
        [0.0265, 0.064],
        [0.0285, 0.083],
        [0.0278, 0.083],
        [0.0258, 0.066],
      ],
      0xdfe9ea,
      [0, 0, 0],
      0.08,
    ),
    // Light froth at the edge.
    piece(
      new THREE.TorusGeometry(0.0235, 0.0022, 6, 24),
      0xe6c49a,
      0.7,
      0,
      [0, 0.066, 0],
      rot(Math.PI / 2),
    ),
  ];
}
function samosaParts(color: number, at: XYZ = [0, 0, 0], turn = 0) {
  // A plump pyramid with a pinched seam.
  const g = new THREE.ConeGeometry(0.046, 0.062, 3, 5).toNonIndexed();
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i),
      k = 1 + 0.32 * Math.sin(((y + 0.031) / 0.062) * Math.PI);
    p.setXYZ(i, x * k, y, z * k);
  }
  g.computeVertexNormals();
  return [
    piece(g, color, 0.55, 0, [0, 0.031, 0]),
    ...[0, 1, 2].map((i) => {
      const a = (i * Math.PI * 2) / 3 + Math.PI / 6 + Math.PI / 3;
      return piece(
        rod(
          [Math.sin(a) * 0.046, 0.003, Math.cos(a) * 0.046],
          [0, 0.062, 0],
          0.0035,
          5,
        ),
        color,
        0.6,
      );
    }),
  ].map((x) => {
    x.applyMatrix4(rot(0, turn, 0));
    x.translate(at[0], at[1], at[2]);
    return x;
  });
}
const plate = (at: XYZ, r = 0.075) =>
  turned(
    [
      [0.0001, 0],
      [r * 0.6, 0],
      [r * 0.95, 0.009],
      [r, 0.013],
      [r * 0.94, 0.0125],
      [r * 0.55, 0.004],
      [0.0001, 0.004],
    ],
    0xeef0ee,
    at,
    0.22,
  );
/** Flat bread with brown spots; drawn pale, the material tints it. */
function parathaParts(at: XYZ, r: number) {
  const parts = [
    turned(
      [
        [0.0001, 0],
        [r * 0.97, 0],
        [r, 0.004],
        [r * 0.96, 0.008],
        [0.0001, 0.0085],
      ],
      0xe3b872,
      at,
      0.6,
      0,
      30,
    ),
  ];
  for (let i = 0; i < 17; i += 1) {
    const a = i * 2.39996,
      d = r * 0.88 * Math.sqrt((i + 0.5) / 17),
      s = 0.007 + 0.006 * ((i * 0.37) % 1);
    for (const y of [0.0087, -0.0003])
      parts.push(
        piece(
          new THREE.CircleGeometry(s, 9),
          0x8a4a1c,
          0.7,
          0,
          [at[0] + Math.cos(a) * d, at[1] + y, at[2] + Math.sin(a) * d],
          rot(y > 0 ? -Math.PI / 2 : Math.PI / 2),
        ),
      );
  }
  return parts;
}
const BOTTLES = [0xb3201b, 0xd9741a, 0x2f8a3a, 0x3a2016];
const bottle = (at: XYZ, color: number, cap = 0xd8d8d2) => [
  turned(
    [
      [0.0001, 0],
      [0.027, 0],
      [0.029, 0.006],
      [0.029, 0.045],
      [0.026, 0.06],
      [0.029, 0.08],
      [0.029, 0.115],
      [0.013, 0.16],
      [0.0115, 0.19],
      [0.0001, 0.19],
    ],
    color,
    at,
    0.12,
    0,
    18,
  ),
  turned(
    [
      [0.0295, 0.048],
      [0.0295, 0.078],
      [0.027, 0.078],
    ],
    0xf3efe2,
    at,
    0.5,
    0,
    18,
  ),
  turned(
    [
      [0.014, 0.186],
      [0.0145, 0.198],
      [0.0001, 0.2],
    ],
    cap,
    at,
    0.4,
    0.3,
    14,
  ),
];

function foodParts(food: Food): THREE.BufferGeometry[] {
  if (food === 'samosa')
    return [
      plate([0, 0, 0], 0.07),
      ...samosaParts(0xc98232, [0, 0.005, 0], 0.4),
    ];
  if (food === 'paratha')
    return [plate([0, 0, 0], 0.095), ...parathaParts([0, 0.007, 0], 0.082)];
  if (food === 'drink') return bottle([0, 0, 0], BOTTLES[0]!);
  return teaGlass(food);
}

function flameGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 14; i += 1) {
    const a = (i / 14) * Math.PI * 2;
    parts.push(
      piece(
        new THREE.ConeGeometry(0.0075, 0.034, 6),
        i % 3 ? 0x3f7dff : 0x79b4ff,
        1,
        0,
        [Math.cos(a) * 0.062, 0.017, Math.sin(a) * 0.062],
      ),
    );
  }
  return fuse(parts);
}

const NOTE: Record<Cash, string> = {
  10: '#b98d3a',
  20: '#c4622d',
  50: '#6a4b8f',
  100: '#a03038',
};
/** Plain play money: a colour and a number. */
function moneyTexture(value: Cash, coin: boolean) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = coin ? 128 : 224;
  const c = canvas.getContext('2d')!,
    h = canvas.height;
  if (coin) {
    c.fillStyle = '#d5b45a';
    c.fillRect(0, 0, 128, 128);
    c.beginPath();
    c.arc(64, 64, 52, 0, 7);
    c.lineWidth = 5;
    c.strokeStyle = '#8f6f22';
    c.stroke();
  } else {
    c.fillStyle = NOTE[value];
    c.fillRect(0, 0, 128, h);
    c.fillStyle = '#fff4dc';
    c.globalAlpha = 0.9;
    c.fillRect(12, 12, 104, h - 24);
    c.globalAlpha = 0.35;
    c.strokeStyle = NOTE[value];
    c.lineWidth = 3;
    for (let r = 14; r < 90; r += 9) {
      c.beginPath();
      c.arc(64, h / 2, r, 0, 7);
      c.stroke();
    }
    c.globalAlpha = 1;
  }
  c.fillStyle = coin ? '#5f4712' : NOTE[value];
  c.font = `800 ${value === 100 ? 54 : 62}px sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(String(value), 64, h / 2 + 4);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const mixColor = new THREE.Color(),
  RAW = new THREE.Color(0xf6e3bd),
  GOLD = new THREE.Color(0xc98232),
  COAL = new THREE.Color(0x1d1512),
  MILK = new THREE.Color(0xf4efe4);
/** Pale, golden, then dark. */
const cooked = (t: number, ready: number, burnt: number, out: THREE.Color) => {
  if (t < ready) return out.copy(RAW).lerp(GOLD, (t / ready) ** 1.4);
  return out
    .copy(GOLD)
    .lerp(
      COAL,
      Math.min(1, Math.max(0, (t - ready * 1.15) / (burnt - ready * 1.15))) **
        1.5,
    );
};

interface PanView {
  root: THREE.Group;
  liquid: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  leaves: THREE.Mesh;
  sugar: THREE.Mesh;
  flame: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
}

export class Stall {
  readonly root = new THREE.Group();
  readonly foods: Record<Food, THREE.BufferGeometry>;
  readonly paint = paintLook();
  private readonly own = new Set<{ dispose(): void }>();
  readonly shelf: THREE.Mesh[] = [];
  readonly pans: PanView[] = [];
  readonly money: THREE.Mesh[] = [];
  private readonly samosas: THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >[] = [];
  private readonly bread: THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >;
  private readonly oil: THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >;
  private readonly burners: PanView['flame'][] = [];
  private flip = 1;
  private clock = 0;

  constructor() {
    this.root.name = 'tea-counter';
    this.own.add(this.paint);
    this.root.add(this.mesh(this.build()));
    this.foods = Object.fromEntries(
      (['chai', 'karak', 'pheeki', 'samosa', 'paratha', 'drink'] as const).map(
        (f) => {
          const g = fuse(foodParts(f));
          this.own.add(g);
          return [f, g];
        },
      ),
    ) as Record<Food, THREE.BufferGeometry>;
    for (let i = 0; i < SHELF; i += 1) {
      const m = new THREE.Mesh(this.foods.chai, this.paint);
      const [x, z] = AT.shelf(i);
      m.position.set(x, SHELF_TOP, z);
      m.visible = false;
      this.shelf.push(m);
      this.root.add(m);
    }
    const flame = flameGeometry();
    this.own.add(flame);
    const fire = (x: number, z: number) => {
      const f = new THREE.Mesh(
        flame,
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
        }),
      );
      this.own.add(f.material);
      f.position.set(x, TOP + 0.012, z);
      f.visible = false;
      this.root.add(f);
      return f;
    };
    // Tea pans.
    const potGeometry = fuse(this.pot()),
      surface = new THREE.CircleGeometry(0.098, 36).rotateX(-Math.PI / 2),
      crumbs = fuse(this.crumbs(0x4a2412, 70, 0.0032)),
      grains = fuse(this.crumbs(0xffffff, 60, 0.0026));
    [potGeometry, surface, crumbs, grains].forEach((g) => this.own.add(g));
    for (const [x, z] of AT.pans) {
      const root = new THREE.Group();
      root.position.set(x, TOP + 0.046, z);
      const liquid = new THREE.Mesh(
        surface,
        new THREE.MeshStandardMaterial({ roughness: 0.18 }),
      );
      this.own.add(liquid.material);
      const leaves = new THREE.Mesh(crumbs, this.paint),
        sugar = new THREE.Mesh(grains, this.paint);
      root.add(new THREE.Mesh(potGeometry, this.paint), liquid, leaves, sugar);
      this.root.add(root);
      this.pans.push({ root, liquid, leaves, sugar, flame: fire(x, z) });
    }
    // Hot oil with two samosas, and the griddle with one paratha.
    this.oil = new THREE.Mesh(
      new THREE.CircleGeometry(0.148, 40).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xc98a1c, roughness: 0.08 }),
    );
    this.own.add(this.oil.geometry).add(this.oil.material);
    this.oil.position.set(AT.oil[0], TOP + 0.092, AT.oil[1]);
    this.root.add(this.oil);
    const s = fuse(samosaParts(0xffffff));
    this.own.add(s);
    for (const d of [-1, 1]) {
      const m = new THREE.Mesh(s, paintLook());
      this.own.add(m.material);
      m.position.set(AT.oil[0] + d * 0.058, TOP + 0.07, AT.oil[1] + d * 0.02);
      m.rotation.y = d;
      m.visible = false;
      this.samosas.push(m as (typeof this.samosas)[number]);
      this.root.add(m);
    }
    const p = fuse(parathaParts([0, -0.004, 0], 0.13));
    this.own.add(p);
    this.bread = new THREE.Mesh(p, paintLook());
    this.own.add(this.bread.material);
    this.bread.visible = false;
    this.root.add(this.bread);
    this.burners.push(
      fire(AT.oil[0], AT.oil[1]),
      fire(AT.griddle[0], AT.griddle[1]),
    );
    this.burners.forEach((b) => (b.visible = true));
    this.coins();
  }

  private mesh(parts: THREE.BufferGeometry[]) {
    const g = fuse(parts);
    this.own.add(g);
    const m = new THREE.Mesh(g, this.paint);
    m.receiveShadow = true;
    return m;
  }

  private pot() {
    return [
      turned(
        [
          [0.0001, 0],
          [0.095, 0],
          [0.103, 0.008],
          [0.106, 0.1],
          [0.111, 0.106],
          [0.108, 0.108],
          [0.1025, 0.102],
          [0.099, 0.01],
          [0.0001, 0.006],
        ],
        0xc3c7c9,
        [0, 0, 0],
        0.28,
        0.85,
        40,
      ),
      // Handle towards the cook.
      piece(
        tube(
          [
            [0.02, 0.088, 0.104],
            [0.03, 0.098, 0.15],
            [0.045, 0.106, 0.235],
          ],
          0.0085,
          false,
          10,
          8,
        ),
        0x1c1a19,
        0.5,
      ),
    ];
  }
  private crumbs(color: number, n: number, size: number) {
    return Array.from({ length: n }, (_, i) => {
      const a = i * 2.39996,
        r = 0.084 * Math.sqrt((i + 0.5) / n) * (0.8 + 0.2 * Math.sin(i * 7));
      return piece(
        new THREE.TetrahedronGeometry(size),
        color,
        0.8,
        0,
        [Math.cos(a) * r, 0.0015, Math.sin(a) * r],
        rot(i, i * 2, 0),
      );
    });
  }

  private build(): THREE.BufferGeometry[] {
    const parts = [
      // Steel body with a dark foot, doors on the cook's side.
      box(3.6, 0.8, 0.78, STEEL, [0, 0.47, 0], 0.38, 0.8, 0.01),
      box(3.52, 0.08, 0.7, DARK, [0, 0.04, 0], 0.8),
      box(3.6, 0.032, 0.84, 0xc9cdd0, [0, TOP - 0.016, 0], 0.3, 0.85, 0.008),
      // Raised edge towards the customers.
      box(3.6, 0.05, 0.02, 0xc9cdd0, [0, TOP + 0.02, -0.41], 0.3, 0.85),
    ];
    for (const x of [-1.35, -0.45, 0.45, 1.35]) {
      parts.push(
        box(0.84, 0.62, 0.012, 0xaab0b4, [x, 0.46, 0.394], 0.36, 0.8, 0.005),
        piece(
          rod([x - 0.2, 0.7, 0.42], [x + 0.2, 0.7, 0.42], 0.008),
          0xdadddf,
          0.25,
          0.9,
        ),
      );
    }
    // The shelf on which ready things wait: wood on steel feet.
    const [x0] = AT.shelf(0),
      [x1] = AT.shelf(SHELF - 1);
    parts.push(
      box(
        x1 - x0 + 0.26,
        0.02,
        0.2,
        0x9a6235,
        [(x0 + x1) / 2, SHELF_TOP - 0.01, -0.3],
        0.5,
        0,
        0.006,
      ),
    );
    for (let i = 0; i < SHELF; i += 1) {
      const [x, z] = AT.shelf(i);
      parts.push(
        piece(
          new THREE.RingGeometry(0.068, 0.072, 36),
          0xe9cfa0,
          0.7,
          0,
          [x, SHELF_TOP + 0.0006, z],
          rot(-Math.PI / 2),
        ),
      );
    }
    for (const x of [x0 - 0.08, (x0 + x1) / 2, x1 + 0.08])
      for (const z of [-0.37, -0.23])
        parts.push(
          piece(
            rod([x, TOP, z], [x, SHELF_TOP - 0.015, z], 0.009),
            0xc9cdd0,
            0.3,
            0.85,
          ),
        );
    // The stove: one enamel plate with four burners.
    parts.push(
      box(
        1.62,
        0.014,
        0.36,
        0x2b2f33,
        [-0.11, TOP + 0.007, -0.01],
        0.3,
        0.2,
        0.006,
      ),
    );
    for (const [x, z] of [AT.oil, AT.griddle, ...AT.pans]) {
      parts.push(
        turned(
          [
            [0.0001, 0],
            [0.055, 0],
            [0.055, 0.012],
            [0.03, 0.02],
            [0.0001, 0.02],
          ],
          0x15171a,
          [x, TOP + 0.012, z],
          0.6,
          0.3,
        ),
        // Knob in front of it.
        piece(
          new THREE.CylinderGeometry(0.017, 0.019, 0.022, 18),
          0xd6d9db,
          0.3,
          0.7,
          [x, TOP - 0.018, 0.425],
          rot(Math.PI / 2),
        ),
      );
      for (let k = 0; k < 4; k += 1) {
        const a = (k * Math.PI) / 2 + Math.PI / 4;
        parts.push(
          box(
            0.075,
            0.008,
            0.01,
            0x191b1d,
            [x + Math.cos(a) * 0.09, TOP + 0.042, z + Math.sin(a) * 0.09],
            0.6,
            0.4,
            0.002,
            rot(0, -a, 0),
          ),
          piece(
            rod(
              [x + Math.cos(a) * 0.122, TOP + 0.012, z + Math.sin(a) * 0.122],
              [x + Math.cos(a) * 0.122, TOP + 0.044, z + Math.sin(a) * 0.122],
              0.005,
            ),
            0x191b1d,
            0.6,
            0.4,
          ),
        );
      }
    }
    // Oil pan with two ears.
    const [ox, oz] = AT.oil;
    parts.push(
      turned(
        [
          [0.0001, 0],
          [0.07, 0.004],
          [0.13, 0.03],
          [0.162, 0.07],
          [0.172, 0.074],
          [0.168, 0.078],
          [0.156, 0.072],
          [0.12, 0.034],
          [0.0001, 0.008],
        ],
        0x3a3d40,
        [ox, TOP + 0.045, oz],
        0.4,
        0.7,
        40,
      ),
    );
    for (const s of [-1, 1])
      parts.push(
        piece(
          new THREE.TorusGeometry(0.03, 0.006, 8, 16, Math.PI),
          0x3a3d40,
          0.4,
          0.7,
          [ox + s * 0.17, TOP + 0.118, oz],
          rot(0, 0, (-s * Math.PI) / 2),
        ),
      );
    // Griddle.
    const [gx, gz] = AT.griddle;
    parts.push(
      turned(
        [
          [0.0001, 0],
          [0.15, 0.004],
          [0.168, 0.014],
          [0.17, 0.018],
          [0.162, 0.017],
          [0.148, 0.009],
          [0.0001, 0.006],
        ],
        0x1d1f21,
        [gx, TOP + 0.046, gz],
        0.42,
        0.55,
        44,
      ),
    );
    // Trays in front: samosas to fry, balls of dough, a rolling pin.
    const tray = (x: number, w: number) => [
      box(w, 0.012, 0.17, 0xc6cacc, [x, TOP + 0.006, 0.28], 0.3, 0.85),
      box(w, 0.02, 0.008, 0xc6cacc, [x, TOP + 0.015, 0.363], 0.3, 0.85, 0.002),
      box(w, 0.02, 0.008, 0xc6cacc, [x, TOP + 0.015, 0.197], 0.3, 0.85, 0.002),
    ];
    parts.push(...tray(-0.66, 0.3), ...tray(-0.28, 0.32));
    for (let i = 0; i < 6; i += 1)
      parts.push(
        ...samosaParts(
          0xeed8ae,
          [
            -0.755 + (i % 3) * 0.095,
            TOP + 0.012,
            0.243 + Math.floor(i / 3) * 0.08,
          ],
          i * 1.3,
        ),
      );
    for (let i = 0; i < 6; i += 1) {
      const ball = new THREE.SphereGeometry(0.026, 16, 12);
      ball.scale(1, 0.75, 1);
      parts.push(
        piece(ball, 0xefe0bd, 0.75, 0, [
          -0.395 + (i % 3) * 0.062,
          TOP + 0.03,
          0.25 + Math.floor(i / 3) * 0.062,
        ]),
      );
    }
    parts.push(
      turned(
        [
          [0.0001, -0.075],
          [0.008, -0.075],
          [0.009, -0.052],
          [0.015, -0.048],
          [0.0165, 0],
          [0.015, 0.048],
          [0.009, 0.052],
          [0.008, 0.075],
          [0.0001, 0.075],
        ],
        0xb07a45,
        [0, 0, 0],
        0.55,
        0,
        16,
      )
        .applyMatrix4(rot(Math.PI / 2, 0.15, 0))
        .translate(-0.175, TOP + 0.03, 0.28),
    );
    // Milk jug, jar of leaves, jar of sugar with spoons.
    const [mx, mz] = AT.milk;
    parts.push(
      turned(
        [
          [0.0001, 0],
          [0.052, 0],
          [0.058, 0.01],
          [0.055, 0.1],
          [0.043, 0.135],
          [0.05, 0.168],
          [0.047, 0.168],
          [0.04, 0.135],
          [0.0001, 0.13],
        ],
        0xd2d6d8,
        [mx, TOP, mz],
        0.24,
        0.85,
      ),
      piece(
        new THREE.CircleGeometry(0.041, 26),
        0xf7f3e8,
        0.3,
        0,
        [mx, TOP + 0.14, mz],
        rot(-Math.PI / 2),
      ),
      piece(
        tube(
          [
            [mx + 0.046, TOP + 0.15, mz],
            [mx + 0.09, TOP + 0.14, mz],
            [mx + 0.09, TOP + 0.06, mz],
            [mx + 0.055, TOP + 0.035, mz],
          ],
          0.0065,
          false,
          14,
          8,
        ),
        0xd2d6d8,
        0.24,
        0.85,
      ),
    );
    const jar = (
      [x, z]: readonly [number, number],
      inside: number,
      band: number,
    ) => {
      parts.push(
        turned(
          [
            [0.0001, 0],
            [0.05, 0],
            [0.054, 0.008],
            [0.054, 0.082],
            [0.0001, 0.086],
          ],
          inside,
          [x, TOP, z],
          0.85,
        ),
        turned(
          [
            [0.0548, 0.03],
            [0.0548, 0.062],
            [0.053, 0.062],
          ],
          band,
          [x, TOP, z],
          0.5,
        ),
        turned(
          [
            [0.054, 0.08],
            [0.057, 0.104],
            [0.055, 0.106],
            [0.0525, 0.084],
          ],
          0xdde7e8,
          [x, TOP, z],
          0.1,
        ),
        piece(
          rod(
            [x - 0.01, TOP + 0.075, z - 0.01],
            [x + 0.045, TOP + 0.165, z + 0.02],
            0.0038,
          ),
          0xdadddf,
          0.25,
          0.9,
        ),
      );
    };
    jar(AT.leaves, 0x3a2015, 0x2f6b46);
    jar(AT.sugar, 0xf6f4ee, 0x2f5d9a);
    // Ice box full of bottles.
    const [ix, iz] = AT.ice;
    parts.push(
      box(0.4, 0.13, 0.012, 0x1f5fa8, [ix, TOP + 0.065, iz - 0.15], 0.45),
      box(0.4, 0.13, 0.012, 0x1f5fa8, [ix, TOP + 0.065, iz + 0.15], 0.45),
      box(0.012, 0.13, 0.31, 0x1f5fa8, [ix - 0.2, TOP + 0.065, iz], 0.45),
      box(0.012, 0.13, 0.31, 0x1f5fa8, [ix + 0.2, TOP + 0.065, iz], 0.45),
      box(0.41, 0.014, 0.32, 0xeaf0f4, [ix, TOP + 0.007, iz], 0.5),
    );
    for (let i = 0; i < 8; i += 1)
      parts.push(
        ...bottle(
          [
            ix - 0.14 + (i % 4) * 0.093,
            TOP + 0.02,
            iz - 0.07 + Math.floor(i / 4) * 0.13,
          ],
          BOTTLES[(i * 3) % 4]!,
        ),
      );
    for (let i = 0; i < 46; i += 1) {
      const a = (i * 0.618) % 1,
        b = (i * 0.383) % 1;
      parts.push(
        box(
          0.03,
          0.026,
          0.03,
          0xd5ebf5,
          [
            ix - 0.18 + a * 0.36,
            TOP + 0.085 + 0.018 * ((i * 0.77) % 1),
            iz - 0.13 + b * 0.26,
          ],
          0.08,
          0,
          0.006,
          rot(i, i * 2.1, i * 0.7),
        ),
      );
    }
    // Money tray with four places.
    parts.push(
      box(0.6, 0.012, 0.2, 0x5b3a22, [0.97, TOP + 0.006, 0.28], 0.55),
      ...[0.69, 0.83, 0.97, 1.11, 1.25].map((x) =>
        box(
          0.008,
          0.026,
          0.2,
          0x6d4729,
          [x, TOP + 0.018, 0.28],
          0.55,
          0,
          0.002,
        ),
      ),
      ...[0.18, 0.38].map((z) =>
        box(
          0.57,
          0.026,
          0.008,
          0x6d4729,
          [0.97, TOP + 0.018, z],
          0.55,
          0,
          0.002,
        ),
      ),
    );
    // A bucket for what went wrong, and a cloth.
    const [bx, bz] = AT.bin;
    parts.push(
      turned(
        [
          [0.0001, 0],
          [0.05, 0],
          [0.066, 0.12],
          [0.07, 0.125],
          [0.064, 0.124],
          [0.047, 0.006],
          [0.0001, 0.006],
        ],
        0x9a2f2a,
        [bx, TOP, bz],
        0.5,
      ),
      box(
        0.2,
        0.012,
        0.13,
        0xd9a441,
        [1.45, TOP + 0.006, 0.1],
        0.95,
        0,
        0.005,
        rot(0, 0.3, 0),
      ),
      box(
        0.17,
        0.012,
        0.1,
        0xb0433a,
        [1.45, TOP + 0.017, 0.105],
        0.95,
        0,
        0.005,
        rot(0, 0.22, 0),
      ),
    );
    // Stacked glasses and plates at both ends.
    for (let i = 0; i < 9; i += 1)
      parts.push(
        turned(
          [
            [0.021, 0],
            [0.0285, 0.076],
            [0.0275, 0.076],
            [0.0195, 0.003],
          ],
          0xdce7e8,
          [
            1.36 + (i % 3) * 0.07,
            TOP + (i % 2) * 0.012,
            -0.28 + Math.floor(i / 3) * 0.07,
          ],
          0.1,
          0,
          18,
        ),
      );
    for (let i = 0; i < 12; i += 1)
      parts.push(plate([-1.25, TOP + i * 0.0065, 0.02], 0.1));
    for (let i = 0; i < 9; i += 1)
      parts.push(plate([-1.5, TOP + i * 0.0065, 0.06], 0.08));
    return parts;
  }

  private coins() {
    CASH.forEach((value, i) => {
      const [x, z] = AT.cash[i]!;
      const coin = value === 10;
      const map = moneyTexture(value, coin);
      const top = new THREE.MeshStandardMaterial({
        map,
        roughness: coin ? 0.35 : 0.8,
        metalness: coin ? 0.5 : 0,
      });
      const g = coin
        ? new THREE.CircleGeometry(0.03, 30)
        : new THREE.PlaneGeometry(0.098, 0.17);
      g.rotateX(-Math.PI / 2);
      if (map) this.own.add(map);
      this.own.add(top).add(g);
      const stack = coin
        ? [
            [-0.03, -0.045, 0.014],
            [0.03, -0.04, 0.02],
            [-0.028, 0.035, 0.022],
            [0.032, 0.04, 0.014],
          ]
        : [[0, 0, 0.018]];
      for (const [dx, dz, h] of stack) {
        const m = new THREE.Mesh(g, top);
        m.position.set(x + dx!, TOP + 0.012 + h!, z + dz!);
        this.root.add(m);
        const side = this.mesh([
          coin
            ? piece(
                new THREE.CylinderGeometry(0.03, 0.03, h!, 24),
                0xb08c36,
                0.4,
                0.5,
              )
            : box(0.098, h!, 0.17, 0xeadfc4, [0, 0, 0], 0.9, 0, 0.001),
        ]);
        side.position.set(x + dx!, TOP + 0.0115 + h! / 2, z + dz!);
        this.root.add(side);
      }
      // One of them can fly to a customer.
      const fly = new THREE.Mesh(g, top);
      fly.visible = false;
      this.money.push(fly);
      this.root.add(fly);
    });
  }

  /** What stands on the shelf. */
  setShelf(items: readonly (Food | undefined)[]) {
    items.forEach((f, i) => {
      const m = this.shelf[i]!;
      m.visible = Boolean(f);
      if (f && m.geometry !== this.foods[f]) m.geometry = this.foods[f];
    });
  }

  setPan(i: number, p: Pan, tea: keyof typeof TEA_COLOR | undefined) {
    const v = this.pans[i]!;
    const full = p.lit ? p.cups / 2 : 1;
    v.liquid.visible = p.milk;
    v.flame.visible = p.lit;
    const ready = Math.min(1, p.heat / TIME.boil);
    const over = p.heat >= TIME.over;
    const rise =
      p.lit && ready >= 1 ? 0.012 * Math.min(1, (p.heat - TIME.boil) / 6) : 0;
    const wave = p.lit ? 0.002 * ready * Math.sin(this.clock * 17 + i) : 0;
    const y = 0.028 + 0.036 * full + rise + wave;
    v.liquid.position.y = y;
    v.liquid.material.color
      .copy(MILK)
      .lerp(
        mixColor.set(
          over
            ? 0x3a1d0c
            : TEA_COLOR[tea ?? (p.leaves > 1 ? 'karak' : 'pheeki')],
        ),
        p.leaves ? ready : 0,
      );
    v.leaves.visible = p.leaves > 0 && (!p.lit || ready < 0.98);
    v.leaves.position.y = p.milk ? y + 0.001 : 0.008;
    v.leaves.scale.setScalar(p.leaves > 1 ? 1.06 : 0.72);
    v.leaves.scale.y = 1;
    v.sugar.visible = p.sugar && (!p.lit || ready < 0.25);
    v.sugar.position.y = p.milk ? y + 0.0014 : 0.008;
    v.sugar.scale.set(0.5, 1, 0.5);
  }

  setOil(oil: { n: number; t: number } | undefined) {
    this.samosas.forEach((m, i) => {
      m.visible = Boolean(oil && i < oil.n);
      if (!oil) return;
      cooked(oil.t, TIME.samosa, TIME.samosaBurnt, m.material.color);
      m.position.y = TOP + 0.07 + 0.004 * Math.sin(this.clock * 9 + i * 2);
      m.rotation.z = 0.12 * Math.sin(this.clock * 5 + i * 3);
    });
  }

  setGriddle(g: { side: 0 | 1; t: number } | undefined, dt: number) {
    const m = this.bread;
    m.visible = Boolean(g);
    if (!g) {
      this.flip = 0;
      return;
    }
    // Turned over in the air.
    this.flip += (g.side - this.flip) * Math.min(1, dt * 9);
    const up = Math.sin(Math.PI * this.flip);
    m.position.set(AT.griddle[0], TOP + 0.062 + 0.13 * up, AT.griddle[1]);
    m.rotation.x = Math.PI * this.flip;
    const t = g.side ? TIME.side + g.t * 0.5 : g.t * 0.75;
    cooked(
      g.t >= TIME.sideBurnt ? 99 : t,
      TIME.side * 1.2,
      TIME.sideBurnt * 1.3,
      m.material.color,
    );
    m.material.color.lerp(RAW, 0.25);
  }

  update(dt: number) {
    this.clock += dt;
    for (const f of [...this.burners, ...this.pans.map((p) => p.flame)]) {
      if (!f.visible) continue;
      const k = 0.92 + 0.12 * Math.sin(this.clock * 31 + f.position.x * 40);
      f.scale.set(1, k, 1);
    }
  }

  dispose() {
    this.root.removeFromParent();
    for (const o of this.own) o.dispose();
    this.own.clear();
  }
}
