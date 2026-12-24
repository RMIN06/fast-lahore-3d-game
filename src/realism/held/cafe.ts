import {
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector2,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { HeldRecord } from './types';

// Tea and food of the cafe. In the hand the place where it closes is 0, 0, 0;
// what fingertips hold points along +x, as the acts turn it (AIM there). Plates
// stand on y = 0. No letters, no brands.

/** Repeatable small differences, so that rice and fries do not look stamped. */
function dice(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/** One part in one colour; `mottle` 0..1 makes it darker and lighter from corner to corner. */
function part(shape: BufferGeometry, hex: string, mottle = 0): BufferGeometry {
  const flat = shape.index ? shape.toNonIndexed() : shape;
  if (flat !== shape) shape.dispose();
  flat.deleteAttribute('uv');
  const { r, g, b } = new Color(hex);
  const at = flat.getAttribute('position');
  const colors = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i += 1) {
    // By place, so that corners of neighbouring triangles agree.
    const wild =
      Math.sin(at.getX(i) * 9131 + at.getY(i) * 7411 + at.getZ(i) * 5347) *
      43758.5;
    const k = 1 + mottle * ((wild - Math.floor(wild)) * 2 - 1);
    colors.set([r * k, g * k, b * k], i * 3);
  }
  return flat.setAttribute('color', new Float32BufferAttribute(colors, 3));
}

function join(...parts: BufferGeometry[]): BufferGeometry {
  const whole = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return whole;
}

/** A turned shape from (radius, height) points. */
const lathe = (points: [number, number][], round = 16) =>
  new LatheGeometry(
    points.map(([r, y]) => new Vector2(r, y)),
    round,
  );
const disc = (r: number, y: number, round = 16) =>
  lathe(
    [
      [r, y],
      [0, y],
    ],
    round,
  );

const TEA = '#b07a4a',
  CREAM = '#f1ead9',
  STEEL = '#c3c7cb',
  FRIED = '#c98a3a',
  BREAD = '#d9b47c',
  CHAR = '#a9763f',
  CHUTNEY = '#4f7d2c',
  CURRY = '#a8481a',
  FRY = '#e8bd55';

/** Middle of the cup seen from the hand on its handle, as in art/acts_cafe.py. */
const BESIDE = -0.066;

function cup(): BufferGeometry {
  const wall = lathe([
    [0.0, -0.033],
    [0.024, -0.034],
    [0.026, -0.035],
    [0.028, -0.031],
    [0.034, -0.005],
    [0.038, 0.035],
    [0.0355, 0.035],
    [0.032, 0.0],
  ]);
  const band = lathe([
    [0.0373, 0.02],
    [0.0382, 0.026],
  ]);
  const handle = new TorusGeometry(0.0165, 0.0036, 5, 12);
  handle.rotateY(Math.PI / 2);
  handle.scale(1, 1.15, 1);
  handle.translate(0, 0.002, 0.043);
  return join(
    part(wall, CREAM),
    part(band, '#3f7f86'),
    part(disc(0.0345, 0.024), TEA),
    part(handle, CREAM),
  ).translate(0, 0, BESIDE);
}

const paper = () =>
  join(
    part(
      lathe([
        [0.0, -0.044],
        [0.027, -0.044],
        [0.028, -0.047],
        [0.0365, 0.045],
        [0.0385, 0.047],
        [0.036, 0.048],
        [0.032, 0.0],
      ]),
      '#f3efe6',
    ),
    part(
      lathe([
        [0.0305, -0.024],
        [0.0354, 0.026],
      ]),
      '#a67c52',
    ),
    part(disc(0.034, 0.034), TEA),
  );

/** Three-cornered, plump, golden; the corner that is bitten first is ahead. */
function samosa(): BufferGeometry {
  const body = new ConeGeometry(0.031, 0.066, 3, 3);
  const at = body.getAttribute('position');
  for (let i = 0; i < at.count; i += 1) {
    const y = at.getY(i) / 0.066 + 0.5;
    const fat = 1 + 0.35 * Math.sin(Math.PI * Math.min(1, y * 1.05));
    at.setXYZ(i, at.getX(i) * fat, at.getY(i), at.getZ(i) * fat * 0.85);
  }
  body.rotateZ(-Math.PI / 2);
  body.translate(0.009, 0, 0);
  body.computeVertexNormals();
  return part(body, FRIED, 0.16);
}

function samosaBitten(): BufferGeometry {
  const rest = new CylinderGeometry(0.018, 0.034, 0.036, 3, 1, true);
  rest.rotateZ(-Math.PI / 2);
  rest.translate(-0.006, 0, 0);
  const inside = new SphereGeometry(0.018, 7, 4, 0, Math.PI * 2, 0, 1.4);
  inside.scale(0.85, 0.35, 0.85);
  inside.rotateZ(-Math.PI / 2);
  inside.translate(0.0115, 0, 0);
  const back = new ConeGeometry(0.034, 0.004, 3);
  back.rotateZ(Math.PI / 2);
  back.translate(-0.026, 0, 0);
  return join(
    part(rest, FRIED, 0.16),
    part(inside, '#d8b45a', 0.25),
    part(back, FRIED, 0.1),
  );
}

const plate = (r: number, hex = CREAM) =>
  join(
    part(
      lathe(
        [
          [r * 0.6, 0],
          [r * 0.66, 0.003],
          [r, 0.013],
          [r * 0.985, 0.0155],
          [r * 0.68, 0.006],
          [0, 0.005],
        ],
        20,
      ),
      hex,
    ),
    part(
      lathe(
        [
          [r * 0.93, 0.0143],
          [r * 0.87, 0.0125],
        ],
        20,
      ),
      '#3f7f86',
    ),
  );

/** A small steel bowl with something in it. */
const bowl = (r: number, hex: string) =>
  join(
    part(
      lathe(
        [
          [r * 0.55, 0.0],
          [r, 0.02],
          [r * 0.93, 0.02],
          [r * 0.8, 0.012],
        ],
        12,
      ),
      STEEL,
    ),
    part(disc(r * 0.88, 0.0155, 12), hex, 0.15),
  );

const crumbs = (hex: string, n: number, spread: number, seed: number) => {
  const r = dice(seed);
  return Array.from({ length: n }, () => {
    const a = r() * Math.PI * 2,
      d = Math.sqrt(r()) * spread,
      s = 0.0025 + r() * 0.003;
    const c = new BoxGeometry(s * 1.6, s, s);
    c.rotateY(r() * 3);
    c.translate(Math.cos(a) * d, 0.0065, Math.sin(a) * d);
    return part(c, hex, 0.2);
  });
};

/** Chutney at the left behind, where the samosa is dipped. */
const chutneyPlate = () =>
  join(
    plate(0.092),
    bowl(0.029, CHUTNEY).translate(-0.05, 0.006, -0.048),
    ...crumbs(FRIED, 5, 0.05, 3),
  );
const samosaPlate = () =>
  join(
    chutneyPlate(),
    samosa().rotateX(0.2).rotateY(2.2).translate(-0.028, 0.025, 0.036),
  );

/** A heap of rice with a few pieces in it. */
function heap(r: number, h: number, pieces: number, seed: number) {
  const mound = new SphereGeometry(1, 14, 5, 0, Math.PI * 2, 0, Math.PI / 2);
  const at = mound.getAttribute('position');
  for (let i = 0; i < at.count; i += 1) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    const bump =
      1 + 0.09 * Math.sin(x * 9 + z * 4) + 0.07 * Math.sin(z * 11 - x * 3);
    at.setXYZ(i, x * r * bump, y * h * bump, z * r * bump);
  }
  mound.computeVertexNormals();
  const random = dice(seed);
  const bits = Array.from({ length: pieces }, (_, i) => {
    const a = random() * Math.PI * 2,
      d = random() * 0.6;
    const bit = new SphereGeometry(0.009 + random() * 0.006, 6, 4);
    bit.scale(1.3, 0.8, 1);
    bit.rotateY(a * 2);
    bit.translate(
      Math.cos(a) * d * r,
      h * Math.sqrt(1 - d * d) + 0.001,
      Math.sin(a) * d * r,
    );
    return part(bit, ['#8a4b22', '#d98f2b', '#5f7f35'][i % 3]!, 0.2);
  });
  return join(part(mound, '#ecd9a0', 0.24), ...bits);
}
const ricePlate = (r: number, h: number, pieces: number) => () =>
  join(plate(0.108), heap(r, h, pieces, 11).translate(0, 0.006, 0));

/** The fingers hold the flat end; the bowl is ahead, 0.102 m from them. */
function spoon(): BufferGeometry {
  const handle = new BoxGeometry(0.125, 0.0022, 0.0075, 3, 1, 1);
  const at = handle.getAttribute('position');
  for (let i = 0; i < at.count; i += 1)
    at.setZ(i, at.getZ(i) * (at.getX(i) > 0 ? 0.62 : 1.15));
  handle.translate(0.0265, 0, 0);
  const dish = new SphereGeometry(1, 10, 3, 0, Math.PI * 2, Math.PI / 2, 1.2);
  dish.scale(0.022, 0.006, 0.0145);
  dish.translate(0.104, 0.0015, 0);
  const rim = lathe(
    [
      [1, 0],
      [0.72, -0.0022],
      [0, -0.003],
    ],
    10,
  );
  rim.scale(0.0215, 1, 0.014);
  rim.translate(0.104, 0.0012, 0);
  return join(part(handle, STEEL), part(dish, STEEL), part(rim, '#aeb3b8'));
}
const spoonFull = () =>
  join(
    spoon(),
    heap(1, 1, 0, 5).scale(0.019, 0.0095, 0.0125).translate(0.104, 0.0005, 0),
  );

/** Folded once, with brown spots. */
function bread(r: number) {
  const layer = (y: number, turn: number) => {
    const d = new CylinderGeometry(r, r, 0.003, 18, 1, false, 0, Math.PI);
    const at = d.getAttribute('position');
    for (let i = 0; i < at.count; i += 1)
      at.setY(
        i,
        at.getY(i) + 0.002 * Math.sin(at.getX(i) * 70 + at.getZ(i) * 50),
      );
    d.computeVertexNormals();
    return d.rotateY(turn).translate(0, y, 0);
  };
  const spots = [
    [0.02, 0.03],
    [-0.03, 0.025],
    [0.0, 0.055],
    [0.045, 0.02],
  ].map(([x, z]) =>
    part(disc(0.007, 0.0125, 6).scale(1.4, 1, 1).translate(x!, 0, z!), CHAR),
  );
  return join(
    part(layer(0.003, -Math.PI / 2), BREAD, 0.1),
    part(layer(0.0085, -Math.PI / 2 + 0.12), BREAD, 0.1),
    ...spots.map((s) => s.rotateY(0)),
  );
}
const rotiPlate = (r: number) => () =>
  join(
    plate(0.108),
    bread(r).rotateY(Math.PI).translate(0.0, 0.007, 0.055),
    bowl(0.033, CURRY).translate(0.055, 0.007, -0.052),
  );

/** A torn piece with some curry at its end. */
const bite = () =>
  join(
    part(
      new BoxGeometry(0.036, 0.004, 0.026, 2, 1, 2).translate(0.014, 0, 0),
      BREAD,
      0.18,
    ),
    part(new SphereGeometry(0.008, 6, 4).translate(0.03, 0.002, 0), CURRY, 0.2),
  );

const stick = (length: number) => new BoxGeometry(length, 0.008, 0.008);
function friesPlate(n: number) {
  return () => {
    const r = dice(29);
    const sticks = Array.from({ length: n }, (_, i) => {
      const s = stick(0.045 + r() * 0.025);
      s.rotateZ((r() - 0.5) * 0.7);
      s.rotateY(r() * Math.PI);
      const a = r() * Math.PI * 2,
        d = Math.sqrt(r()) * 0.045;
      s.translate(
        Math.cos(a) * d,
        0.012 + (i / 26) * 0.03 * (1 - d * 10),
        Math.sin(a) * d,
      );
      return part(s, FRY, 0.12);
    });
    return join(
      plate(0.092),
      ...sticks,
      part(
        new SphereGeometry(0.014, 8, 4)
          .scale(1, 0.35, 1)
          .translate(0.055, 0.0095, 0.03),
        '#a3201a',
      ),
    );
  };
}

/** Upright in the fist: wrapped in paper below, open above. */
const roll = (top: number) => () => {
  const paperPart = lathe(
    [
      [0, -0.08],
      [0.019, -0.079],
      [0.0225, 0.012],
      [0.0245, 0.02],
      [0.022, 0.0195],
    ],
    12,
  );
  const dough = new CylinderGeometry(0.0205, 0.0205, top - 0.0, 12, 2, true);
  dough.translate(0, top / 2, 0);
  const filling = new SphereGeometry(0.0185, 8, 4);
  filling.scale(1, 0.35, 1);
  filling.translate(0, top - 0.001, 0);
  const edge = new TorusGeometry(0.0185, 0.0028, 4, 12);
  edge.rotateX(Math.PI / 2);
  edge.translate(0, top, 0);
  return join(
    part(paperPart, '#ece6d8', 0.05),
    part(dough, BREAD, 0.2),
    part(filling, '#8d4a26', 0.35),
    part(edge, CHAR, 0.15),
  );
};

/** Folded, held at one end. */
const napkin = () =>
  join(
    part(
      new BoxGeometry(0.075, 0.004, 0.06, 3, 1, 2).translate(0.026, 0, 0),
      '#f4f2ee',
      0.05,
    ),
    part(
      new BoxGeometry(0.06, 0.004, 0.052, 1, 1, 1)
        .rotateX(0.09)
        .translate(0.024, 0.004, 0),
      '#ffffff',
    ),
  );

/** Things that the acts of `cafe` hold, and what stands on the table before them. */
export const CAFE_HELD: HeldRecord<'cafe'> = {
  'cafe.cup': cup,
  'cafe.paper': paper,
  'cafe.samosa': samosa,
  'cafe.samosa-bitten': samosaBitten,
  'cafe.samosas': samosaPlate,
  'cafe.chutney': chutneyPlate,
  'cafe.rice': ricePlate(0.074, 0.03, 9),
  'cafe.rice-half': ricePlate(0.055, 0.016, 5),
  'cafe.plate': () => join(plate(0.108), ...crumbs('#ecd9a0', 14, 0.055, 7)),
  'cafe.spoon': spoon,
  'cafe.spoon-full': spoonFull,
  'cafe.roti': rotiPlate(0.082),
  'cafe.roti-half': rotiPlate(0.06),
  'cafe.bite': bite,
  'cafe.fries': friesPlate(26),
  'cafe.fries-half': friesPlate(11),
  'cafe.fry': () => part(stick(0.055).translate(0.018, 0, 0), FRY, 0.1),
  'cafe.roll': roll(0.078),
  'cafe.roll-bitten': roll(0.05),
  'cafe.roll-plate': () => join(plate(0.1), ...crumbs(BREAD, 6, 0.05, 13)),
  'cafe.napkin': napkin,
};
