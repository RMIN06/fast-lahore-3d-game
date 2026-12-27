import { circle, ink, shade, shadow, shape } from './paint';
import type { C, Point } from './paint';

// Courts and grounds in metres, seen by a camera: from above like a plan, or
// from the stand. The same court works with every camera.
//
// Metres: x to the right, y up, z towards us; 0, 0, 0 is the middle of the
// court and its long side lies along z (away from us).

export type Spot = readonly [x: number, y: number, z: number];

export interface Camera {
  /** The point on the stage. */
  at(x: number, y: number, z: number): Point;
  /** How many px one metre is there: a person is `1.75 * cam.px(x, 0, z)` high. */
  px(x: number, y: number, z: number): number;
  /** From straight above: use `personAbove`. */
  above: boolean;
  /** Draws a flat shape in the space, cut off where it is behind us. */
  fill(c: C, points: readonly Spot[], color: string): void;
  /** A line painted on the ground, `wide` in metres. */
  stripe(c: C, from: Spot, to: Spot, color: string, wide?: number): void;
  /** A circle or a part of one on the ground (degrees, 0 is to the right). */
  arc(
    c: C,
    x: number,
    z: number,
    r: number,
    color: string,
    wide?: number,
    from?: number,
    to?: number,
  ): void;
}

const NEAR = 0.4;
abstract class Base implements Camera {
  abstract above: boolean;
  /** To the camera: right, up, distance. */
  protected abstract see(x: number, y: number, z: number): Spot;
  protected abstract flat(p: Spot): Point;
  abstract px(x: number, y: number, z: number): number;
  at(x: number, y: number, z: number): Point {
    const p = this.see(x, y, z);
    return this.flat(p[2] < NEAR ? [p[0], p[1], NEAR] : p);
  }
  fill(c: C, points: readonly Spot[], color: string): void {
    const seen = points.map((p) => this.see(...p)),
      kept: Point[] = [];
    seen.forEach((p, i) => {
      const q = seen[(i + 1) % seen.length]!;
      if (p[2] >= NEAR) kept.push(this.flat(p));
      if (p[2] >= NEAR !== q[2] >= NEAR) {
        const k = (NEAR - p[2]) / (q[2] - p[2]);
        kept.push(
          this.flat([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, NEAR]),
        );
      }
    });
    if (kept.length > 2) shape(c, kept, color);
  }
  stripe(c: C, a: Spot, b: Spot, color: string, wide = 0.08): void {
    const dx = b[0] - a[0],
      dz = b[2] - a[2],
      n = Math.hypot(dx, dz) || 1;
    const px = ((-dz / n) * wide) / 2,
      pz = ((dx / n) * wide) / 2;
    this.fill(
      c,
      [
        [a[0] + px, a[1], a[2] + pz],
        [b[0] + px, b[1], b[2] + pz],
        [b[0] - px, b[1], b[2] - pz],
        [a[0] - px, a[1], a[2] - pz],
      ],
      color,
    );
  }
  arc(
    c: C,
    x: number,
    z: number,
    r: number,
    color: string,
    wide = 0.08,
    from = 0,
    to = 360,
  ): void {
    const n = Math.max(6, Math.ceil(Math.abs(to - from) / 9));
    let last: Spot | undefined;
    for (let i = 0; i <= n; i += 1) {
      const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
      const p: Spot = [x + Math.cos(a) * r, 0, z + Math.sin(a) * r];
      if (last) this.stripe(c, last, p, color, wide);
      last = p;
    }
  }
}

class Stand extends Base {
  readonly above = false;
  private readonly right: Spot;
  private readonly up: Spot;
  private readonly ahead: Spot;
  private readonly zoom: number;
  constructor(
    private readonly eye: Spot,
    to: Spot,
    wide: number,
    private readonly mid: Point,
  ) {
    super();
    const d = [to[0] - eye[0], to[1] - eye[1], to[2] - eye[2]] as const,
      n = Math.hypot(...d);
    this.ahead = [d[0] / n, d[1] / n, d[2] / n];
    const [ax, ay, az] = this.ahead,
      f = Math.hypot(ax, az);
    this.right = [-az / f, 0, ax / f];
    this.up = [(-ax * ay) / f, f, (-az * ay) / f];
    this.zoom = 480 / Math.tan((wide * Math.PI) / 360);
  }
  protected see(x: number, y: number, z: number): Spot {
    const p = [x - this.eye[0], y - this.eye[1], z - this.eye[2]] as const;
    const dot = (v: Spot) => p[0] * v[0] + p[1] * v[1] + p[2] * v[2];
    return [dot(this.right), dot(this.up), dot(this.ahead)];
  }
  protected flat([x, y, d]: Spot): Point {
    const k = this.zoom / d;
    return [this.mid[0] + x * k, this.mid[1] - y * k];
  }
  px(x: number, y: number, z: number): number {
    return this.zoom / Math.max(NEAR, this.see(x, y, z)[2]);
  }
}
class Plan extends Base {
  readonly above = true;
  constructor(
    private readonly x: number,
    private readonly z: number,
    private readonly scale: number,
    private readonly turned: boolean,
    private readonly mid: Point,
  ) {
    super();
  }
  protected see(x: number, _y: number, z: number): Spot {
    const a = x - this.x,
      b = z - this.z;
    // Turned: the far end (-z) lies at the right.
    return this.turned ? [-b, -a, 1] : [a, -b, 1];
  }
  protected flat([x, y]: Spot): Point {
    return [this.mid[0] + x * this.scale, this.mid[1] - y * this.scale];
  }
  px(): number {
    return this.scale;
  }
}
/**
 * From the stand or from behind the player. `wide` is the angle of the lens.
 * @example camera([0, 5, 14], [0, 0, 0])
 */
export const camera = (
  eye: Spot,
  to: Spot,
  wide = 50,
  mid: Point = [480, 270],
): Camera => new Stand(eye, to, wide, mid);
/**
 * Straight from above. `metres` fit into the width of the stage; `turned` lays
 * the long side across the picture (the far end, -z, is then at the right).
 */
export const plan = (how: {
  metres: number;
  x?: number;
  z?: number;
  turned?: boolean;
  mid?: Point;
}): Camera =>
  new Plan(
    how.x ?? 0,
    how.z ?? 0,
    960 / how.metres,
    how.turned ?? false,
    how.mid ?? [480, 270],
  );

// ---- courts

export type Court =
  | 'cricket'
  | 'futsal'
  | 'basketball'
  | 'badminton'
  | 'tabletennis'
  | 'street'
  | 'yard';

const rect = (
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  y = 0,
): readonly Spot[] => [
  [x0, y, z0],
  [x1, y, z0],
  [x1, y, z1],
  [x0, y, z1],
];
/** Size of each court: half its width and half its length (m). */
export const COURTS: Record<Court, readonly [number, number]> = {
  cricket: [1.52, 10.06],
  futsal: [10, 20],
  basketball: [7.5, 14],
  badminton: [3.05, 6.7],
  tabletennis: [0.7625, 1.37],
  street: [3.4, 14],
  yard: [6, 8],
};
/** The ground of a game with its lines. Everything outside it is filled as well. */
export function court(
  c: C,
  cam: Camera,
  kind: Court,
  how: { color?: string; around?: string; net?: boolean } = {},
): void {
  const [w, l] = COURTS[kind];
  const white = '#fdfbf2';
  const far = 60;
  const border = (x: number, z: number, wide: number, color = white) => {
    cam.stripe(c, [-x, 0, -z], [x, 0, -z], color, wide);
    cam.stripe(c, [-x, 0, z], [x, 0, z], color, wide);
    cam.stripe(c, [-x, 0, -z], [-x, 0, z], color, wide);
    cam.stripe(c, [x, 0, -z], [x, 0, z], color, wide);
  };
  const ground = (color: string) =>
    cam.fill(c, rect(-far, -far, far, far), color);
  /** Mown grass: light and dark bands. */
  const bands = (x: number, z: number, wide: number, color: string) => {
    for (let i = -Math.ceil(z / wide); i < z / wide; i += 1)
      if (i % 2)
        cam.fill(
          c,
          rect(-x, Math.max(-z, i * wide), x, Math.min(z, (i + 1) * wide)),
          color,
        );
  };
  switch (kind) {
    case 'cricket': {
      const grass = how.around ?? ink.grass;
      ground(grass);
      bands(far, far, 5, shade(grass, -0.07));
      cam.fill(c, rect(-w, -l - 1.6, w, l + 1.6), how.color ?? ink.sand);
      cam.fill(
        c,
        rect(-w * 0.45, -l, w * 0.45, l),
        shade(how.color ?? ink.sand, 0.12),
      );
      for (const s of [-1, 1]) {
        const z = s * l;
        cam.stripe(c, [-1.32, 0, z], [1.32, 0, z], white);
        cam.stripe(c, [-1.6, 0, z - s * 1.22], [1.6, 0, z - s * 1.22], white);
        for (const x of [-1.32, 1.32])
          cam.stripe(c, [x, 0, z - s * 1.22], [x, 0, z + s * 1.3], white);
      }
      return;
    }
    case 'futsal': {
      const turf = how.color ?? '#3f9b62';
      ground(how.around ?? shade(turf, -0.28));
      cam.fill(c, rect(-w - 1, -l - 1, w + 1, l + 1), shade(turf, -0.08));
      cam.fill(c, rect(-w, -l, w, l), turf);
      bands(w, l, 4, shade(turf, 0.07));
      border(w, l, 0.12);
      cam.stripe(c, [-w, 0, 0], [w, 0, 0], white, 0.12);
      cam.arc(c, 0, 0, 3, white, 0.12);
      for (const s of [-1, 1]) {
        const a = s < 0 ? 0 : 180;
        cam.arc(
          c,
          -1.5,
          s * l,
          6,
          white,
          0.12,
          s < 0 ? 90 : 180,
          a + (s < 0 ? 180 : 90),
        );
        cam.arc(
          c,
          1.5,
          s * l,
          6,
          white,
          0.12,
          s < 0 ? 0 : 270,
          s < 0 ? 90 : 360,
        );
        cam.stripe(
          c,
          [-1.5, 0, s * (l - 6)],
          [1.5, 0, s * (l - 6)],
          white,
          0.12,
        );
        goal(c, cam, s * l, s);
      }
      return;
    }
    case 'basketball': {
      const floor = how.color ?? '#d7925a';
      ground(how.around ?? '#5a7f9c');
      cam.fill(c, rect(-w, -l, w, l), floor);
      for (const s of [-1, 1]) {
        cam.fill(
          c,
          rect(-2.45, s * l, 2.45, s * (l - 5.8)),
          how.around ?? '#c4573f',
        );
        const z = s * (l - 5.8);
        cam.stripe(c, [-2.45, 0, s * l], [-2.45, 0, z], white, 0.07);
        cam.stripe(c, [2.45, 0, s * l], [2.45, 0, z], white, 0.07);
        cam.stripe(c, [-2.45, 0, z], [2.45, 0, z], white, 0.07);
        cam.arc(c, 0, z, 1.8, white, 0.07);
        const h = s * (l - 1.575);
        cam.arc(
          c,
          0,
          h,
          6.75,
          white,
          0.07,
          s < 0 ? 12 : 192,
          s < 0 ? 168 : 348,
        );
        for (const x of [-6.6, 6.6])
          cam.stripe(c, [x, 0, s * l], [x, 0, h - s * 1.4], white, 0.07);
      }
      border(w, l, 0.08);
      cam.stripe(c, [-w, 0, 0], [w, 0, 0], white, 0.07);
      cam.arc(c, 0, 0, 1.8, white, 0.07);
      return;
    }
    case 'badminton': {
      const mat = how.color ?? '#3a8f6b';
      ground(how.around ?? '#c79a67');
      cam.fill(
        c,
        rect(-w - 0.9, -l - 0.9, w + 0.9, l + 0.9),
        shade(mat, -0.12),
      );
      cam.fill(c, rect(-w, -l, w, l), mat);
      border(w, l, 0.05);
      for (const x of [-2.59, 2.59])
        cam.stripe(c, [x, 0, -l], [x, 0, l], white, 0.05);
      for (const s of [-1, 1]) {
        cam.stripe(c, [-w, 0, s * 1.98], [w, 0, s * 1.98], white, 0.05);
        cam.stripe(
          c,
          [-w, 0, s * (l - 0.76)],
          [w, 0, s * (l - 0.76)],
          white,
          0.05,
        );
        cam.stripe(c, [0, 0, s * 1.98], [0, 0, s * l], white, 0.05);
      }
      if (how.net !== false) net(c, cam, w, 1.55, 0.8);
      return;
    }
    case 'tabletennis': {
      const top = how.color ?? '#2c6fb0',
        y = 0.76;
      ground(how.around ?? '#b98a5e');
      if (!cam.above) {
        cam.fill(
          c,
          rect(-w - 0.1, -l - 0.05, w + 0.1, l + 0.1, 0.002),
          'rgba(20,20,48,.22)',
        );
        for (const z of [-l + 0.3, l - 0.3])
          for (const x of [-w + 0.12, w - 0.12]) {
            const a = cam.at(x, 0, z),
              b = cam.at(x, y, z);
            c.beginPath();
            c.moveTo(...a);
            c.lineTo(...b);
            c.lineWidth = Math.max(3, 0.05 * cam.px(x, y, z));
            c.strokeStyle = '#38415f';
            c.stroke();
          }
        cam.fill(
          c,
          [
            [-w, y, l],
            [w, y, l],
            [w, y - 0.06, l],
            [-w, y - 0.06, l],
          ],
          shade(top, -0.4),
        );
      }
      cam.fill(c, rect(-w, -l, w, l, y), top);
      const lines = (a: Spot, b: Spot, wide: number) =>
        cam.stripe(c, a, b, white, wide);
      for (const s of [-1, 1]) {
        lines([-w, y, s * (l - 0.01)], [w, y, s * (l - 0.01)], 0.025);
        lines([s * (w - 0.01), y, -l], [s * (w - 0.01), y, l], 0.025);
      }
      lines([0, y, -l], [0, y, l], 0.01);
      if (how.net !== false) net(c, cam, w + 0.14, y + 0.1525, y);
      return;
    }
    case 'street': {
      ground(how.around ?? '#b9a78c');
      cam.fill(c, rect(-w, -far, w, far), how.color ?? '#a9a3a0');
      for (let z = -far; z < far; z += 3)
        cam.stripe(c, [-w, 0, z], [w, 0, z], 'rgba(40,40,60,.1)', 0.06);
      for (const s of [-1, 1])
        cam.stripe(c, [s * w, 0, -far], [s * w, 0, far], '#8c8078', 0.24);
      return;
    }
    case 'yard': {
      ground(how.around ?? '#a89a88');
      const paving = how.color ?? '#c9bca8';
      cam.fill(c, rect(-w, -l, w, l), paving);
      for (let x = -w; x <= w; x += 1)
        cam.stripe(c, [x, 0, -l], [x, 0, l], shade(paving, -0.1), 0.03);
      for (let z = -l; z <= l; z += 1)
        cam.stripe(c, [-w, 0, z], [w, 0, z], shade(paving, -0.1), 0.03);
    }
  }
}
/** A net across the middle, from height `low` to `high` (m). */
function net(c: C, cam: Camera, w: number, high: number, low: number) {
  if (cam.above) {
    cam.stripe(c, [-w, 0, 0], [w, 0, 0], ink.dark, 0.09);
    cam.stripe(c, [-w, 0, 0], [w, 0, 0], '#fdfbf2', 0.04);
    return;
  }
  c.save();
  c.lineCap = 'round';
  c.strokeStyle = 'rgba(27,33,71,.5)';
  c.lineWidth = 1;
  c.beginPath();
  for (let i = 0; i <= 26; i += 1) {
    const x = -w + (i / 26) * 2 * w;
    c.moveTo(...cam.at(x, low, 0));
    c.lineTo(...cam.at(x, high, 0));
  }
  for (let i = 0; i <= 5; i += 1) {
    const y = low + ((high - low) * i) / 5;
    c.moveTo(...cam.at(-w, y, 0));
    c.lineTo(...cam.at(w, y, 0));
  }
  c.stroke();
  const post = (x: number) => {
    c.beginPath();
    c.moveTo(...cam.at(x, low > 0.7 && high < 1 ? low - 0.02 : 0, 0));
    c.lineTo(...cam.at(x, high, 0));
    c.stroke();
  };
  c.strokeStyle = ink.dark;
  c.lineWidth = Math.max(3, 0.05 * cam.px(0, 1, 0));
  post(-w);
  post(w);
  c.strokeStyle = '#fdfbf2';
  c.lineWidth = Math.max(3, (high - low) * 0.12 * cam.px(0, high, 0));
  c.beginPath();
  c.moveTo(...cam.at(-w, high, 0));
  c.lineTo(...cam.at(w, high, 0));
  c.stroke();
  c.restore();
}
/** A small goal (3 by 2 m) on the line z; `s` is the side where the net hangs. */
function goal(c: C, cam: Camera, z: number, s: number) {
  const back = z + s * 1;
  c.save();
  c.lineJoin = c.lineCap = 'round';
  c.strokeStyle = 'rgba(253,251,242,.55)';
  c.lineWidth = 1.2;
  c.beginPath();
  if (cam.above) {
    for (let i = 0; i <= 10; i += 1) {
      const x = -1.5 + i * 0.3;
      c.moveTo(...cam.at(x, 0, z));
      c.lineTo(...cam.at(x, 0, back));
    }
    for (let i = 0; i <= 3; i += 1) {
      c.moveTo(...cam.at(-1.5, 0, z + (s * i) / 3));
      c.lineTo(...cam.at(1.5, 0, z + (s * i) / 3));
    }
    c.stroke();
    cam.stripe(c, [-1.5, 0, z], [1.5, 0, z], '#e0483c', 0.2);
  } else {
    for (let i = 0; i <= 12; i += 1) {
      const x = -1.5 + i * 0.25;
      c.moveTo(...cam.at(x, 2, z));
      c.lineTo(...cam.at(x, 0, back));
    }
    for (let i = 0; i <= 8; i += 1) {
      const k = i / 8;
      c.moveTo(...cam.at(-1.5, 2 - 2 * k, z + s * k));
      c.lineTo(...cam.at(1.5, 2 - 2 * k, z + s * k));
    }
    c.stroke();
    const frame = () => {
      c.beginPath();
      c.moveTo(...cam.at(-1.5, 0, z));
      c.lineTo(...cam.at(-1.5, 2, z));
      c.lineTo(...cam.at(1.5, 2, z));
      c.lineTo(...cam.at(1.5, 0, z));
      c.stroke();
    };
    const wide = Math.max(3, 0.1 * cam.px(0, 1, z));
    c.strokeStyle = ink.dark;
    c.lineWidth = wide + 3;
    frame();
    c.strokeStyle = '#fdfbf2';
    c.lineWidth = wide;
    frame();
  }
  c.restore();
}
/** Backboard, ring and net at one end: -1 the far one, 1 the near one. */
export function hoop(c: C, cam: Camera, end: -1 | 1 = -1, shake = 0): void {
  const l = COURTS.basketball[1],
    board = end * (l - 1.2),
    mid = end * (l - 1.575);
  if (cam.above) {
    cam.stripe(c, [-0.9, 0, board], [0.9, 0, board], ink.dark, 0.14);
    const [x, y] = cam.at(0, 0, mid);
    circle(
      c,
      x,
      y,
      Math.max(4, 0.23 * cam.px(0, 0, mid)),
      undefined,
      ink.orange,
      3,
    );
    return;
  }
  const px = cam.px(0, 3, mid);
  c.save();
  c.lineCap = 'round';
  c.strokeStyle = '#4a5578';
  c.lineWidth = 0.16 * px;
  c.beginPath();
  c.moveTo(...cam.at(0, 0, end * (l + 0.9)));
  c.lineTo(...cam.at(0, 2.7, end * (l + 0.9)));
  c.lineTo(...cam.at(0, 3.3, board));
  c.stroke();
  const b: Spot[] = [
    [-0.9, 2.9, board],
    [0.9, 2.9, board],
    [0.9, 3.95, board],
    [-0.9, 3.95, board],
  ];
  shape(
    c,
    b.map((p) => cam.at(...p)),
    '#fdfbf2',
    ink.dark,
    3,
  );
  shape(
    c,
    (
      [
        [-0.3, 3.05, board],
        [0.3, 3.05, board],
        [0.3, 3.5, board],
        [-0.3, 3.5, board],
      ] as Spot[]
    ).map((p) => cam.at(...p)),
    undefined,
    ink.red,
    Math.max(2, 0.05 * px),
  );
  const [x, y] = cam.at(0, 3.05, mid),
    r = 0.23 * px,
    flat = 0.32,
    low = 0.42 * px;
  c.strokeStyle = '#fdfbf2';
  c.lineWidth = Math.max(1.2, 0.02 * px);
  c.beginPath();
  for (let i = 0; i < 9; i += 1) {
    const a = (i / 9) * Math.PI * 2,
      e = a + 0.7;
    for (const d of [e, a - 0.7]) {
      c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r * flat);
      c.lineTo(
        x + Math.cos(d) * r * 0.6 + shake * r * 0.6,
        y + low + Math.sin(d) * r * flat * 0.6,
      );
    }
  }
  c.stroke();
  c.beginPath();
  c.ellipse(x, y, r, r * flat, 0, 0, Math.PI * 2);
  c.strokeStyle = ink.dark;
  c.lineWidth = Math.max(4, 0.075 * px);
  c.stroke();
  c.strokeStyle = ink.orange;
  c.lineWidth = Math.max(2.5, 0.05 * px);
  c.stroke();
  c.restore();
}
/** Three stumps and their bails; `out` 0..1 lets them fly. */
export function stumps(
  c: C,
  x: number,
  y: number,
  h: number,
  out = 0,
  dir = 1,
): void {
  shadow(c, x, y, h * 0.28, h * 0.06, 0.26);
  const w = h * 0.075,
    gap = h * 0.155;
  for (let i = -1; i <= 1; i += 1) {
    c.save();
    c.translate(x + i * gap + dir * out * h * (0.25 + 0.12 * i), y);
    c.rotate(dir * out * (0.7 + 0.35 * i));
    c.beginPath();
    c.roundRect(-w / 2, -h, w, h, w / 2);
    c.lineWidth = 3;
    c.strokeStyle = shade('#e7bd74', -0.5);
    c.stroke();
    c.fillStyle = '#f0ca85';
    c.fill();
    c.fillStyle = 'rgba(120,70,20,.25)';
    c.fillRect(w * 0.08, -h + w * 0.5, w * 0.34, h - w * 0.5);
    c.restore();
  }
  for (const s of [-0.5, 0.5]) {
    c.save();
    c.translate(
      x + s * gap + dir * out * h * (0.6 + s * 0.5),
      y - h - w * 0.2 - out * (1.5 - out) * h * 0.6,
    );
    c.rotate(out * 7 * (s + 0.8));
    c.beginPath();
    c.roundRect(-gap * 0.5, -w * 0.4, gap, w * 0.7, w * 0.3);
    c.lineWidth = 2;
    c.strokeStyle = shade('#e7bd74', -0.5);
    c.stroke();
    c.fillStyle = '#d99a4e';
    c.fill();
    c.restore();
  }
}
