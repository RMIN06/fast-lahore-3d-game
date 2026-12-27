import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import type { Mesh, Object3D } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { look } from '../../minigames/sports/look';
import { lathe, piece, rod, rot, tube } from '../../minigames/sports/props';
import { SIGN } from '../kit/props';
import type { PropShop } from '../live/shop';

// The things of farewell day, all own work and in real size.

const HAND = '"Segoe Print", "Comic Sans MS", cursive';

const egg = (r = 0.022) => {
  const rows: [number, number][] = [];
  for (let i = 0; i <= 12; i += 1) {
    const a = (i / 12) * Math.PI;
    const y = -Math.cos(a);
    rows.push([
      Math.max(0.0001, Math.sin(a) * r * (1 - 0.14 * y)),
      y * r * 1.32,
    ]);
  }
  return lathe(rows, 18);
};
export const oneEgg = (shop: PropShop): Mesh =>
  shop.mesh(egg(), shop.plain('#ead0b0', 0.55));

/** Grey tray for thirty; `count` says how many are left. */
export function eggTray(shop: PropShop): Group & { left: InstancedMesh } {
  const g = new Group();
  const cups: BufferGeometry[] = [
    piece(new BoxGeometry(0.31, 0.012, 0.26), 0x9b978d, 0.95, 0, [0, 0.012, 0]),
  ];
  for (let i = 0; i < 7; i += 1)
    for (let k = 0; k < 6; k += 1)
      cups.push(
        piece(new CylinderGeometry(0.004, 0.013, 0.03, 6), 0xa39f95, 0.95, 0, [
          -0.15 + i * 0.05,
          0.03,
          -0.125 + k * 0.05,
        ]),
      );
  shop.painted(cups, g);
  const left = new InstancedMesh(egg(), shop.plain('#ead0b0', 0.55), 30);
  const m = new Matrix4();
  for (let i = 0; i < 30; i += 1)
    left.setMatrixAt(
      i,
      m.makeTranslation(
        -0.125 + (i % 6) * 0.05,
        0.046,
        -0.1 + Math.floor(i / 6) * 0.05,
      ),
    );
  left.castShadow = true;
  g.add(left);
  return Object.assign(g, { left });
}

const powder = (shop: PropShop, dye: string) =>
  shop.material(`powder${dye}`, () =>
    look(
      `powder${dye}`,
      { color: dye, roughness: 1 },
      {
        map: 'float n = n3(vO * 90.0); diffuseColor.rgb *= 0.78 + 0.4 * n; high = n * 0.004;',
      },
    ),
  );

/** A steel bowl full of colour. */
export function bowl(shop: PropShop, dye: string): Group {
  const g = new Group();
  shop.mesh(
    lathe(
      [
        [0, 0],
        [0.052, 0],
        [0.1, 0.045],
        [0.121, 0.075],
        [0.115, 0.075],
        [0.095, 0.05],
        [0.05, 0.004],
        [0, 0.004],
      ],
      30,
    ),
    shop.plain('#c3c7cc', 0.25, 0.9),
    g,
  );
  shop.mesh(
    lathe(
      [
        [0.104, 0.066],
        [0.07, 0.082],
        [0.03, 0.112],
        [0.0001, 0.125],
      ],
      26,
    ),
    powder(shop, dye),
    g,
  );
  return g;
}
/** A handful of powder, held or flying. */
export const handful = (shop: PropShop, dye: string): Mesh => {
  const b = shop.mesh(new IcosahedronGeometry(0.05, 2), powder(shop, dye));
  b.scale.set(1, 0.78, 1);
  return b;
};

/** Folding table with a white cloth, 2 m wide. */
export function table(shop: PropShop): Group {
  const g = new Group();
  const cloth = shop.material('cloth', () =>
    look(
      'cloth',
      { color: '#f3efe6', roughness: 0.95, side: DoubleSide },
      {
        map: 'float w = nValue(vO.xy * 240.0) * 0.08; diffuseColor.rgb *= 0.94 + w; high = 0.01 * sin(vO.x * 24.0) * smoothstep(0.7, 0.3, vO.y);',
      },
    ),
  );
  shop.mesh(
    new RoundedBoxGeometry(2, 0.02, 0.75, 2, 0.008),
    cloth,
    g,
    [0, 0.75, 0],
  );
  for (const s of [-1, 1])
    shop.mesh(new PlaneGeometry(2, 0.62, 40, 2), cloth, g, [
      0,
      0.44,
      s * 0.372,
    ]);
  for (const s of [-1, 1])
    shop.mesh(new PlaneGeometry(0.744, 0.62).rotateY(Math.PI / 2), cloth, g, [
      s * 0.998,
      0.44,
      0,
    ]);
  return g;
}

const cream = (shop: PropShop, color = '#fff6ea') =>
  shop.material(`cream${color}`, () =>
    look(
      `cream${color}`,
      { color, roughness: 0.42 },
      {
        map: 'float n = n3(vO * 26.0); high = n * 0.006; diffuseColor.rgb *= 0.95 + 0.07 * n;',
      },
    ),
  );
/** Two floors of cake with a piece cut out later by `slice`. */
export function cake(shop: PropShop): Group {
  const g = new Group();
  shop.mesh(
    lathe(
      [
        [0, 0],
        [0.24, 0],
        [0.24, 0.008],
        [0, 0.012],
      ],
      36,
    ),
    shop.plain('#d9b65c', 0.3, 0.7),
    g,
  );
  shop.mesh(
    new CylinderGeometry(0.185, 0.19, 0.11, 48),
    cream(shop),
    g,
    [0, 0.065, 0],
  );
  shop.mesh(
    new CylinderGeometry(0.12, 0.125, 0.095, 40),
    cream(shop, '#ffd3df'),
    g,
    [0, 0.165, 0],
  );
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < 20; i += 1) {
    const a = (i / 20) * Math.PI * 2;
    parts.push(
      piece(new SphereGeometry(0.018, 10, 7), 0xff9ab5, 0.4, 0, [
        Math.cos(a) * 0.178,
        0.125,
        Math.sin(a) * 0.178,
      ]),
    );
    if (i % 2)
      parts.push(
        piece(new SphereGeometry(0.014, 10, 7), 0xfff6ea, 0.4, 0, [
          Math.cos(a) * 0.112,
          0.218,
          Math.sin(a) * 0.112,
        ]),
      );
    if (i % 4 === 0)
      parts.push(
        piece(new SphereGeometry(0.016, 12, 9), 0xb5122a, 0.2, 0, [
          Math.cos(a) * 0.075,
          0.226,
          Math.sin(a) * 0.075,
        ]),
      );
  }
  shop.painted(parts, g);
  const card = shop.sign(
    0.17,
    0.055,
    384,
    (c, w, h) => {
      c.fillStyle = '#5b2b18';
      c.beginPath();
      c.roundRect(2, 2, w - 4, h - 4, 30);
      c.fill();
      c.fillStyle = '#ffe9cf';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `700 ${h * 0.42}px ${HAND}`;
      c.fillText('Four years!', w / 2, h * 0.52);
    },
    g,
    [0, 0.235, 0.04],
  );
  card.rotation.x = -0.5;
  return g;
}
/** A plate of cream and cake that fits on a hand; the cream looks to −z. */
export function pie(shop: PropShop): Group {
  const g = new Group();
  shop.mesh(
    lathe(
      [
        [0, 0],
        [0.085, 0],
        [0.11, 0.018],
        [0.112, 0.022],
        [0.084, 0.006],
        [0, 0.006],
      ],
      30,
    ).rotateX(-Math.PI / 2),
    shop.plain('#e9e5da', 0.8),
    g,
  );
  const top: [number, number][] = [
    [0.0001, 0.075],
    [0.02, 0.066],
    [0.035, 0.05],
    [0.055, 0.055],
    [0.07, 0.036],
    [0.086, 0.03],
    [0.095, 0.01],
  ];
  shop.mesh(lathe(top.reverse(), 30).rotateX(-Math.PI / 2), cream(shop), g);
  shop.mesh(
    new SphereGeometry(0.014, 12, 9),
    shop.plain('#b5122a', 0.2),
    g,
    [0, 0, -0.08],
  );
  return g;
}

/** A marigold head: a ball of crinkled petals, dark in the folds, as big as a real one (radius 1). */
function blossom(seed: number): BufferGeometry {
  const g = new IcosahedronGeometry(1, 3);
  const pos = g.getAttribute('position');
  const v = new Vector3();
  const depth = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i).normalize();
    // The same for every corner that meets here, else the ball falls apart.
    const n =
      Math.sin(
        Math.round(v.x * 50) * 12.9 +
          Math.round(v.y * 50) * 78.2 +
          Math.round(v.z * 50) * 37.7 +
          seed * 3.1,
      ) * 43758.5;
    const up = n - Math.floor(n);
    depth[i] = up;
    v.multiplyScalar(0.84 + 0.3 * up);
    // Flatter from top to bottom, as they sit on the thread.
    pos.setXYZ(i, v.x, v.y * 0.82, v.z);
  }
  g.computeVertexNormals();
  g.userData.depth = depth;
  return g;
}
const MARIGOLD = [0xf07d06, 0xf07d06, 0xf07d06, 0xffb70f, 0xffb70f, 0xffb70f],
  ROSE = 0xa30f26;
/** Half the thickness of the rope of flowers (m). */
const ROPE = 0.036;

/** Flowers on a closed thread, one against the other; `last` hangs at its lowest point. */
function strung(shop: PropShop, thread: Vector3[], last?: Vector3): Mesh {
  const parts: BufferGeometry[] = [];
  const line = new CatmullRomCurve3(thread, true, 'centripetal');
  const n = Math.round(line.getLength() / (ROPE * 0.98));
  const heads = [0, 1, 2].map(blossom);
  const put = (p: Vector3, size: number, dye: number, i: number) => {
    const head = heads[i % 3]!;
    const g = piece(
      head.clone().scale(size, size, size),
      dye,
      0.9,
      0,
      [p.x, p.y, p.z],
      rot(i * 1.7, i * 2.3, i),
    );
    const depth = head.userData.depth as Float32Array,
      col = g.getAttribute('color');
    for (let k = 0; k < col.count; k += 1) {
      const lit = 0.42 + 0.78 * depth[k]!;
      // The folds are not only darker but redder.
      col.setXYZ(
        k,
        col.getX(k) * (0.35 + 0.65 * lit),
        col.getY(k) * lit,
        col.getZ(k) * lit,
      );
    }
    parts.push(g);
  };
  const at = line.getSpacedPoints(n);
  for (let i = 0; i < n; i += 1) {
    const p = at[i]!;
    // Never quite in one line.
    p.x += Math.sin(i * 2.4) * 0.006;
    p.y += Math.sin(i * 4.1) * 0.005;
    const rose = i % 12 === 6;
    put(
      p,
      ROPE * (rose ? 1.12 : 0.94 + 0.1 * Math.sin(i * 5.3)),
      rose ? ROSE : MARIGOLD[i % 6]!,
      i,
    );
  }
  if (last) {
    // The big rose at the bottom, with a short tail of flowers.
    const p = last.clone();
    p.y -= ROPE * 1.1;
    put(p, ROPE * 1.45, ROSE, 1);
    for (const [k, dye] of [0xffb70f, 0xf07d06, 0xf07d06].entries()) {
      p.y -= ROPE * (k ? 1.25 : 1.9);
      put(p, ROPE * (0.86 - k * 0.1), dye, k + 2);
    }
  }
  heads.forEach((h) => h.dispose());
  return shop.painted(parts);
}

/** Held by its top: a long loop that hangs from the hand. */
export function garland(shop: PropShop): Mesh {
  const thread: Vector3[] = [];
  for (let i = 0; i < 18; i += 1) {
    const a = (i / 18) * Math.PI * 2,
      down = 0.5 - 0.5 * Math.cos(a);
    thread.push(
      new Vector3(
        Math.sin(a) * 0.2 * (0.72 + 0.42 * down),
        -0.7 * down,
        0.012 * Math.sin(a * 2),
      ),
    );
  }
  return strung(shop, thread, new Vector3(0, -0.7, 0));
}
/** In the air the loop opens to a ring round its own middle. */
export function garlandRing(shop: PropShop): Mesh {
  const thread: Vector3[] = [];
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * Math.PI * 2;
    thread.push(
      new Vector3(
        Math.sin(a) * 0.27,
        0.035 * Math.sin(a * 2 + 0.6),
        Math.cos(a) * 0.29,
      ),
    );
  }
  return strung(shop, thread);
}

/** What a garland round a neck has to know: where the clothes are, from the neck joint (m). */
export interface Bust {
  /** The front of the body `x` beside its middle and `y` over the neck joint (negative z). */
  front(x: number, y: number): number;
  /** The back of the neck. */
  back: number;
}
/** Somebody of whom nothing is known. */
export const ANYBODY: Bust = {
  front: (_, y) => (y > -0.06 ? -0.1 : -0.17),
  back: 0.08,
};
/** Reads it off the body at rest; `size` is its height against 1.75 m. */
export function bustOf(
  body: BufferGeometry,
  neck: Vector3,
  size: number,
): Bust {
  const pos = body.getAttribute('position');
  const CELL = 0.03;
  const near = new Map<number, number>();
  const key = (x: number, y: number) =>
    Math.round(Math.abs(x) / CELL) * 1000 + Math.round((y + 1) / CELL);
  let back = 0.05;
  for (let i = 0; i < pos.count; i += 1) {
    const x = (pos.getX(i) - neck.x) / size,
      y = (pos.getY(i) - neck.y) / size,
      z = (pos.getZ(i) - neck.z) / size;
    if (Math.abs(x) > 0.22 || y < -0.7 || y > 0.06) continue;
    const k = key(x, y);
    near.set(k, Math.min(near.get(k) ?? 0, z));
    if (Math.abs(x) < 0.05 && y > -0.02) back = Math.max(back, z);
  }
  return {
    front: (x, y) => near.get(key(x, y)) ?? ANYBODY.front(x, y),
    back: Math.min(back, 0.13),
  };
}
/** Round a neck: over the shoulders, on the chest, and down to the belt. */
export function garlandWorn(shop: PropShop, bust: Bust = ANYBODY): Mesh {
  const right: Vector3[] = [new Vector3(0.088, 0.042, 0.02)];
  let out = 0;
  for (const [x, y] of [
    [0.118, -0.04],
    [0.138, -0.14],
    [0.14, -0.25],
    [0.122, -0.36],
    [0.08, -0.455],
  ] as const) {
    // From the highest point of the chest it hangs straight down.
    out = Math.min(out + 0.012, bust.front(x, y), bust.front(x - 0.03, y));
    right.push(new Vector3(x, y, out - ROPE * 0.62));
  }
  const low = new Vector3(
    0,
    -0.51,
    Math.min(out, bust.front(0, -0.51)) - ROPE * 0.7,
  );
  const left = right.map((p) => new Vector3(-p.x, p.y, p.z)).reverse();
  return strung(
    shop,
    [new Vector3(0, 0.05, bust.back + ROPE * 0.5), ...right, low, ...left],
    low,
  );
}

/** Phone on a tripod; the lens looks to −z at 1.45 m. */
export function tripod(shop: PropShop): Group & { lamp: MeshStandardMaterial } {
  const g = new Group();
  const legs: BufferGeometry[] = [0, 2.09, 4.19].map((a) =>
    piece(
      rod([0, 1.1, 0], [Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42], 0.013),
      0x22262c,
      0.5,
      0.3,
    ),
  );
  legs.push(
    piece(rod([0, 1.05, 0], [0, 1.38, 0], 0.014), 0x8d939b, 0.3, 0.8),
    piece(
      new RoundedBoxGeometry(0.165, 0.08, 0.009, 3, 0.008),
      0x14161b,
      0.25,
      0.2,
      [0, 1.45, 0],
    ),
    piece(new BoxGeometry(0.02, 0.1, 0.02), 0x3a3f47, 0.5, 0, [0, 1.41, 0.008]),
    piece(
      new CylinderGeometry(0.009, 0.009, 0.004, 16),
      0x2b4668,
      0.1,
      0.3,
      [-0.06, 1.465, -0.006],
      rot(Math.PI / 2),
    ),
  );
  shop.painted(legs, g);
  const lamp = new MeshStandardMaterial({
    color: '#400',
    emissive: '#ff3322',
    emissiveIntensity: 0,
  });
  shop.mesh(
    new SphereGeometry(0.006, 10, 8),
    shop.material('timer-lamp', () => lamp),
    g,
    [-0.035, 1.465, -0.006],
  );
  return Object.assign(g, { lamp });
}

/** Little paper flags on a string between two points. */
export function flags(
  shop: PropShop,
  from: Vector3,
  to: Vector3,
  colours: readonly string[],
): Group {
  const g = new Group();
  const at = (t: number) => {
    const p = new Vector3().lerpVectors(from, to, t);
    p.y -= Math.sin(t * Math.PI) * from.distanceTo(to) * 0.07;
    return p;
  };
  const n = Math.round(from.distanceTo(to) / 0.26);
  const line: [number, number, number][] = [];
  for (let i = 0; i <= 20; i += 1) line.push(at(i / 20).toArray());
  shop.mesh(tube(line, 0.004, false, 60, 5), shop.plain('#e8e2d2', 0.9), g);
  const pos: number[] = [],
    col: number[] = [],
    m = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.8,
      side: DoubleSide,
    });
  const dye = colours.map((c) => {
    const v = parseInt(c.slice(1), 16);
    return [
      ((v >> 16) / 255) ** 2.2,
      (((v >> 8) & 255) / 255) ** 2.2,
      ((v & 255) / 255) ** 2.2,
    ];
  });
  for (let i = 0; i < n; i += 1) {
    const p = at((i + 0.15) / n),
      q = at((i + 0.85) / n);
    pos.push(
      p.x,
      p.y,
      p.z,
      q.x,
      q.y,
      q.z,
      (p.x + q.x) / 2,
      (p.y + q.y) / 2 - 0.24,
      (p.z + q.z) / 2 + 0.03,
    );
    const c = dye[i % dye.length]!;
    col.push(...c, ...c, ...c);
  }
  const f = new BufferGeometry();
  f.setAttribute('position', new Float32BufferAttribute(pos, 3));
  f.setAttribute('color', new Float32BufferAttribute(col, 3));
  f.computeVertexNormals();
  shop.mesh(
    f,
    shop.material(`flags${from.x}${from.z}`, () => m),
    g,
  );
  return g;
}
export const pole = (shop: PropShop, high = 3): Mesh =>
  shop.mesh(rod([0, 0, 0], [0, high, 0], 0.03, 12), shop.plain('#8a5a33', 0.8));
export function welcome(shop: PropShop): Mesh {
  return shop.sign(
    3.4,
    0.62,
    1024,
    (c, w, h) => {
      c.fillStyle = '#fff8ea';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#e5308a';
      c.lineWidth = 10;
      c.strokeRect(10, 10, w - 20, h - 20);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#8a3fd1';
      c.font = `700 ${h * 0.56}px ${HAND}`;
      c.fillText('Farewell Day', w / 2, h * 0.53);
      for (let i = 0; i < 46; i += 1) {
        c.fillStyle = ['#e5308a', '#f5a800', '#19a7c9', '#5fb52a'][i % 4]!;
        c.globalAlpha = 0.5;
        c.beginPath();
        c.arc((i * 137) % w, (i * 71) % h, 5 + ((i * 13) % 17), 0, 7);
        c.fill();
      }
      c.globalAlpha = 1;
    },
    undefined,
    undefined,
    true,
  );
}
export function marker(shop: PropShop, dye: string): Mesh {
  return shop.painted([
    piece(
      new CylinderGeometry(0.008, 0.008, 0.1, 14),
      0xf2f2ee,
      0.35,
      0,
      [0, 0.065, 0],
    ),
    piece(
      new CylinderGeometry(0.0085, 0.0085, 0.02, 14),
      parseInt(dye.slice(1), 16),
      0.4,
      0,
      [0, 0.12, 0],
    ),
    piece(
      new CylinderGeometry(0.006, 0.002, 0.016, 12),
      parseInt(dye.slice(1), 16),
      0.6,
      0,
      [0, 0.008, 0],
    ),
  ]);
}
export const phone = (shop: PropShop): Mesh =>
  shop.painted([
    piece(
      new RoundedBoxGeometry(0.074, 0.15, 0.009, 3, 0.007),
      0x15171c,
      0.3,
      0.1,
      [0, 0.03, 0],
    ),
    piece(new PlaneGeometry(0.066, 0.136), 0x9fd0ff, 0.2, 0, [0, 0.03, 0.0052]),
  ]);
export function lunch(shop: PropShop): Mesh {
  return shop.painted([
    piece(
      new CylinderGeometry(0.07, 0.065, 0.07, 24),
      0xc9cdd2,
      0.25,
      0.9,
      [0, 0.03, 0],
    ),
    piece(
      new SphereGeometry(0.062, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(
        1,
        0.4,
        1,
      ),
      0xe0b464,
      0.8,
      0,
      [0, 0.064, 0],
    ),
    piece(
      new SphereGeometry(0.012, 10, 7),
      0x7a2e12,
      0.6,
      0,
      [0.02, 0.088, 0.01],
    ),
  ]);
}
/** A small pillow for the one who sleeps on his feet. */
export const pillow = (shop: PropShop): Mesh =>
  shop.mesh(
    new SphereGeometry(0.16, 24, 16).scale(1.25, 0.5, 0.85),
    shop.plain('#d9c07a', 0.9),
  );

// ---------------------------------------------------------------- the bus

export const BUS_LONG = 8.6,
  BUS_FLOOR = 0.82;
/** A painted city bus, nose to −z, door at the left (−x) in front. Open windows, so that one sees who waves. */
export function bus(shop: PropShop) {
  const g = new Group();
  const W = 2.36,
    H = 2.95,
    L = BUS_LONG;
  const body = shop.material('bus', () =>
    look(
      'bus',
      { color: '#f1ead7', roughness: 0.32, metalness: 0.05 },
      {
        map: /* glsl */ `
      float y = vO.y; vec3 cream = vec3(0.87, 0.82, 0.68), teal = vec3(0.02, 0.25, 0.27), red = vec3(0.62, 0.05, 0.05), gold = vec3(0.85, 0.52, 0.05);
      float wave = 0.05 * sin(vO.z * 3.2);
      diffuseColor.rgb = y < 1.12 + wave ? teal : cream;
      diffuseColor.rgb = mix(diffuseColor.rgb, gold, smoothstep(0.035, 0.028, abs(y - 1.12 - wave)));
      diffuseColor.rgb = mix(diffuseColor.rgb, red, smoothstep(0.03, 0.024, abs(y - 0.98 - wave)));
      // Flowers in a row, as painters of buses like them.
      vec2 f = vec2(fract(vO.z * 1.25) - 0.5, (y - 0.74 - wave) * 1.25); float r = length(f), a = atan(f.y, f.x);
      float leaf = step(0.6, abs(vOn.x)) * smoothstep(0.02, 0.0, r - 0.12 - 0.05 * cos(a * 6.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(gold, red, smoothstep(0.05, 0.09, r)), leaf);
      float dirt = smoothstep(0.75, 0.3, y) * n3(vO * 5.0); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.26, 0.18), dirt * 0.6);
      rough = 0.28 + 0.4 * dirt;`,
      },
    ),
  );
  const box = (
    w: number,
    h: number,
    l: number,
    x: number,
    y: number,
    z: number,
    r = 0.05,
  ) =>
    shop.mesh(
      new RoundedBoxGeometry(
        w,
        h,
        l,
        3,
        Math.min(r, w / 2.1, h / 2.1, l / 2.1),
      ).translate(x, y, z),
      body,
      g,
    );
  const wall = 0.07,
    sill = 1.62,
    top = 2.42;
  // Lower walls; the door leaves a gap at the left in front.
  box(wall, sill - 0.42, L, W / 2, (sill + 0.42) / 2, 0);
  box(wall, sill - 0.42, L - 1.75, -W / 2, (sill + 0.42) / 2, 0.87);
  box(wall, sill - 0.42, 0.62, -W / 2, (sill + 0.42) / 2, -L / 2 + 0.31);
  box(W, H - 0.42, wall, 0, (H + 0.42) / 2, L / 2 - 0.03, 0.06);
  box(W, sill - 0.5, wall, 0, (sill + 0.42) / 2, -L / 2 + 0.03, 0.06);
  box(W, 0.4, 0.12, 0, H - 0.2, -L / 2 + 0.05);
  box(W, 0.09, L, 0, H - 0.05, 0, 0.045);
  for (const s of [-1, 1]) box(wall, H - top, L, (s * W) / 2, (H + top) / 2, 0);
  const posts = [-4.24, -2.68, -1.45, -0.2, 1.05, 2.3, 3.55, 4.24];
  for (const s of [-1, 1])
    for (const z of posts)
      box(
        wall,
        top - sill + 0.06,
        0.09,
        (s * W) / 2,
        (top + sill) / 2,
        z,
        0.02,
      );
  const glass = shop.material(
    'bus-glass',
    () =>
      new MeshPhysicalMaterial({
        color: '#cfe4ea',
        transparent: true,
        opacity: 0.2,
        roughness: 0.05,
        side: DoubleSide,
      }),
  );
  const front = shop.mesh(
    new PlaneGeometry(W - 0.12, 1.02),
    glass,
    g,
    [0, 2.06, -L / 2 + 0.03],
    false,
  );
  front.rotation.y = Math.PI;
  const parts: BufferGeometry[] = [
    piece(new BoxGeometry(W - 0.1, 0.06, L - 0.1), 0x3a3d42, 0.8, 0, [
      0,
      BUS_FLOOR - 0.03,
      0,
    ]),
    piece(new BoxGeometry(W, 0.16, 0.1), 0x2a2d31, 0.5, 0.3, [
      0,
      0.5,
      -L / 2 - 0.03,
    ]),
    piece(new BoxGeometry(W, 0.16, 0.1), 0x2a2d31, 0.5, 0.3, [
      0,
      0.5,
      L / 2 + 0.03,
    ]),
    piece(new BoxGeometry(1.1, 0.3, 0.03), 0x24272b, 0.6, 0.2, [
      0,
      0.95,
      -L / 2 - 0.02,
    ]),
    piece(new BoxGeometry(0.62, 0.05, 0.42), 0x2f3338, 0.7, 0.2, [
      -W / 2 - 0.02,
      0.42,
      -L / 2 + 1.2,
    ]),
    piece(
      rod(
        [-W / 2, 1.7, -L / 2 - 0.02],
        [-W / 2 - 0.22, 1.95, -L / 2 - 0.2],
        0.012,
      ),
      0x22252a,
      0.5,
    ),
    piece(new RoundedBoxGeometry(0.15, 0.28, 0.05, 2, 0.02), 0x22252a, 0.4, 0, [
      -W / 2 - 0.23,
      1.95,
      -L / 2 - 0.2,
    ]),
    piece(
      rod(
        [W / 2, 1.7, -L / 2 - 0.02],
        [W / 2 + 0.22, 1.95, -L / 2 - 0.2],
        0.012,
      ),
      0x22252a,
      0.5,
    ),
    piece(new RoundedBoxGeometry(0.15, 0.28, 0.05, 2, 0.02), 0x22252a, 0.4, 0, [
      W / 2 + 0.23,
      1.95,
      -L / 2 - 0.2,
    ]),
  ];
  // Seats, poles, and the rack on the roof with bags.
  for (let i = 0; i < 6; i += 1)
    for (const s of [-1, 1]) {
      const z = -1.9 + i * 1.05;
      parts.push(
        piece(
          new RoundedBoxGeometry(0.78, 0.09, 0.42, 2, 0.03),
          0x2b4a86,
          0.9,
          0,
          [s * 0.72, 1.25, z],
        ),
        piece(
          new RoundedBoxGeometry(0.78, 0.6, 0.08, 2, 0.03),
          0x2b4a86,
          0.9,
          0,
          [s * 0.72, 1.55, z + 0.22],
        ),
      );
    }
  for (const x of [-0.75, 0.75])
    parts.push(
      piece(
        rod([x, H + 0.12, -2.6], [x, H + 0.12, 3.6], 0.016),
        0x8f949a,
        0.4,
        0.8,
      ),
    );
  for (let i = 0; i < 6; i += 1)
    parts.push(
      piece(
        rod(
          [-0.75, H, -2.4 + i * 1.18],
          [-0.75, H + 0.12, -2.4 + i * 1.18],
          0.014,
        ),
        0x8f949a,
        0.4,
        0.8,
      ),
      piece(
        rod(
          [0.75, H, -2.4 + i * 1.18],
          [0.75, H + 0.12, -2.4 + i * 1.18],
          0.014,
        ),
        0x8f949a,
        0.4,
        0.8,
      ),
    );
  for (const [x, z, c, w] of [
    [-0.3, -1.6, 0x8a3b2a, 0.7],
    [0.35, -0.5, 0x2f5a3a, 0.6],
    [-0.2, 0.9, 0x34466b, 0.8],
    [0.3, 2.3, 0x6b5a34, 0.6],
  ] as const)
    parts.push(
      piece(
        new RoundedBoxGeometry(w, 0.3, 0.46, 3, 0.07),
        c,
        0.85,
        0,
        [x, H + 0.19, z],
        rot(0, x),
      ),
    );
  for (const s of [-1, 1]) {
    parts.push(
      piece(
        new CylinderGeometry(0.11, 0.11, 0.05, 24),
        0xf6f1de,
        0.15,
        0.2,
        [s * 0.85, 0.92, -L / 2 - 0.03],
        rot(Math.PI / 2),
      ),
    );
    parts.push(
      piece(
        new RoundedBoxGeometry(0.12, 0.24, 0.04, 2, 0.015),
        0xb3161b,
        0.3,
        0,
        [s * 1.0, 1.0, L / 2 + 0.03],
      ),
    );
  }
  shop.painted(parts, g);
  const board = (
    text: string,
    wide: number,
    y: number,
    z: number,
    turn: number,
  ) => {
    const b = shop.sign(
      wide,
      0.26,
      640,
      (c, w, h) => {
        c.fillStyle = '#142a3c';
        c.fillRect(0, 0, w, h);
        c.fillStyle = '#ffc93c';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.font = `700 ${h * 0.62}px ${SIGN}`;
        c.fillText(text, w / 2, h * 0.54);
      },
      g,
      [0, y, z],
    );
    b.rotation.y = turn;
  };
  board('LAST BUS HOME', 1.7, H - 0.2, -L / 2 - 0.03, Math.PI);
  board('SEE YOU SOON', 1.7, 2.1, L / 2 + 0.03, 0);
  const wheels = [-2.75, 2.35].flatMap((z) =>
    [-1, 1].map((s) => {
      const w = new Group();
      shop.painted(
        [
          piece(
            new TorusGeometry(0.34, 0.115, 12, 32).rotateY(Math.PI / 2),
            0x17181a,
            0.9,
          ),
          piece(
            new CylinderGeometry(0.27, 0.27, 0.13, 26),
            0xb9bdc2,
            0.35,
            0.7,
            [0, 0, 0],
            rot(0, 0, Math.PI / 2),
          ),
          piece(
            new CylinderGeometry(0.09, 0.1, 0.2, 14),
            0xa02420,
            0.5,
            0.2,
            [0, 0, 0],
            rot(0, 0, Math.PI / 2),
          ),
          ...[0, 1, 2, 3, 4].map((k) =>
            piece(
              new CylinderGeometry(0.018, 0.018, 0.17, 8),
              0x55595f,
              0.4,
              0.7,
              [0, Math.cos(k * 1.257) * 0.17, Math.sin(k * 1.257) * 0.17],
              rot(0, 0, Math.PI / 2),
            ),
          ),
        ],
        w,
      );
      w.position.set((s * (W - 0.2)) / 2, 0.455, z);
      g.add(w);
      return w;
    }),
  );
  // The door slides back along the wall.
  const door = new Group();
  shop.mesh(
    new RoundedBoxGeometry(0.05, 0.95, 1.05, 2, 0.02).translate(0, 0.97, 0),
    body,
    door,
  );
  shop.mesh(
    new PlaneGeometry(0.98, 0.95).rotateY(Math.PI / 2),
    glass,
    door,
    [0, 1.93, 0],
    false,
  );
  door.position.set(-W / 2 - 0.05, 0, -L / 2 + 1.18);
  g.add(door);
  return { group: g, wheels, door, shut: door.position.z };
}
export type Bus = ReturnType<typeof bus>;

const q = new Quaternion();
/** Puts something so that its −z looks along a direction. */
export const faceAlong = (o: Object3D, dir: Vector3): void => {
  o.quaternion.copy(q.setFromUnitVectors(new Vector3(0, 0, -1), dir));
};
