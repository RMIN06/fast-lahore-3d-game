import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { look, paintLook } from '../sports/look';
import { fuse, lathe, piece, rod, rot, tube } from '../sports/props';
import { brew, shades } from './brew';
import type { Brew, Stands } from './brew';
import { CASH, SHELF, TIME } from './rules';
import type { Cash, Food, Pan, Tea } from './rules';
import { AT, LEDGE, SHELF_TOP, TOP } from './signs';
import {
  breadOf,
  COAL,
  DOUGH,
  ENAMEL,
  GOLD,
  GROWN,
  MILK,
  SAUCER,
  SPOT,
  TEA_COLOR,
  teaColor,
} from './steps';

// The tea counter seen from behind: burners, pans, oil, griddle, jars, the
// shelf, the money. It stands where one piece of the cafe's food counter
// stands, in that piece's frame: x to the right, y up from the floor, z towards
// the person who works here; customers are at −z. Own work.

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

/** An empty glass on a small saucer; the saucer tells the teas apart. */
const emptyGlass = (tea: Tea) => [
  turned(
    [
      [0.0001, 0],
      [0.026, 0],
      [0.046, 0.008],
      [0.05, 0.012],
      [0.045, 0.0125],
      [0.0001, 0.006],
    ],
    SAUCER[tea],
    [0, 0, 0],
    0.25,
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
];
/** The tea itself; it stands on 0, so that it can rise in the glass. */
const teaIn = (tea: Tea) => [
  turned(
    [
      [0.0001, 0],
      [0.021, 0],
      [0.0225, 0.013],
      [0.0265, 0.059],
      [0.0001, 0.059],
    ],
    TEA_COLOR[tea],
    [0, 0, 0],
    0.12,
  ),
  // Light froth at the edge.
  piece(
    new THREE.TorusGeometry(0.0235, 0.0022, 6, 24),
    0xe6c49a,
    0.7,
    0,
    [0, 0.059, 0],
    rot(Math.PI / 2),
  ),
];
const FOOT = 0.007;
const teaGlass = (tea: Tea) => [
  ...emptyGlass(tea),
  ...teaIn(tea).map((g) => g.translate(0, FOOT, 0)),
];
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
/** Baked bread for the shelf: golden, layers in a spiral, brown spots. */
function parathaParts(at: XYZ, r: number, burnt = false) {
  const parts = [
    turned(
      [
        [0.0001, 0],
        [r * 0.95, 0],
        [r, 0.005],
        [r * 0.95, 0.0105],
        [0.0001, 0.011],
      ],
      burnt ? COAL : GOLD,
      at,
      0.5,
      0,
      30,
    ),
  ];
  if (burnt) return parts;
  const turns = 2.6,
    n = 44;
  const spiral = Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1),
      a = t * turns * Math.PI * 2;
    return [
      at[0] + Math.cos(a) * r * 0.9 * t,
      at[1] + 0.0105,
      at[2] + Math.sin(a) * r * 0.9 * t,
    ] as const;
  });
  parts.push(piece(tube(spiral, r * 0.034, false, 90, 5), 0xc08038, 0.5));
  for (let i = 0; i < 9; i += 1) {
    const a = i * 2.39996,
      d = r * 0.84 * Math.sqrt((i + 0.6) / 9),
      s = r * (0.06 + 0.06 * ((i * 0.37) % 1)),
      blot = new THREE.CircleGeometry(s, 10);
    // Long along the layers: no slices on top of a bread.
    blot.scale(2.1, 0.8, 1);
    blot.rotateZ(Math.PI / 2 - a);
    parts.push(
      piece(
        blot,
        SPOT,
        0.6,
        0,
        [at[0] + Math.cos(a) * d, at[1] + 0.0132, at[2] + Math.sin(a) * d],
        rot(-Math.PI / 2),
      ),
    );
  }
  return parts;
}

/** The bread on the griddle: each face has its own colour, from dough to coal. */
function breadLook() {
  const faces = { value: new THREE.Vector2() };
  const m = look(
    'chai-bread',
    { roughness: 0.6 },
    {
      head: 'uniform vec2 uFaces;',
      map: `
      float up = step(0.0, vO.y), done = mix(uFaces.y, uFaces.x, up);
      float far = length(vO.xz) / 0.13, turn = atan(vO.z, vO.x) / 6.28318;
      vec3 dough = vec3(${lin(DOUGH)}), gold = vec3(${lin(GOLD)}), brown = vec3(${lin(SPOT)}), coal = vec3(${lin(COAL)});
      // Rolled up and pressed flat: the layers run round in a spiral.
      float layer = abs(fract(far * 4.6 - turn * (up * 2.0 - 1.0)) - 0.5) * 2.0;
      float ridge = smoothstep(0.35, 0.95, layer);
      float baked = smoothstep(0.0, 1.0, done);
      vec3 c = mix(dough, gold, baked);
      c *= 1.0 - (0.1 + 0.2 * baked) * (1.0 - ridge);
      c = mix(c, mix(dough, gold, baked * 0.55), 0.35 * ridge);
      float blot = nFbm(vO.xz * 34.0 + up * 9.0) + 0.12 * ridge;
      float spots = smoothstep(0.0, 0.07, blot - mix(0.98, 0.46, clamp(done * 0.85, 0.0, 1.0)));
      c = mix(c, brown, spots * smoothstep(0.12, 0.5, done) * 0.92);
      float burnt = clamp(done - 1.0, 0.0, 1.0);
      c = mix(c, coal, smoothstep(0.0, 0.25, burnt * 1.25 - 0.55 * (1.0 - far) - 0.5 * (1.0 - spots) + burnt * burnt * 0.45) * smoothstep(0.02, 0.4, burnt));
      // Even coal has edges: ash and a little brown on the layers.
      c += burnt * ridge * vec3(0.075, 0.04, 0.022);
      diffuseColor.rgb = c;
      rough = mix(0.85, 0.42, baked);
      high = 0.0012 * ridge;`,
    },
  );
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    s.uniforms.uFaces = faces;
  };
  return { material: m, faces: faces.value };
}
const lin = (hex: number) =>
  new THREE.Color(hex)
    .toArray()
    .map((v) => v.toFixed(4))
    .join(', ');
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
    return [plate([0, 0, 0], 0.095), ...parathaParts([0, 0.006, 0], 0.084)];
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

/** Irregular flat patch, as flour lies where hands threw it. */
function patch(x: number, z: number, r: number, y: number, seed: number) {
  const s = new THREE.Shape();
  for (let i = 0; i <= 26; i += 1) {
    const a = (i / 26) * Math.PI * 2,
      d =
        r *
        (0.78 +
          0.16 * Math.sin(a * 3 + seed) +
          0.1 * Math.sin(a * 7 + seed * 2.3));
    if (i) s.lineTo(Math.cos(a) * d, Math.sin(a) * d);
    else s.moveTo(d, 0);
  }
  return piece(
    new THREE.ShapeGeometry(s, 1),
    0xf3ead8,
    0.95,
    0,
    [x, y, z],
    rot(-Math.PI / 2),
  );
}
/** A jar with something in it that one can see, and a steel lid. */
const jarOf = (x: number, z: number, inside: number, h = 0.17) => [
  turned(
    [
      [0.0001, 0],
      [0.058, 0],
      [0.0605, 0.005],
      [0.06, h * 0.8],
      [0.0001, h * 0.83],
    ],
    inside,
    [x, TOP, z],
    0.75,
  ),
  turned(
    [
      [0.0605, h * 0.79],
      [0.063, h * 0.8],
      [0.063, h * 0.9],
      [0.054, h * 0.97],
      [0.0525, h * 0.97],
      [0.0605, h * 0.84],
    ],
    0xcfdcdc,
    [x, TOP, z],
    0.08,
  ),
  turned(
    [
      [0.057, h * 0.96],
      [0.058, h * 1.08],
      [0.05, h * 1.1],
      [0.0001, h * 1.1],
    ],
    0xc3342b,
    [x, TOP, z],
    0.4,
  ),
];
/** What lies about in a kitchen where somebody works. All in the one big mesh. */
function kitchen(): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  // The ledge for the customers: wood on steel posts.
  parts.push(
    box(
      3.5,
      0.022,
      LEDGE.deep,
      0x8d5a32,
      [0, LEDGE.y - 0.011, LEDGE.z],
      0.42,
      0,
      0.007,
    ),
    box(3.5, 0.012, 0.012, 0xc9cdd0, [0, LEDGE.y - 0.028, -0.42], 0.3, 0.85),
  );
  for (const x of [-1.6, -0.56, 0.04, 0.64, 1.6])
    parts.push(
      piece(
        rod([x, TOP, -0.405], [x, LEDGE.y - 0.02, -0.43], 0.008),
        0xc9cdd0,
        0.3,
        0.85,
      ),
    );
  // Napkins at both ends, salt and pepper between the places.
  for (const x of [-1.42, 1.42])
    parts.push(
      box(0.09, 0.05, 0.075, 0xb9bec2, [x, LEDGE.y + 0.025, -0.52], 0.25, 0.85),
      box(0.075, 0.022, 0.06, 0xf7f5ef, [x, LEDGE.y + 0.056, -0.52], 0.9),
    );
  for (const [x, c] of [
    [-0.56, 0xf5f3ec],
    [0.04, 0x4a3a2c],
    [0.64, 0xf5f3ec],
  ] as const)
    parts.push(
      turned(
        [
          [0.0001, 0],
          [0.013, 0],
          [0.0115, 0.034],
          [0.0001, 0.034],
        ],
        c,
        [x, LEDGE.y, -0.57],
        0.5,
        0,
        14,
      ),
      turned(
        [
          [0.0125, 0.033],
          [0.0125, 0.042],
          [0.0001, 0.046],
        ],
        0xd2d6d8,
        [x, LEDGE.y, -0.57],
        0.25,
        0.85,
        14,
      ),
    );
  // A wooden board with flour under the dough.
  parts.push(
    box(
      0.345,
      0.012,
      0.205,
      0xb98450,
      [-0.28, TOP + 0.012, 0.283],
      0.7,
      0,
      0.005,
    ),
    patch(-0.33, 0.29, 0.1, TOP + 0.0186, 1),
    patch(-0.2, 0.275, 0.062, TOP + 0.0189, 4),
    patch(-0.4, 0.245, 0.045, TOP + 0.0189, 2.4),
    patch(-0.46, 0.31, 0.034, TOP + 0.0014, 5),
    patch(-0.11, 0.36, 0.04, TOP + 0.0014, 3),
  );
  for (let i = 0; i < 40; i += 1) {
    const a = i * 2.4,
      d = 0.1 + 0.1 * ((i * 0.37) % 1);
    parts.push(
      patch(
        -0.28 + Math.cos(a) * d * 1.15,
        0.285 + Math.sin(a) * d * 0.55,
        0.0022 + 0.003 * ((i * 0.71) % 1),
        Math.abs(Math.cos(a) * d * 1.15) < 0.165 &&
          Math.abs(Math.sin(a) * d * 0.55) < 0.095
          ? TOP + 0.0188
          : TOP + 0.0015,
        i,
      ),
    );
  }
  // Chutneys, biscuits, rusks, and mint in a glass of water.
  parts.push(
    ...jarOf(-1.06, -0.29, 0xc58a45),
    ...jarOf(-1.21, -0.27, 0xd9b27a, 0.2),
  );
  for (const [z, c, cap] of [
    [-0.09, 0x3f7a2f, 0xe8e4d6],
    [-0.015, 0xa3261c, 0xe8e4d6],
  ] as const)
    parts.push(
      turned(
        [
          [0.0001, 0],
          [0.024, 0],
          [0.026, 0.005],
          [0.026, 0.09],
          [0.017, 0.108],
          [0.0001, 0.108],
        ],
        c,
        [-0.985, TOP, z],
        0.35,
        0,
        20,
      ),
      turned(
        [
          [0.0175, 0.106],
          [0.0175, 0.116],
          [0.005, 0.124],
          [0.0028, 0.15],
          [0.0001, 0.15],
        ],
        cap,
        [-0.985, TOP, z],
        0.4,
        0,
        16,
      ),
    );
  const [mx, mz] = [0.705, -0.09];
  parts.push(
    turned(
      [
        [0.0001, 0],
        [0.026, 0],
        [0.031, 0.085],
        [0.0001, 0.07],
      ],
      0xb9d0cf,
      [mx, TOP, mz],
      0.08,
      0,
      20,
    ),
  );
  for (let i = 0; i < 9; i += 1) {
    const a = i * 2.4,
      r = 0.012 + 0.004 * i,
      top = [
        mx + Math.cos(a) * r * 1.4,
        TOP + 0.15 + 0.035 * ((i * 0.61) % 1),
        mz + Math.sin(a) * r * 1.4,
      ] as const;
    parts.push(
      piece(
        rod(
          [mx + Math.cos(a) * 0.01, TOP + 0.03, mz + Math.sin(a) * 0.01],
          top,
          0.0016,
          5,
        ),
        0x4f7f35,
        0.8,
      ),
    );
    for (let k = 0; k < 7; k += 1) {
      const leaf = new THREE.SphereGeometry(0.011, 6, 4);
      leaf.scale(1, 0.18, 0.62);
      const b = k * 2.1 + i;
      parts.push(
        piece(
          leaf,
          k % 2 ? 0x3e7a2c : 0x57963b,
          0.7,
          0,
          [
            top[0] + Math.cos(b) * 0.012,
            top[1] - k * 0.009,
            top[2] + Math.sin(b) * 0.012,
          ],
          rot(0.5 * Math.sin(b), -b, 0.45),
        ),
      );
    }
  }
  // A checked towel, folded twice, thrown down beside the pans.
  for (let layer = 0; layer < 3; layer += 1) {
    const w = 0.115 - layer * 0.004,
      y = TOP + 0.004 + layer * 0.007;
    parts.push(
      box(
        w,
        0.0066,
        0.15,
        0xf0ece0,
        [0.7, y, 0.075],
        0.95,
        0,
        0.003,
        rot(0, 0.12 + layer * 0.03, 0),
      ),
    );
  }
  for (let i = 0; i < 4; i += 1)
    parts.push(
      box(
        0.009,
        0.0008,
        0.146,
        0x2f5d9a,
        [0.664 + i * 0.024, TOP + 0.0216, 0.075],
        0.95,
        0,
        0.0003,
        rot(0, 0.18, 0),
      ),
    );
  for (let i = 0; i < 5; i += 1)
    parts.push(
      box(
        0.104,
        0.0008,
        0.008,
        0x2f5d9a,
        [0.7, TOP + 0.0219, 0.021 + i * 0.027],
        0.95,
        0,
        0.0003,
        rot(0, 0.18, 0),
      ),
    );
  return parts;
}
/** Everything that stands on the steel has its shade. */
const STANDS: readonly Stands[] = [
  [-0.11, -0.01, 0.83, 0.2, 0.38],
  [AT.tray[0], AT.tray[1], 0.115, 0.1],
  [-0.28, 0.283, 0.185, 0.115],
  [AT.milk[0], AT.milk[1], 0.062, 0.062, 0.6],
  [AT.leaves[0], AT.leaves[1], 0.058, 0.058, 0.6],
  [AT.sugar[0], AT.sugar[1], 0.058, 0.058, 0.6],
  [AT.ice[0], AT.ice[1], 0.215, 0.175, 0.6],
  [0.97, 0.28, 0.31, 0.11, 0.55],
  [AT.bin[0], AT.bin[1], 0.056, 0.056, 0.6],
  [1.43, -0.21, 0.13, 0.12, 0.4],
  [1.45, 0.1, 0.11, 0.08],
  [-1.25, 0.02, 0.09, 0.09],
  [-1.06, -0.29, 0.064, 0.064, 0.6],
  [-1.21, -0.27, 0.064, 0.064, 0.6],
  [-0.985, -0.09, 0.028, 0.028, 0.6],
  [-0.985, -0.015, 0.028, 0.028, 0.6],
  [0.705, -0.09, 0.029, 0.029, 0.6],
  [0.7, 0.075, 0.066, 0.082],
  // Under the shelf it is darker.
  [0.02, -0.31, 0.95, 0.09, 0.42],
];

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

const RAW = new THREE.Color(0xf6e3bd),
  FRIED = new THREE.Color(0xc98232),
  BLACK = new THREE.Color(COAL);
/** Pale, golden, then dark. */
const cooked = (t: number, ready: number, burnt: number, out: THREE.Color) => {
  if (t < ready) return out.copy(RAW).lerp(FRIED, (t / ready) ** 1.4);
  return out
    .copy(FRIED)
    .lerp(
      BLACK,
      Math.min(1, Math.max(0, (t - ready * 1.15) / (burnt - ready * 1.15))) **
        1.5,
    );
};

interface PanView {
  root: THREE.Group;
  liquid: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  brew: Brew;
  leaves: THREE.Mesh;
  sugar: THREE.Mesh;
  flame: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  foam: THREE.Mesh;
  /** The milk rises while it runs in: 0 … 1. */
  milk: number;
  /** And so does the foam over the edge. */
  spilt: number;
}
/** What a hand can hold besides food from the shelf. */
export type Loose =
  | 'rawPair'
  | 'pair'
  | 'burntPair'
  | 'bread'
  | 'burntBread'
  | 'leaves'
  | 'sugar';
export type Tool = 'jug' | 'skimmer' | 'turner';
/** Where the tools lie when nobody uses them. */
export const HOME: Record<Tool, readonly [number, number, number]> = {
  jug: [AT.milk[0], TOP, AT.milk[1]],
  skimmer: [AT.oil[0] + 0.03, TOP + 0.094, AT.oil[1] - 0.095],
  turner: [AT.griddle[0] + 0.135, TOP + 0.068, AT.griddle[1] - 0.075],
};
/** Where a hand holds them, seen from there. */
export const GRIP: Record<Tool, readonly [number, number, number]> = {
  jug: [0.09, 0.1, 0],
  skimmer: [0.06, 0.12, 0.13],
  turner: [0.09, 0.015, 0.09],
};
const looseParts: Record<Loose, () => THREE.BufferGeometry[]> = {
  rawPair: () => pairOf(0xf6e3bd),
  pair: () => pairOf(0xc98232),
  burntPair: () => pairOf(COAL),
  bread: () => parathaParts([0, 0, 0], 0.13),
  burntBread: () => parathaParts([0, 0, 0], 0.13, true),
  leaves: () => spoon(0x2a160c),
  sugar: () => spoon(0xffffff),
};
const pairOf = (color: number) => [
  ...samosaParts(color, [-0.045, 0, 0], 0.4),
  ...samosaParts(color, [0.045, 0, 0.01], 1.3),
];
/** A big spoon with a heap on it; it is held at the far end. */
const spoon = (heap: number) => {
  const bowl = new THREE.SphereGeometry(0.03, 18, 10, 0, Math.PI * 2, 1.5, 1.6);
  bowl.scale(1, 0.5, 1.25);
  const top = new THREE.SphereGeometry(0.027, 18, 10, 0, Math.PI * 2, 0, 1.6);
  top.scale(1, 0.75, 1.25);
  return [
    piece(bowl, 0xdadddf, 0.25, 0.9),
    piece(top, heap, 0.85),
    piece(rod([0, 0.002, 0.034], [0, 0.05, 0.16], 0.005), 0xdadddf, 0.25, 0.9),
  ];
};
/** Foam that has climbed over the edge of a pot and runs down. */
function foamParts() {
  const parts: THREE.BufferGeometry[] = [];
  const ink = (i: number) => [0x8f5d31, 0x7d4d27, 0xa8764a][i % 3]!;
  const thick = new THREE.TorusGeometry(0.101, 0.014, 9, 40);
  parts.push(piece(thick, 0x85552c, 0.5, 0, [0, 0.105, 0], rot(Math.PI / 2)));
  for (let i = 0; i < 46; i += 1) {
    const a = i * 2.39996,
      r = 0.093 + 0.017 * ((i * 0.618) % 1),
      b = new THREE.SphereGeometry(0.008 + 0.007 * ((i * 0.37) % 1), 8, 6);
    b.scale(1, 0.7, 1);
    parts.push(
      piece(b, ink(i), 0.45, 0, [Math.cos(a) * r, 0.114, Math.sin(a) * r]),
    );
  }
  // It runs down outside, each drop a different way.
  for (const [k, a] of [0.25, 0.75, 1.15, 2.05, 2.5, 3, 4.2].entries()) {
    const c = Math.cos(a),
      s = Math.sin(a),
      low = [0.074, 0.05, 0.082, 0.03, 0.072, 0.06, 0.04][k]!;
    parts.push(
      piece(
        tube(
          [
            [c * 0.104, 0.112, s * 0.104],
            [c * 0.114, 0.103, s * 0.114],
            [c * 0.112, (low + 0.1) / 2, s * 0.112],
            [c * 0.111, low, s * 0.111],
          ],
          0.0085,
          false,
          12,
          7,
        ),
        ink(k),
        0.4,
      ),
    );
    const end = new THREE.SphereGeometry(0.011, 10, 7);
    end.scale(1, 1.3, 1);
    parts.push(piece(end, ink(k), 0.4, 0, [c * 0.111, low, s * 0.111]));
  }
  return parts;
}
function toolParts(tool: Tool): THREE.BufferGeometry[] {
  const steel = [0xc9cdd0, 0.3, 0.85] as const;
  if (tool === 'skimmer')
    return [
      piece(
        new THREE.CylinderGeometry(0.06, 0.054, 0.005, 26),
        ...steel,
        [0, 0, 0],
        rot(-0.1, 0, 0),
      ),
      piece(rod([0.02, 0.012, 0.05], [0.07, 0.15, 0.16], 0.0055), ...steel),
    ];
  if (tool === 'turner')
    return [
      box(
        0.085,
        0.003,
        0.1,
        steel[0],
        [0, 0, 0],
        0.3,
        0.85,
        0.001,
        rot(0, 0.8, 0),
      ),
      piece(
        rod([0.025, 0.002, 0.025], [0.14, 0.03, 0.14], 0.007),
        0x6b4024,
        0.6,
      ),
    ];
  // A glass jug: one sees that there is milk in it.
  return [
    turned(
      [
        [0.0001, 0.004],
        [0.05, 0.004],
        [0.057, 0.014],
        [0.055, 0.1],
        [0.049, 0.128],
        [0.0001, 0.13],
      ],
      MILK,
      [0, 0, 0],
      0.22,
    ),
    turned(
      [
        [0.049, 0.126],
        [0.052, 0.165],
        [0.05, 0.166],
        [0.047, 0.128],
      ],
      0xcfe0e4,
      [0, 0, 0],
      0.06,
    ),
    turned(
      [
        [0.0001, 0],
        [0.054, 0],
        [0.0575, 0.006],
        [0.056, 0.012],
      ],
      0xcfe0e4,
      [0, 0, 0],
      0.06,
    ),
    turned(
      [
        [0.0566, 0.05],
        [0.0563, 0.078],
        [0.055, 0.078],
      ],
      0x2b62b4,
      [0, 0, 0],
      0.35,
    ),
    piece(
      tube(
        [
          [0.046, 0.15, 0],
          [0.09, 0.14, 0],
          [0.09, 0.06, 0],
          [0.055, 0.035, 0],
        ],
        0.0075,
        false,
        14,
        8,
      ),
      0xcfe0e4,
      0.08,
    ),
  ];
}
const FACES = { top: 0, under: 0 };

export class Stall {
  readonly root = new THREE.Group();
  readonly foods: Record<Food, THREE.BufferGeometry>;
  readonly paint = paintLook();
  private readonly own = new Set<{ dispose(): void }>();
  readonly shelf: THREE.Mesh[] = [];
  readonly pans: PanView[] = [];
  readonly money: THREE.Mesh[] = [];
  /** What a customer pays with. */
  note!: THREE.Mesh;
  private readonly samosas: THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >[] = [];
  private readonly bread: THREE.Mesh;
  private readonly faces: THREE.Vector2;
  /** Green round the griddle while it is right to turn or to take. */
  private readonly now: THREE.Mesh;
  /** Things that are carried; the game moves them. */
  readonly hold: THREE.Mesh[] = [];
  readonly tools: Record<Tool, THREE.Mesh>;
  readonly loose: Record<Loose, THREE.BufferGeometry>;
  /** Milk or tea on its way down. */
  private readonly stream: THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >;
  private readonly fills: { glass: THREE.Mesh; tea: THREE.Mesh }[] = [];
  private readonly glasses: Record<
    Tea,
    { glass: THREE.BufferGeometry; tea: THREE.BufferGeometry }
  >;
  private readonly oil: THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >;
  private readonly fat: Brew;
  private readonly time = { value: 0 };
  private readonly burners: PanView['flame'][] = [];
  private clock = 0;
  private dt = 0;

  constructor() {
    this.root.name = 'tea-counter';
    this.own.add(this.paint);
    this.root.add(this.mesh([...this.build(), ...kitchen()]));
    const shade = shades(STANDS, TOP + 0.0012);
    this.own.add(shade.geometry).add(shade.material as THREE.Material);
    this.root.add(shade);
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
      m.scale.setScalar(GROWN.chai);
      m.visible = false;
      this.shelf.push(m);
      this.root.add(m);
    }
    const made = (parts: THREE.BufferGeometry[]) => {
      const g = fuse(parts);
      this.own.add(g);
      return g;
    };
    const plain = (g: THREE.BufferGeometry, seen = false): THREE.Mesh => {
      const m = new THREE.Mesh(g, this.paint);
      m.visible = seen;
      this.root.add(m);
      return m;
    };
    this.glasses = Object.fromEntries(
      (['chai', 'karak', 'pheeki'] as const).map((t) => [
        t,
        { glass: made(emptyGlass(t)), tea: made(teaIn(t)) },
      ]),
    ) as typeof this.glasses;
    this.loose = Object.fromEntries(
      (Object.keys(looseParts) as Loose[]).map((k) => [
        k,
        made(looseParts[k]()),
      ]),
    ) as typeof this.loose;
    this.tools = Object.fromEntries(
      (Object.keys(HOME) as Tool[]).map((k) => {
        const m = plain(made(toolParts(k)), true);
        m.position.set(...HOME[k]);
        return [k, m];
      }),
    ) as typeof this.tools;
    for (let i = 0; i < 3; i += 1) this.hold.push(plain(this.loose.pair));
    for (let i = 0; i < 2; i += 1) {
      const { glass, tea } = this.glasses.chai;
      const f = { glass: plain(glass), tea: plain(tea) };
      f.glass.scale.setScalar(GROWN.chai);
      this.fills.push(f);
    }
    this.stream = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0055, 0.0085, 1, 12).translate(0, -0.5, 0),
      new THREE.MeshStandardMaterial({ roughness: 0.15 }),
    );
    this.stream.visible = false;
    this.own.add(this.stream.geometry).add(this.stream.material);
    this.root.add(this.stream);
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
      crumbs = fuse(this.crumbs(0x2a130a, 80, 0.0046)),
      grains = fuse(this.crumbs(0xffffff, 60, 0.0026)),
      foam = made(foamParts());
    [potGeometry, surface, crumbs, grains].forEach((g) => this.own.add(g));
    for (const [x, z] of AT.pans) {
      const root = new THREE.Group();
      root.position.set(x, TOP + 0.046, z);
      const tea = brew(this.time, 44, 0.098, 0xffffff);
      const liquid = new THREE.Mesh(surface, tea.material);
      this.own.add(liquid.material);
      const leaves = new THREE.Mesh(crumbs, this.paint),
        sugar = new THREE.Mesh(grains, this.paint),
        over = new THREE.Mesh(foam, this.paint);
      over.visible = false;
      root.add(
        new THREE.Mesh(potGeometry, this.paint),
        liquid,
        leaves,
        sugar,
        over,
      );
      this.root.add(root);
      this.pans.push({
        root,
        liquid,
        brew: tea,
        leaves,
        sugar,
        flame: fire(x, z),
        foam: over,
        milk: 0,
        spilt: 0,
      });
    }
    // Hot oil with two samosas, and the griddle with one paratha.
    this.oil = new THREE.Mesh(
      new THREE.CircleGeometry(0.148, 40).rotateX(-Math.PI / 2),
      (this.fat = brew(this.time, 58, 0.148, 0xc98a1c)).material,
    );
    this.fat.boil.value = 0.06;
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
    // Thick dough with a soft edge, a little uneven.
    const p = lathe(
      [
        [0.0001, -0.008],
        [0.119, -0.008],
        [0.127, -0.005],
        [0.13, 0],
        [0.127, 0.005],
        [0.119, 0.008],
        [0.0001, 0.008],
      ],
      48,
    );
    const at = p.getAttribute('position');
    for (let i = 0; i < at.count; i += 1) {
      const a = Math.atan2(at.getZ(i), at.getX(i)),
        k = 1 + 0.018 * Math.sin(a * 3 + 1) + 0.012 * Math.sin(a * 5);
      at.setX(i, at.getX(i) * k);
      at.setZ(i, at.getZ(i) * k);
    }
    this.own.add(p);
    const { material, faces } = breadLook();
    this.faces = faces;
    this.bread = new THREE.Mesh(p, material);
    this.own.add(material);
    this.bread.visible = false;
    this.root.add(this.bread);
    this.now = new THREE.Mesh(
      new THREE.RingGeometry(0.168, 0.186, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x39d463, fog: false }),
    );
    this.now.position.set(AT.griddle[0], TOP + 0.067, AT.griddle[1]);
    this.now.visible = false;
    this.own.add(this.now.geometry).add(this.now.material as THREE.Material);
    this.root.add(this.now);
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
        ],
        0xc3c7c9,
        [0, 0, 0],
        0.28,
        0.85,
        40,
      ),
      // Dark enamel inside: milk and tea stand out against it.
      turned(
        [
          [0.108, 0.108],
          [0.1025, 0.102],
          [0.099, 0.01],
          [0.0001, 0.006],
        ],
        ENAMEL,
        [0, 0, 0],
        0.5,
        0,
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
        0x0d0e10,
        [gx, TOP + 0.046, gz],
        0.24,
        0.35,
        44,
      ),
    );
    // Trays in front: samosas to fry, balls of dough, a rolling pin.
    const tray = (x: number, w: number) => [
      box(w, 0.012, 0.17, 0xc6cacc, [x, TOP + 0.006, 0.28], 0.3, 0.85),
      box(w, 0.02, 0.008, 0xc6cacc, [x, TOP + 0.015, 0.363], 0.3, 0.85, 0.002),
      box(w, 0.02, 0.008, 0xc6cacc, [x, TOP + 0.015, 0.197], 0.3, 0.85, 0.002),
    ];
    parts.push(...tray(AT.tray[0], 0.2));
    for (let i = 0; i < 4; i += 1)
      parts.push(
        ...samosaParts(
          0xeed8ae,
          [
            AT.tray[0] - 0.047 + (i % 2) * 0.094,
            TOP + 0.012,
            0.243 + Math.floor(i / 2) * 0.08,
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
          TOP + 0.036,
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
        .translate(-0.175, TOP + 0.0355, 0.28),
    );
    // Jar of leaves, jar of sugar with spoons.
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
        0x3a4046,
        [bx, TOP, bz],
        0.5,
      ),
      piece(
        new THREE.TorusGeometry(0.067, 0.0075, 10, 36),
        0xe02a1c,
        0.4,
        0,
        [bx, TOP + 0.124, bz],
        rot(Math.PI / 2),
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
    const sides: THREE.BufferGeometry[] = [];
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
      const tops: THREE.BufferGeometry[] = [];
      for (const [dx, dz, h] of stack) {
        const side = [
          coin
            ? piece(
                new THREE.CylinderGeometry(0.03, 0.03, h!, 24),
                0xb08c36,
                0.4,
                0.5,
              )
            : box(0.098, h!, 0.17, 0xeadfc4, [0, 0, 0], 0.9, 0, 0.001),
        ];
        for (const g of side)
          sides.push(g.translate(x + dx!, TOP + 0.0115 + h! / 2, z + dz!));
        tops.push(
          top.map
            ? new THREE.BufferGeometry()
                .copy(g)
                .translate(x + dx!, TOP + 0.012 + h!, z + dz!)
            : g.clone(),
        );
      }
      // All of one kind lie there as one mesh.
      const pile = mergeGeometries(tops)!;
      tops.forEach((t) => t.dispose());
      this.own.add(pile);
      this.root.add(new THREE.Mesh(pile, top));
      // One of them can fly to a customer.
      const fly = new THREE.Mesh(g, top);
      fly.visible = false;
      this.money.push(fly);
      this.root.add(fly);
    });
    this.root.add(this.mesh(sides));
    this.note = new THREE.Mesh(
      this.money[3]!.geometry,
      this.money[3]!.material,
    );
    this.note.visible = false;
    this.root.add(this.note);
  }

  /** What stands on the shelf; what a hand still carries there is `late`. */
  setShelf(items: readonly (Food | undefined)[], late?: readonly boolean[]) {
    for (let i = 0; i < SHELF; i += 1) {
      const f = items[i],
        m = this.shelf[i]!;
      m.visible = Boolean(f) && !late?.[i];
      if (!f || m.geometry === this.foods[f]) continue;
      m.geometry = this.foods[f];
      m.scale.setScalar(GROWN[f]);
    }
  }
  /** A glass on the shelf that is being filled, `level` 0 … 1; no place: none. */
  fill(k: 0 | 1, place: number | undefined, tea: Tea, level: number) {
    const f = this.fills[k]!;
    f.glass.visible = place !== undefined;
    f.tea.visible = f.glass.visible && level > 0.02;
    if (place === undefined) return;
    const g = this.glasses[tea];
    f.glass.geometry = g.glass;
    f.tea.geometry = g.tea;
    f.glass.position.copy(this.shelf[place]!.position);
    f.tea.position.copy(f.glass.position);
    f.tea.position.y += FOOT * GROWN[tea];
    f.tea.scale.set(GROWN[tea], GROWN[tea] * Math.max(0.02, level), GROWN[tea]);
  }
  /** Something runs from (x, y, z) down to `low`; `thick` 0: nothing. */
  pour(x: number, y: number, z: number, low: number, color: number, thick = 1) {
    const { stream } = this;
    stream.visible = thick > 0;
    if (thick <= 0) return;
    stream.position.set(x, y, z);
    stream.scale.set(thick, Math.max(0.001, y - low), thick);
    stream.material.color.setHex(color);
    stream.material.emissive.setHex(color).multiplyScalar(0.18);
  }
  /** A pan in the hand: where its foot is and how far it leans; back on the fire without. */
  lift(i: number, at?: THREE.Vector3, lean = 0) {
    const { root } = this.pans[i]!;
    if (at) root.position.copy(at);
    else root.position.set(AT.pans[i]![0], TOP + 0.046, AT.pans[i]![1]);
    root.rotation.z = lean;
  }
  put(tool: Tool) {
    const m = this.tools[tool];
    m.position.set(...HOME[tool]);
    m.rotation.set(0, 0, 0);
  }

  setPan(i: number, p: Pan, tea: Tea | undefined) {
    const v = this.pans[i]!;
    v.milk = p.milk ? Math.min(1, v.milk + this.dt / 0.5) : 0;
    const full = p.lit ? p.cups / 2 : v.milk;
    v.liquid.visible = p.milk && full > 0.02;
    v.flame.visible = p.lit;
    const ready = Math.min(1, p.heat / TIME.boil);
    const over = p.heat >= TIME.over;
    const rise =
      p.lit && ready >= 1 ? 0.024 * Math.min(1, (p.heat - TIME.boil) / 9) : 0;
    const wave = p.lit
      ? 0.002 * ready * Math.sin(this.clock * 17 + i)
      : 0.0006 * Math.sin(this.clock * 3 + i);
    const y = 0.012 + 0.052 * full + rise + wave;
    v.liquid.position.y = y;
    v.brew.boil.value = p.lit ? Math.max(0, ready * 1.35 - 0.35) : 0;
    v.brew.leaf.value = p.lit ? p.leaves * (1 - ready) : p.leaves;
    const { color, emissive } = v.liquid.material;
    color.setHex(teaColor(p, tea));
    // White stays white in the evening, too.
    emissive.copy(color).multiplyScalar(0.16);
    v.leaves.visible = p.leaves > 0 && (!p.lit || ready < 0.98);
    v.leaves.position.y = p.milk ? y + 0.001 : 0.008;
    v.leaves.scale.setScalar(p.leaves > 1 ? 1.06 : 0.72);
    v.leaves.scale.y = 1;
    v.sugar.visible = p.sugar && (!p.lit || ready < 0.25);
    v.sugar.position.y = p.milk ? y + 0.0014 : 0.008;
    v.sugar.scale.set(0.5, 1, 0.5);
    v.spilt = over ? Math.min(1, v.spilt + this.dt / 0.8) : 0;
    v.foam.visible = over;
    const s = 0.6 + 0.4 * v.spilt;
    v.foam.scale.set(0.9 + 0.1 * v.spilt, s, 0.9 + 0.1 * v.spilt);
    v.foam.position.y = 0.106 * (1 - s);
  }

  setOil(oil: { n: number; t: number } | undefined) {
    // It sizzles round what lies in it, less when it is done.
    const { value: at } = this.fat.round;
    const d = [-1, 1].map((s, i) => (oil && i < oil.n ? s * 0.058 : 9));
    at.set(d[0]!, -0.02, d[1]!, 0.02);
    this.fat.boil.value = oil ? 0.42 : 0.06;
    this.samosas.forEach((m, i) => {
      m.visible = Boolean(oil && i < oil.n);
      if (!oil) return;
      cooked(oil.t, TIME.samosa, TIME.samosaBurnt, m.material.color);
      m.position.y = TOP + 0.07 + 0.004 * Math.sin(this.clock * 9 + i * 2);
      m.rotation.z = 0.12 * Math.sin(this.clock * 5 + i * 3);
    });
  }

  /**
   * @param flip 0 first side down … 1 turned over; between them it is in the air.
   * @param way 0 still on the board with the flour … 1 on the griddle.
   */
  setGriddle(
    g: { side: 0 | 1; t: number } | undefined,
    flip: number,
    way: number,
  ) {
    const m = this.bread;
    m.visible = Boolean(g);
    this.now.visible = Boolean(
      g && g.t >= TIME.side && g.t < TIME.sideBurnt && flip === g.side,
    );
    if (!g) return;
    const up = 0.19 * Math.sin(Math.PI * flip) + 0.12 * Math.sin(Math.PI * way);
    m.position.set(
      AT.griddle[0] + (AT.dough[0] - AT.griddle[0]) * (1 - way),
      TOP + 0.063 + up,
      AT.griddle[1] + (AT.dough[1] - AT.griddle[1]) * (1 - way),
    );
    m.rotation.x = Math.PI * flip;
    breadOf(g, FACES);
    // The face that lay on the fire first is the lower one of the mesh.
    if (g.side) this.faces.set(FACES.under, FACES.top);
    else this.faces.set(FACES.top, FACES.under);
    const thick = 1.25 - 0.4 * Math.min(1, (FACES.top + FACES.under) / 2);
    m.scale.set(0.9 + 0.1 * way, thick, 0.9 + 0.1 * way);
  }

  update(dt: number) {
    this.clock += dt;
    this.dt = dt;
    this.time.value = this.clock;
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
