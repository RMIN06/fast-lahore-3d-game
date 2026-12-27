import { circle, mix, oval, shade, shadow, text } from './paint';
import type { C, Point } from './paint';
import { stand } from './poses';
import type { Limb, Pose } from './poses';
import { clamp } from './time';

// People with joints. The pose is worked out in space and then seen from any
// side (`turn`), so one pose serves for the side, the front and the back;
// `personAbove` shows the same poses from above.

export interface Look {
  /** A woman always wears a headscarf, long sleeves and loose clothes. */
  woman?: boolean;
  /** kameez (default), shirt (with trousers), sport (jersey and track pants). */
  wear?: 'kameez' | 'shirt' | 'sport';
  /** Kameez, shirt or jersey. */
  top?: string;
  /** Shalwar or trousers. */
  bottom?: string;
  shoes?: string;
  skin?: string;
  hair?: string;
  scarf?: string;
  /** Waistcoat over the kameez. */
  vest?: string;
  beard?: boolean;
  glasses?: boolean;
  /** Cap with a peak, in this colour; `helmet` for the batsman. */
  cap?: string;
  helmet?: string;
  /** On the back and chest of a jersey. */
  number?: string;
  /** Backpack. */
  bag?: string;
}

const SKIN = ['#e3ae82', '#d39a6c', '#c48a5e', '#b27a50'] as const;
/** Invented people, ready to use. Team colours: `team('#2f66c8')`. */
export const looks = {
  /** "You" in the pictures: always the same, so that he is found at once. */
  you: { top: '#1aa6b4', bottom: '#f3eee4', skin: SKIN[1], vest: '#24356f' },
  youGirl: {
    woman: true,
    top: '#1aa6b4',
    bottom: '#f3eee4',
    scarf: '#24356f',
    skin: SKIN[0],
  },
  boy: { wear: 'shirt', top: '#f2913d', bottom: '#3a4566', skin: SKIN[2] },
  boyTwo: {
    wear: 'shirt',
    top: '#7fa650',
    bottom: '#5b4b3f',
    skin: SKIN[0],
    glasses: true,
  },
  boyThree: { top: '#8c7ac0', bottom: '#efe9dc', skin: SKIN[3] },
  girl: {
    woman: true,
    top: '#c8577a',
    bottom: '#f2e3d5',
    scarf: '#f3d9de',
    skin: SKIN[1],
  },
  girlTwo: {
    woman: true,
    top: '#4a7f6b',
    bottom: '#e6e2d3',
    scarf: '#d9b45f',
    skin: SKIN[2],
  },
  girlThree: {
    woman: true,
    top: '#5b63a8',
    bottom: '#dfe3f2',
    scarf: '#343b73',
    skin: SKIN[0],
  },
  teacher: {
    top: '#e9e2d2',
    bottom: '#e9e2d2',
    vest: '#5d4334',
    skin: SKIN[1],
    beard: true,
    glasses: true,
  },
  teacherWoman: {
    woman: true,
    top: '#7b3f5c',
    bottom: '#4b2a3b',
    scarf: '#e7d3c0',
    skin: SKIN[1],
    glasses: true,
  },
  guard: {
    wear: 'shirt',
    top: '#4c5d78',
    bottom: '#2d3850',
    cap: '#2d3850',
    skin: SKIN[3],
    beard: true,
    hair: '#4a4540',
  },
  cook: {
    top: '#f1ece0',
    bottom: '#d9d2c2',
    vest: '#c0503f',
    skin: SKIN[2],
    beard: true,
  },
} satisfies Record<string, Look>;
/** Jersey and track pants in a team's colour. */
export const team = (color: string, more: Look = {}): Look => ({
  wear: 'sport',
  top: color,
  bottom: shade(color, -0.45),
  shoes: '#f4f1ea',
  ...more,
});

/**
 * Something goes from one person to another, or one touches the other: only
 * between men or between women. While developing and in the tests (which draw
 * every film) anything else is an error; for a player it changes nothing.
 */
export function hands(from: Look, to: Look): void {
  if (import.meta.env.DEV && Boolean(from.woman) !== Boolean(to.woman))
    throw new Error('Handed over between a man and a woman');
}

export type Mood = 'happy' | 'plain' | 'oh' | 'angry' | 'sad';

export interface Person {
  x: number;
  /** The ground under the feet. */
  y: number;
  /** Height (px): 150 to 230 for the people one looks at, 60 to 110 in the distance. */
  h: number;
  look?: Look;
  pose?: Pose;
  /** Seen from: 0 faces right, 90 faces us, 180 faces left, 270 shows the back. */
  turn?: number;
  mood?: Mood;
  /** Time of the step: he breathes and blinks. */
  t?: number;
  /** Takes the hands to points of the stage (elbows find their way). */
  hands?: { right?: Point | undefined; left?: Point | undefined };
  /** The same for the feet: pedals, a ball. */
  feet?: { right?: Point | undefined; left?: Point | undefined };
  /** Puts the hips here instead of the feet on the ground: seats, bikes. */
  hip?: Point;
  /** Draws something in the hand: 0, 0 is the hand, x goes on along the arm. */
  inRight?: ((c: C) => void) | undefined;
  inLeft?: ((c: C) => void) | undefined;
  /** No shadow (in the air, on a chair, or drawn by yourself). */
  noShadow?: boolean;
  alpha?: number;
}
/** Where the parts of a person are on the stage, to put things there. */
export interface Joints {
  right: Point;
  left: Point;
  head: Point;
  chest: Point;
  hip: Point;
  footR: Point;
  footL: Point;
}

/** Where hair begins and a beard ends: round the head from the face, and up (degrees). */
const HAIR = [
  [0, 40],
  [28, 44],
  [52, 34],
  [66, 14],
  [76, -6],
  [84, 6],
  [100, 14],
  [112, -14],
  [140, -34],
  [180, -40],
] as const;
const BEARD = [
  [0, -17],
  [18, -15],
  [34, -26],
  [58, -24],
  [76, -4],
  [88, 0],
] as const;

// Lengths, as parts of the height. The head is a little large: faces matter.
const THIGH = 0.225,
  SHIN = 0.225,
  SOLE = 0.036,
  SPINE = 0.29,
  UPPER = 0.16,
  FORE = 0.145,
  HEAD = 0.082,
  WIDE = 0.097,
  HIPS = 0.05;

/** x to the right, y down, d towards us. */
interface P {
  x: number;
  y: number;
  d: number;
}
const RAD = Math.PI / 180;
const DARK = 0.42;

/** Points of the space round the person (ahead, up, right) on the picture. */
class Eye {
  readonly cos: number;
  readonly sin: number;
  constructor(turn: number) {
    this.cos = Math.cos(turn * RAD);
    this.sin = Math.sin(turn * RAD);
  }
  see(from: P, f: number, u: number, r: number): P {
    return {
      x: from.x + f * this.cos - r * this.sin,
      y: from.y - u,
      d: from.d + f * this.sin + r * this.cos,
    };
  }
}

/** One piece of a limb. `s` 1 right, -1 left. */
function bone(
  eye: Eye,
  from: P,
  long: number,
  swing: number,
  out: number,
  s: number,
): P {
  const a = swing * RAD,
    o = out * RAD,
    k = Math.cos(o);
  return eye.see(
    from,
    long * Math.sin(a) * k,
    -long * Math.cos(a) * k,
    s * long * Math.sin(o),
  );
}
const low = (l: Limb) => l[3] ?? l[1] * (1 - Math.min(1, Math.abs(l[2]) / 90));

/** Two bones that end at `to`; the joint goes to the side of (px, py). */
function bend(
  from: P,
  to: P,
  one: number,
  two: number,
  px: number,
  py: number,
): [joint: P, end: P] {
  let dx = to.x - from.x,
    dy = to.y - from.y,
    far = Math.hypot(dx, dy) || 1e-4;
  const most = (one + two) * 0.999;
  if (far > most) {
    dx *= most / far;
    dy *= most / far;
    far = most;
  }
  const a = (one * one - two * two + far * far) / (2 * far),
    h = Math.sqrt(Math.max(0, one * one - a * a));
  const ux = dx / far,
    uy = dy / far;
  const s = -uy * px + ux * py >= 0 ? 1 : -1;
  return [
    {
      x: from.x + ux * a - uy * h * s,
      y: from.y + uy * a + ux * h * s,
      d: (from.d + to.d) / 2,
    },
    { x: from.x + dx, y: from.y + dy, d: to.d },
  ];
}

// ---- drawing

/** A round piece that gets thinner. */
function piece(c: C, a: P, ra: number, b: P, rb: number, dx = 0, dy = 0): void {
  const n = Math.atan2(b.y - a.y, b.x - a.x),
    // Where the two circles touch their common line.
    far = Math.hypot(b.x - a.x, b.y - a.y) || 1e-4,
    e = Math.acos(clamp((ra - rb) / far, -1, 1));
  c.moveTo(a.x + dx + Math.cos(n + e) * ra, a.y + dy + Math.sin(n + e) * ra);
  c.arc(a.x + dx, a.y + dy, ra, n + e, n - e + Math.PI * 2);
  c.arc(b.x + dx, b.y + dy, rb, n - e, n + e);
  c.closePath();
}
/** Upper and lower part of a limb as one: dark edge, colour, light side. */
function limbOf(
  c: C,
  a: P,
  ra: number,
  b: P,
  rb: number,
  e: P,
  re: number,
  color: string,
  edge: number,
): void {
  c.beginPath();
  piece(c, a, ra, b, rb);
  piece(c, b, rb, e, re);
  c.lineJoin = 'round';
  c.lineWidth = edge * 2;
  c.strokeStyle = shade(color, -DARK);
  c.stroke();
  c.fillStyle = shade(color, -0.1);
  c.fill();
  c.beginPath();
  piece(c, a, ra * 0.62, b, rb * 0.62, -ra * 0.24, -ra * 0.1);
  piece(c, b, rb * 0.62, e, re * 0.62, -rb * 0.24, -rb * 0.1);
  c.fillStyle = shade(color, 0.1);
  c.fill();
}

interface Side {
  /** 1 right, -1 left. */
  s: number;
  shoulder: P;
  elbow: P;
  hand: P;
  hip: P;
  knee: P;
  ankle: P;
  /** Direction of the foot on the picture. */
  fx: number;
  fy: number;
}

/** The whole body in px, standing at 0, 0 (or with the hips there). */
interface Body {
  eye: Eye;
  hip: P;
  chest: P;
  neck: P;
  head: P;
  sides: [Side, Side];
}

function build(p: Person, pose: Pose, turn: number, h: number): Body {
  const eye = new Eye(turn);
  const o: P = { x: 0, y: 0, d: 0 };
  const breath = p.t === undefined ? 0 : Math.sin(p.t * 2.1 + h) * 0.0025;
  const lean = pose.lean * RAD,
    aside = pose.side * RAD;
  const spine = (long: number) =>
    eye.see(
      o,
      Math.sin(lean) * long * h,
      Math.cos(lean) * Math.cos(aside) * long * h,
      Math.sin(aside) * long * h,
    );
  const chest = spine(SPINE + breath);
  const neck = spine(SPINE + 0.035 + breath);
  const nod = (pose.lean * 0.45 + pose.head * 0.5) * RAD;
  const head = eye.see(
    neck,
    Math.sin(nod) * (HEAD + 0.02) * h,
    Math.cos(nod) * (HEAD + 0.012) * h,
    Math.sin(aside * 0.4) * HEAD * h,
  );
  const tw = pose.twist * RAD;
  const one = (s: 1 | -1): Side => {
    const arm = s > 0 ? pose.armR : pose.armL,
      leg = s > 0 ? pose.legR : pose.legL;
    const shoulder = eye.see(
      chest,
      s * Math.sin(tw) * WIDE * h,
      -s * Math.sin(aside) * WIDE * h - 0.026 * h,
      s * Math.cos(tw) * WIDE * h,
    );
    const elbow = bone(eye, shoulder, UPPER * h, arm[0], arm[1], s);
    const hand = bone(eye, elbow, FORE * h, arm[0] + arm[2], low(arm), s);
    const hip = eye.see(o, 0, 0, s * HIPS * h);
    const knee = bone(eye, hip, THIGH * h, leg[0], leg[1], s);
    const shin = leg[0] - leg[2];
    const ankle = bone(eye, knee, SHIN * h, shin, low(leg), s);
    return {
      s,
      shoulder,
      elbow,
      hand,
      hip,
      knee,
      ankle,
      fx: eye.cos * Math.cos(shin * RAD),
      fy: -Math.sin(shin * RAD),
    };
  };
  const body: Body = {
    eye,
    hip: o,
    chest,
    neck,
    head,
    sides: [one(1), one(-1)],
  };
  // The whole of it falls: turned round the hips on the picture.
  if (pose.tilt) {
    const a = pose.tilt * RAD * (eye.cos < -0.05 ? -1 : 1),
      k = Math.cos(a),
      n = Math.sin(a);
    const turned = (q: P) => {
      const { x, y } = q;
      q.x = x * k - y * n;
      q.y = x * n + y * k;
    };
    [chest, neck, head].forEach(turned);
    for (const l of body.sides) {
      [l.shoulder, l.elbow, l.hand, l.hip, l.knee, l.ankle].forEach(turned);
      const { fx, fy } = l;
      l.fx = fx * k - fy * n;
      l.fy = fx * n + fy * k;
    }
  }
  // Down to the ground with the lowest part.
  let down = Math.max(0.075 * h, chest.y + 0.07 * h, head.y + HEAD * h);
  for (const l of body.sides)
    down = Math.max(down, l.ankle.y + SOLE * h, l.knee.y + 0.045 * h);
  const dx = p.hip ? p.hip[0] - p.x : 0,
    dy = p.hip ? p.hip[1] - p.y : -down - pose.lift * h;
  for (const q of [body.hip, chest, neck, head]) {
    q.x += dx;
    q.y += dy;
  }
  for (const l of body.sides) {
    for (const q of [l.shoulder, l.elbow, l.hand, l.hip, l.knee, l.ankle]) {
      q.x += dx;
      q.y += dy;
    }
    // Flat on the ground, pointed in the air.
    const flat = p.hip ? 0 : 1 - clamp((-SOLE * h - l.ankle.y) / (0.09 * h));
    l.fx += (eye.cos - l.fx) * flat;
    l.fy *= 1 - flat;
    const foot = l.s > 0 ? p.feet?.right : p.feet?.left;
    if (foot) {
      [l.knee, l.ankle] = bend(
        l.hip,
        { x: foot[0] - p.x, y: foot[1] - p.y - SOLE * h, d: l.ankle.d },
        THIGH * h,
        SHIN * h,
        eye.cos + (Math.abs(eye.cos) < 0.3 ? -l.s * eye.sin : 0),
        -0.4,
      );
      l.fx = eye.cos;
      l.fy = 0;
    }
    const hand = l.s > 0 ? p.hands?.right : p.hands?.left;
    if (hand) {
      const away = -l.s * eye.sin;
      [l.elbow, l.hand] = bend(
        l.shoulder,
        {
          x: hand[0] - p.x,
          y: hand[1] - p.y,
          d: l.shoulder.d + 0.1 * h * Math.max(0.4, eye.sin),
        },
        UPPER * h,
        FORE * h,
        -eye.cos * 0.5 + away * 0.8,
        0.9,
      );
    }
  }
  return body;
}

function drawLeg(c: C, l: Side, b: Body, look: Look, h: number, edge: number) {
  const loose = look.woman || (look.wear ?? 'kameez') === 'kameez';
  const color = look.bottom ?? '#f0ebdf';
  const shoe = look.shoes ?? (look.woman ? shade(color, -0.55) : '#5a3d2c');
  // The shoe, with its sole.
  const { x, y } = l.ankle,
    long = 0.088 * h,
    front = Math.max(0, b.eye.sin);
  const heel: P = {
      x: x - l.fx * 0.022 * h - l.fy * -0.012 * h,
      y: y - l.fy * 0.022 * h + 0.012 * h * Math.abs(l.fx) + 0.004 * h,
      d: 0,
    },
    toe: P = {
      x: x + l.fx * long,
      y: y + l.fy * long + 0.014 * h + front * 0.012 * h,
      d: 0,
    };
  c.beginPath();
  piece(c, heel, 0.024 * h, toe, 0.02 * h);
  c.lineWidth = edge * 2;
  c.strokeStyle = shade(shoe, -0.5);
  c.stroke();
  c.fillStyle = shoe;
  c.fill();
  c.beginPath();
  piece(c, heel, 0.012 * h, toe, 0.01 * h, 0, -0.006 * h);
  c.fillStyle = shade(shoe, 0.22);
  c.fill();
  if (loose) {
    limbOf(
      c,
      l.hip,
      0.052 * h,
      l.knee,
      0.053 * h,
      l.ankle,
      0.034 * h,
      color,
      edge,
    );
    // The cuff of the shalwar.
    const dx = l.ankle.x - l.knee.x,
      dy = l.ankle.y - l.knee.y,
      n = Math.hypot(dx, dy) || 1;
    c.beginPath();
    c.lineWidth = Math.max(1, 0.012 * h);
    c.lineCap = 'round';
    c.strokeStyle = shade(color, -0.24);
    c.moveTo(x - (dy / n) * 0.029 * h, y + (dx / n) * 0.029 * h);
    c.lineTo(x + (dy / n) * 0.029 * h, y - (dx / n) * 0.029 * h);
    c.stroke();
  } else {
    limbOf(
      c,
      l.hip,
      0.051 * h,
      l.knee,
      0.042 * h,
      l.ankle,
      0.033 * h,
      color,
      edge,
    );
    if (look.wear === 'sport') {
      // A stripe down the side.
      c.beginPath();
      c.moveTo(l.hip.x, l.hip.y);
      c.lineTo(l.knee.x, l.knee.y);
      c.lineTo(l.ankle.x, l.ankle.y);
      c.lineWidth = Math.max(1, 0.012 * h);
      c.lineJoin = 'round';
      c.strokeStyle = look.top ?? '#fff';
      c.stroke();
    }
  }
}

function drawArm(
  c: C,
  b: Body,
  l: Side,
  look: Look,
  h: number,
  edge: number,
  hold: ((c: C) => void) | undefined,
) {
  const top = look.top ?? '#1aa6b4',
    skin = look.skin ?? SKIN[1];
  const short = look.wear === 'sport' && !look.woman;
  const wide = look.wear === 'shirt' ? 0.033 : 0.036;
  if (short) {
    limbOf(
      c,
      l.shoulder,
      0.031 * h,
      l.elbow,
      0.026 * h,
      l.hand,
      0.02 * h,
      skin,
      edge,
    );
    const k = 0.72;
    const end: P = {
      x: l.shoulder.x + (l.elbow.x - l.shoulder.x) * k,
      y: l.shoulder.y + (l.elbow.y - l.shoulder.y) * k,
      d: 0,
    };
    limbOf(c, l.shoulder, 0.038 * h, end, 0.037 * h, end, 0.036 * h, top, edge);
  } else
    limbOf(
      c,
      l.shoulder,
      (wide + 0.002) * h,
      l.elbow,
      (wide - 0.004) * h,
      l.hand,
      (wide - 0.01) * h,
      top,
      edge,
    );
  const dx = l.hand.x - l.elbow.x,
    dy = l.hand.y - l.elbow.y,
    n = Math.hypot(dx, dy) || 1,
    ux = dx / n,
    uy = dy / n;
  const hx = l.hand.x + ux * 0.018 * h,
    hy = l.hand.y + uy * 0.018 * h;
  if (!short) {
    c.beginPath();
    c.lineWidth = Math.max(1, 0.012 * h);
    c.lineCap = 'round';
    c.strokeStyle = shade(top, -0.3);
    c.moveTo(l.hand.x - uy * 0.021 * h, l.hand.y + ux * 0.021 * h);
    c.lineTo(l.hand.x + uy * 0.021 * h, l.hand.y - ux * 0.021 * h);
    c.stroke();
  }
  const inHand = () => {
    if (!hold) return;
    c.save();
    c.translate(hx, hy);
    c.rotate(Math.atan2(uy, ux));
    hold(c);
    c.restore();
  };
  inHand();
  // Palm and thumb.
  const turn = Math.atan2(uy, ux),
    up = b.eye.cos < 0 ? 1 : -1;
  c.beginPath();
  c.ellipse(hx, hy, 0.03 * h, 0.0225 * h, turn, 0, Math.PI * 2);
  const tx = hx + (ux * 0.006 - uy * up * 0.018) * h,
    ty = hy + (uy * 0.006 + ux * up * 0.018) * h;
  c.moveTo(tx, ty);
  c.ellipse(tx, ty, 0.018 * h, 0.009 * h, turn + up * 0.5, 0, Math.PI * 2);
  c.lineWidth = edge * 2;
  c.strokeStyle = shade(skin, -DARK);
  c.stroke();
  c.fillStyle = skin;
  c.fill();
  oval(
    c,
    hx - 0.005 * h,
    hy - 0.007 * h,
    0.017 * h,
    0.009 * h,
    shade(skin, 0.18),
    undefined,
    1,
    (turn * 180) / Math.PI,
  );
}

function drawTrunk(
  c: C,
  b: Body,
  look: Look,
  pose: Pose,
  h: number,
  edge: number,
) {
  const { eye, hip, chest } = b,
    [R, L] = b.sides;
  const wear = look.woman ? 'kameez' : (look.wear ?? 'kameez');
  const top = look.top ?? '#1aa6b4';
  let ux = chest.x - hip.x,
    uy = chest.y - hip.y;
  const long = Math.hypot(ux, uy) || 1;
  ux /= long;
  uy /= long;
  // Across the body, from left to right on the picture.
  const px = -uy,
    py = ux;
  const across = Math.abs(
    (R.shoulder.x - L.shoulder.x) * px + (R.shoulder.y - L.shoulder.y) * py,
  );
  const depth = Math.abs(Math.cos(Math.atan2(eye.sin, eye.cos))) * 0.064 * h;
  const ws = Math.hypot(across / 2, depth) + 0.018 * h,
    ww = Math.hypot(0.094 * h * eye.sin, 0.064 * h * eye.cos) + 0.004 * h;
  const spot = (along: number, side: number): Point => [
    hip.x + ux * along * long + px * side,
    hip.y + uy * along * long + py * side,
  ];
  // How far the cloth hangs over the legs.
  const skirt = wear === 'kameez' ? (look.woman ? 0.29 : 0.235) : 0.045;
  const onLeg = (l: Side): P => {
    const a = Math.min(1, (skirt * h) / (THIGH * h)),
      rest = Math.max(0, skirt - THIGH) / SHIN;
    return {
      x: l.hip.x + (l.knee.x - l.hip.x) * a + (l.ankle.x - l.knee.x) * rest,
      y: l.hip.y + (l.knee.y - l.hip.y) * a + (l.ankle.y - l.knee.y) * rest,
      d: 0,
    };
  };
  const r = onLeg(R),
    q = onLeg(L);
  let dx = (r.x + q.x) / 2 - hip.x,
    dy = (r.y + q.y) / 2 - hip.y;
  let hang = Math.hypot(dx, dy);
  if (hang < skirt * h * 0.45) {
    // Knees towards us: it falls straight down.
    dx = 0;
    dy = hang = skirt * h * 0.55;
  }
  dx /= hang;
  dy /= hang;
  const sx = -dy * -1,
    sy = -dx;
  // Farthest leg on each side of the skirt.
  const one = (r.x - hip.x) * sx + (r.y - hip.y) * sy,
    two = (q.x - hip.x) * sx + (q.y - hip.y) * sy;
  const room = (wear === 'kameez' ? 0.068 : 0.056) * h;
  const right = Math.max(one, two, ww * 0.8 - room) + room,
    left = Math.min(one, two, -ww * 0.8 + room) - room;
  const hem = (side: number): Point => [
    hip.x + dx * hang + sx * side,
    hip.y + dy * hang + sy * side,
  ];
  const a = spot(0.04, -ww),
    e = spot(0.04, ww),
    a2 = spot(0.42, -ww * 0.97),
    e2 = spot(0.42, ww * 0.97),
    sL = spot(0.9, -ws),
    sR = spot(0.9, ws),
    nL = spot(1.05, -0.034 * h),
    nR = spot(1.05, 0.034 * h),
    hL = hem(left),
    hR = hem(right),
    hM: Point = [
      (hL[0] + hR[0]) / 2 + dx * 0.02 * h,
      (hL[1] + hR[1]) / 2 + dy * 0.02 * h,
    ];
  const bent = ux * dx + uy * dy > -0.86;
  const outline = () => {
    c.beginPath();
    c.moveTo(nL[0], nL[1]);
    c.quadraticCurveTo(...spot(1.0, -ws * 0.96), sL[0], sL[1]);
    c.bezierCurveTo(...spot(0.66, -ws * 0.98), a2[0], a2[1], a[0], a[1]);
    c.quadraticCurveTo(
      (a[0] + hL[0]) / 2 - sx * 0.008 * h,
      (a[1] + hL[1]) / 2,
      hL[0],
      hL[1],
    );
    c.quadraticCurveTo(hM[0], hM[1], hR[0], hR[1]);
    c.quadraticCurveTo(
      (e[0] + hR[0]) / 2 + sx * 0.008 * h,
      (e[1] + hR[1]) / 2,
      e[0],
      e[1],
    );
    c.bezierCurveTo(e2[0], e2[1], ...spot(0.66, ws * 0.98), sR[0], sR[1]);
    c.quadraticCurveTo(...spot(1.0, ws * 0.96), nR[0], nR[1]);
    c.closePath();
  };
  c.lineJoin = 'round';
  c.lineWidth = edge * 2;
  c.strokeStyle = shade(top, -DARK);
  // Bent far: the seat stays covered, by a round of its own under the cloth.
  if (bent) {
    c.beginPath();
    c.arc(hip.x, hip.y, ww, 0, Math.PI * 2);
    c.stroke();
  }
  outline();
  c.stroke();
  const g = c.createLinearGradient(...spot(0.5, -ws), ...spot(0.5, ws));
  g.addColorStop(0, shade(top, 0.12));
  g.addColorStop(0.45, top);
  g.addColorStop(1, shade(top, -0.22));
  c.fillStyle = g;
  c.fill();
  if (bent) {
    c.beginPath();
    c.arc(hip.x, hip.y, ww, 0, Math.PI * 2);
    c.fill();
  }
  // Which way the chest looks: -1 left .. 1 right on the picture.
  const face = eye.cos * Math.cos(pose.twist * RAD),
    front = eye.sin + 0.35;
  const mid = (along: number) => spot(along, face * ws * 0.72);
  c.lineCap = 'round';
  if (wear === 'kameez') {
    // Folds and the slit at the side.
    c.strokeStyle = shade(top, -0.24);
    c.lineWidth = Math.max(0.8, 0.007 * h);
    c.beginPath();
    for (const k of [0.3, 0.72]) {
      const f = hem(left + (right - left) * k);
      const s = spot(-0.02, ww * (k * 1.4 - 0.7));
      c.moveTo(s[0] + (f[0] - s[0]) * 0.35, s[1] + (f[1] - s[1]) * 0.35);
      c.lineTo(s[0] + (f[0] - s[0]) * 0.9, s[1] + (f[1] - s[1]) * 0.9);
    }
    c.stroke();
    // An edge along the hem.
    c.beginPath();
    c.strokeStyle = look.woman ? shade(top, 0.42) : shade(top, -0.14);
    c.lineWidth = Math.max(1, (look.woman ? 0.014 : 0.009) * h);
    const up = 0.018 * h;
    c.moveTo(hL[0] - dx * up + sx * up * 0.5, hL[1] - dy * up);
    c.quadraticCurveTo(
      hM[0] - dx * up,
      hM[1] - dy * up,
      hR[0] - dx * up - sx * up * 0.5,
      hR[1] - dy * up,
    );
    c.stroke();
  }
  if (look.vest && !look.woman) {
    // A waistcoat: open in front.
    c.save();
    outline();
    c.clip();
    c.fillStyle = look.vest;
    c.beginPath();
    const w = ws + 4;
    c.moveTo(...spot(1.1, -w));
    c.lineTo(...spot(1.1, w));
    c.lineTo(...spot(-0.08, w));
    c.lineTo(...spot(-0.08, -w));
    c.closePath();
    c.fill();
    c.fillStyle = shade(look.vest, -0.22);
    c.beginPath();
    c.moveTo(...spot(1.1, w));
    c.lineTo(...spot(1.1, ws * 0.35));
    c.lineTo(...spot(-0.08, ww * 0.45));
    c.lineTo(...spot(-0.08, w));
    c.fill();
    if (front > 0.3) {
      const open = 0.034 * h * Math.min(1, front);
      c.fillStyle = top;
      c.beginPath();
      const f = face * ws * 0.62;
      c.moveTo(...spot(1.12, f - open * 1.5));
      c.lineTo(...spot(1.12, f + open * 1.5));
      c.lineTo(...spot(0.5, f + open * 0.35));
      c.lineTo(...spot(-0.1, f + open * 0.7));
      c.lineTo(...spot(-0.1, f - open * 0.7));
      c.lineTo(...spot(0.5, f - open * 0.35));
      c.fill();
    }
    c.restore();
  } else if (front > 0.3 && !look.woman) {
    // Buttons down the front.
    c.strokeStyle = shade(top, -0.26);
    c.lineWidth = Math.max(0.8, 0.007 * h);
    c.beginPath();
    c.moveTo(...mid(0.98));
    c.lineTo(...mid(wear === 'shirt' ? 0 : 0.5));
    if (wear !== 'sport') c.stroke();
  }
  if (wear === 'shirt' && !look.woman) {
    c.strokeStyle = shade(look.bottom ?? '#333', -0.4);
    c.lineWidth = 0.02 * h;
    c.beginPath();
    c.moveTo(...spot(-0.03, -ww * 0.98));
    c.lineTo(...spot(-0.03, ww * 0.98));
    c.stroke();
  }
  if (wear === 'sport' || (look.woman && look.number)) {
    // Light shoulders and a number.
    if (look.number && Math.abs(eye.sin) > 0.35) {
      const n = spot(0.6, face * ws * 0.3);
      c.save();
      c.translate(n[0], n[1]);
      c.rotate(Math.atan2(ux, -uy));
      c.scale(0.35 + 0.65 * Math.abs(eye.sin), 1);
      text(c, look.number, 0, 0, { size: 0.12 * h, color: '#fffaf0' });
      c.restore();
    }
  }
}

function drawBag(c: C, b: Body, color: string, h: number, edge: number) {
  const { eye, hip, chest } = b;
  const m: P = eye.see(
    {
      x: hip.x + (chest.x - hip.x) * 0.62,
      y: hip.y + (chest.y - hip.y) * 0.62,
      d: 0,
    },
    -0.1 * h,
    0,
    0,
  );
  const w = (0.07 + 0.045 * Math.abs(eye.sin)) * h,
    a = Math.atan2(chest.x - hip.x, hip.y - chest.y);
  c.save();
  c.translate(m.x, m.y);
  c.rotate(a);
  c.beginPath();
  c.roundRect(-w, -0.125 * h, w * 2, 0.25 * h, 0.05 * h);
  c.lineWidth = edge * 2;
  c.strokeStyle = shade(color, -DARK);
  c.stroke();
  c.fillStyle = color;
  c.fill();
  c.beginPath();
  c.roundRect(-w * 0.72, 0.01 * h, w * 1.44, 0.09 * h, 0.025 * h);
  c.fillStyle = shade(color, 0.16);
  c.fill();
  c.restore();
}

function drawHead(
  c: C,
  b: Body,
  look: Look,
  p: Person,
  pose: Pose,
  turn: number,
  h: number,
  edge: number,
) {
  const skin = look.skin ?? SKIN[1],
    hair = look.hair ?? '#2a211f';
  const r = HEAD * h;
  // Neck, down into the collar.
  if (!look.woman) {
    c.beginPath();
    piece(c, b.chest, 0.034 * h, b.head, 0.034 * h);
    c.lineWidth = edge * 2;
    c.strokeStyle = shade(skin, -DARK);
    c.stroke();
    c.fillStyle = shade(skin, -0.16);
    c.fill();
    // Collar.
    c.beginPath();
    c.lineCap = 'round';
    c.lineWidth = 0.022 * h;
    c.strokeStyle = shade(look.top ?? '#1aa6b4', 0.18);
    const ux = b.neck.x - b.chest.x,
      uy = b.neck.y - b.chest.y,
      n = Math.hypot(ux, uy) || 1;
    const cx = b.chest.x + (ux / n) * 0.016 * h,
      cy = b.chest.y + (uy / n) * 0.016 * h;
    c.moveTo(cx + (uy / n) * 0.036 * h, cy - (ux / n) * 0.036 * h);
    c.lineTo(cx - (uy / n) * 0.036 * h, cy + (ux / n) * 0.036 * h);
    c.stroke();
  } else {
    // The scarf lies round neck and shoulders.
    const color = look.scarf ?? '#e8dccb';
    const [R, L] = b.sides;
    const x0 = Math.min(R.shoulder.x, L.shoulder.x, b.chest.x - 0.07 * h),
      x1 = Math.max(R.shoulder.x, L.shoulder.x, b.chest.x + 0.07 * h),
      y0 = b.chest.y;
    c.beginPath();
    c.moveTo(b.head.x - r * 0.95, b.head.y);
    c.quadraticCurveTo(
      b.head.x - r * 1.0,
      y0 - 0.02 * h,
      x0 - 0.006 * h,
      y0 + 0.035 * h,
    );
    c.quadraticCurveTo(
      b.chest.x + b.eye.cos * 0.05 * h,
      y0 + 0.15 * h,
      x1 + 0.006 * h,
      y0 + 0.035 * h,
    );
    c.quadraticCurveTo(
      b.head.x + r * 1.0,
      y0 - 0.02 * h,
      b.head.x + r * 0.95,
      b.head.y,
    );
    c.closePath();
    c.lineJoin = 'round';
    c.lineWidth = edge * 2;
    c.strokeStyle = shade(color, -DARK);
    c.stroke();
    c.fillStyle = shade(color, -0.08);
    c.fill();
    // Folds.
    c.beginPath();
    c.lineWidth = Math.max(0.8, 0.007 * h);
    c.strokeStyle = shade(color, -0.26);
    c.moveTo(b.head.x - r * 0.75, y0 + 0.0 * h);
    c.quadraticCurveTo(
      b.chest.x,
      y0 + 0.075 * h,
      b.head.x + r * 0.75,
      y0 + 0.0 * h,
    );
    c.stroke();
  }
  const yaw = turn + pose.look + pose.twist * 0.3,
    fx = Math.cos(yaw * RAD),
    fz = Math.sin(yaw * RAD);
  const nod = (pose.head * 0.55 + pose.lean * 0.45) * RAD;
  c.save();
  c.translate(b.head.x, b.head.y);
  // A body that lies has its head along.
  const roll =
    pose.tilt * (b.eye.cos < -0.05 ? -1 : 1) + nod * (fx / RAD) * 0.8;
  c.rotate(roll * RAD);
  const dip = Math.sin(nod) * Math.max(0, fz) * r * 0.5;
  // Points on the round of the head: `round` from where he looks, `up`.
  const on = (round: number, up: number): P => {
    const q = (yaw + round) * RAD,
      e = up * RAD;
    return {
      x: Math.cos(q) * Math.cos(e) * r,
      y: -Math.sin(e) * r,
      d: Math.sin(q) * Math.cos(e),
    };
  };
  if (look.woman) {
    const back = look.scarf ?? '#e8dccb';
    c.beginPath();
    c.ellipse(-fx * r * 0.05, 0, r * 1.13, r * 1.17, 0, 0, Math.PI * 2);
    c.lineWidth = edge * 2;
    c.strokeStyle = shade(back, -DARK);
    c.stroke();
    c.fillStyle = back;
    c.fill();
    c.beginPath();
    c.ellipse(-r * 0.38, -r * 0.62, r * 0.42, r * 0.24, -0.6, 0, Math.PI * 2);
    c.fillStyle = shade(back, 0.16);
    c.fill();
  } else {
    const ear = (front: boolean) => {
      for (const k of [1, -1]) {
        const q = on(k * 94, -4);
        if (front ? q.d < 0.3 : q.d >= 0.3 || q.d < -0.5) continue;
        oval(
          c,
          q.x * 1.02,
          q.y,
          r * 0.15,
          r * 0.22,
          shade(skin, -0.04),
          shade(skin, -0.36),
          edge * 1.4,
        );
      }
    };
    ear(false);
    c.beginPath();
    c.ellipse(0, 0, r * 0.97, r * 1.02, 0, 0, Math.PI * 2);
    c.lineWidth = edge * 2;
    c.strokeStyle = shade(skin, -DARK);
    c.stroke();
    c.fillStyle = skin;
    c.fill();
    // The side away from the light.
    c.save();
    c.clip();
    c.beginPath();
    c.ellipse(-r * 0.3, -r * 0.16, r * 1.12, r * 1.16, 0, 0, Math.PI * 2);
    c.rect(r * 2, -r * 2, -r * 4, r * 4);
    c.fillStyle = shade(skin, -0.12);
    c.fill('evenodd');
    c.restore();
    if (look.beard) grown(BEARD, 1.0, 1, shade(hair, 0.05));
    grown(HAIR, 1.07, -1, hair);
    // Light on the hair.
    const shine = on(-20, 62);
    oval(
      c,
      shine.x * 0.6 - r * 0.2,
      shine.y * 0.86,
      r * 0.36,
      r * 0.14,
      shade(hair, 0.17),
      undefined,
      1,
      -18,
    );
    ear(true);
  }
  const seen = clamp((fz + 0.62) / 0.5);
  if (seen > 0) face();
  if (look.cap || look.helmet) hat();
  c.restore();

  /**
   * Hair or beard: everything on one side of a line round the head. The part of
   * the line that is seen is closed along the edge of the head.
   */
  function grown(
    edgeLine: readonly (readonly [number, number])[],
    size: number,
    /** -1 above the line, 1 below. */
    side: 1 | -1,
    color: string,
  ) {
    const kept: P[] = [];
    // From left to right on the picture.
    for (let q = 180; q >= 0; q -= 7.5) {
      let round = (((q - yaw) % 360) + 360) % 360;
      if (round > 180) round -= 360;
      const k = Math.abs(round);
      let i = 1;
      while (i < edgeLine.length - 1 && edgeLine[i]![0] < k) i += 1;
      const [k0, u0] = edgeLine[i - 1]!,
        [k1, u1] = edgeLine[i]!;
      if (k > k1) continue;
      kept.push(on(round, u0 + ((u1 - u0) * (k - k0)) / (k1 - k0)));
    }
    const first = kept[0],
      last = kept[kept.length - 1];
    if (!first || !last || kept.length < 2) return;
    const angle = (q: P, end: number) =>
      Math.abs(q.d) < 0.2
        ? Math.atan2(q.y, q.x)
        : // It ends within the head: straight on to the edge.
          Math.atan2(side * r, end * r * 0.1 + q.x * 0.6);
    c.beginPath();
    for (const q of kept) c.lineTo(q.x * size, q.y * size);
    c.ellipse(
      0,
      0,
      r * size * 0.98,
      r * size * 1.02,
      0,
      angle(last, 1),
      angle(first, -1),
      side < 0,
    );
    c.closePath();
    c.lineJoin = 'round';
    c.lineWidth = edge * 1.4;
    c.strokeStyle = shade(color, -0.35);
    c.stroke();
    c.fillStyle = color;
    c.fill();
  }
  function face() {
    const w = (look.woman ? 0.7 : 0.88) * r * (0.35 + 0.65 * seen),
      tall = (look.woman ? 0.82 : 0.94) * r;
    const x = fx * r * (look.woman ? 0.34 : 0.27),
      y = (look.woman ? 0.1 : 0.15) * r + dip;
    if (look.woman) {
      c.beginPath();
      c.ellipse(x, y, w, tall, 0, 0, Math.PI * 2);
      c.lineWidth = edge * 1.6;
      c.strokeStyle = shade(look.scarf ?? '#e8dccb', -0.4);
      c.stroke();
      c.fillStyle = skin;
      c.fill();
      c.save();
      c.clip();
      c.beginPath();
      c.ellipse(x - r * 0.22, y - r * 0.12, w * 1.1, tall * 1.1, 0, 0, 7);
      c.rect(x + r * 2, y - r * 2, -r * 4, r * 4);
      c.fillStyle = shade(skin, -0.11);
      c.fill('evenodd');
      c.restore();
    }
    // Nose.
    const nose = fx * r * (look.woman ? 1.02 : 0.92);
    if (Math.abs(fx) > 0.55) {
      const s = Math.sign(fx);
      const n = nose;
      c.beginPath();
      c.moveTo(n, y - r * 0.2);
      c.quadraticCurveTo(n + s * r * 0.26, y + r * 0.1, n, y + r * 0.17);
      c.closePath();
      c.fillStyle = skin;
      c.fill();
      c.lineWidth = edge;
      c.strokeStyle = shade(skin, -0.34);
      c.beginPath();
      c.moveTo(n, y - r * 0.18);
      c.quadraticCurveTo(n + s * r * 0.26, y + r * 0.1, n, y + r * 0.17);
      c.stroke();
    } else {
      c.beginPath();
      c.lineWidth = Math.max(0.8, r * 0.07);
      c.lineCap = 'round';
      c.strokeStyle = shade(skin, -0.26);
      const n = fx * r * 0.95;
      c.moveTo(n, y - r * 0.02);
      c.quadraticCurveTo(
        n + r * 0.1 * (fx < 0 ? -1 : 1),
        y + r * 0.13,
        n - r * 0.05,
        y + r * 0.15,
      );
      c.stroke();
    }
    // Eyes: on the round of the head, shut now and then.
    const mood = p.mood ?? 'happy';
    const shut = p.t !== undefined && (p.t + h * 0.013) % 3.1 < 0.12 ? 0.12 : 1;
    const dark = mix(hair, '#1b1412', 0.5);
    for (const s of [1, -1]) {
      const a = (yaw + s * 25) * RAD,
        d = Math.sin(a);
      if (d < 0.12) continue;
      const ex = Math.cos(a) * r * 0.84,
        ey = y - r * 0.1,
        n = 0.5 + 0.5 * Math.min(1, d * 1.4);
      oval(c, ex, ey, r * 0.155 * n, r * 0.185 * shut, '#fffdf6');
      oval(
        c,
        ex + fx * r * 0.04,
        ey + r * 0.015 + dip * 0.12,
        r * 0.098 * n,
        r * 0.13 * shut,
        dark,
      );
      if (shut === 1)
        circle(c, ex - r * 0.02, ey - r * 0.045, r * 0.032, '#fff');
      // Brow.
      const up = mood === 'oh' ? -0.12 : mood === 'angry' ? 0.05 : 0,
        // Towards the nose.
        inner = Math.sign(fx * r * 0.9 - ex) || -s;
      const tip =
        mood === 'angry' ? 0.12 : mood === 'sad' || mood === 'oh' ? -0.08 : 0;
      c.beginPath();
      c.lineWidth = Math.max(0.9, r * 0.085);
      c.lineCap = 'round';
      c.strokeStyle = shade(hair, 0.05);
      const by = ey - r * (0.31 - up);
      c.moveTo(ex - inner * r * 0.17 * n, by + r * 0.03);
      c.quadraticCurveTo(
        ex,
        by - r * 0.06,
        ex + inner * r * 0.16 * n,
        by + r * (0.02 + tip),
      );
      c.stroke();
    }
    if (look.glasses && fz > -0.2) {
      c.lineWidth = Math.max(0.9, r * 0.06);
      c.strokeStyle = '#2a2f45';
      c.beginPath();
      for (const s of [1, -1]) {
        const a = (yaw + s * 25) * RAD,
          d = Math.sin(a);
        if (d < 0.12) continue;
        const ex = Math.cos(a) * r * 0.84,
          w2 = r * 0.24 * (0.45 + 0.55 * Math.min(1, d * 1.3));
        c.roundRect(ex - w2, y - r * 0.3, w2 * 2, r * 0.42, r * 0.14);
      }
      c.stroke();
    }
    // Mouth.
    const mx = fx * r * 0.78,
      my = y + r * 0.47,
      mw = r * 0.27 * (0.45 + 0.55 * Math.max(0, fz));
    c.beginPath();
    c.lineCap = 'round';
    c.lineWidth = Math.max(0.9, r * 0.075);
    if (mood === 'oh') {
      c.ellipse(mx, my + r * 0.04, mw * 0.52, r * 0.17, 0, 0, Math.PI * 2);
      c.fillStyle = '#7a2f2a';
      c.fill();
    } else if (mood === 'happy') {
      c.moveTo(mx - mw, my - r * 0.05);
      c.quadraticCurveTo(mx, my + r * 0.27, mx + mw, my - r * 0.05);
      c.closePath();
      c.fillStyle = '#fffaf2';
      c.fill();
      c.strokeStyle = look.beard ? '#e9b8a0' : '#8d3b32';
      c.lineWidth = Math.max(0.8, r * 0.055);
      c.lineJoin = 'round';
      c.stroke();
    } else {
      const bow = mood === 'plain' ? 0.03 : -0.15;
      c.moveTo(mx - mw * 0.8, my);
      c.quadraticCurveTo(mx, my + r * bow, mx + mw * 0.8, my);
      c.strokeStyle = look.beard ? '#e9b8a0' : '#8d3b32';
      c.stroke();
    }
    if (mood === 'happy' && !look.beard) {
      const s = clamp(fz + 0.4);
      c.fillStyle = `rgba(222,96,72,${0.16 * s})`;
      for (const k of [1, -1]) {
        const a = (yaw + k * 40) * RAD;
        if (Math.sin(a) < 0.2) continue;
        c.beginPath();
        c.arc(Math.cos(a) * r * 0.84, y + r * 0.25, r * 0.17, 0, Math.PI * 2);
        c.fill();
      }
    }
  }
  function hat() {
    const color = (look.helmet ?? look.cap)!,
      deep = look.helmet ? 0.2 : -0.16;
    c.beginPath();
    c.ellipse(
      -fx * r * 0.05,
      -r * 0.12,
      r * 1.13,
      r * 1.1,
      0,
      Math.PI - deep,
      Math.PI * 2 + deep,
    );
    c.closePath();
    c.lineJoin = 'round';
    c.lineWidth = edge * 2;
    c.strokeStyle = shade(color, -DARK);
    c.stroke();
    c.fillStyle = color;
    c.fill();
    c.beginPath();
    c.ellipse(-r * 0.36, -r * 0.68, r * 0.38, r * 0.24, -0.6, 0, Math.PI * 2);
    c.fillStyle = shade(color, 0.2);
    c.fill();
    if (fz > -0.75) {
      // The peak.
      const px = fx * r * 1.05,
        w = r * (0.42 + 0.5 * Math.abs(fz)),
        py = -r * (look.helmet ? 0.12 : 0.28) + Math.max(0, fz) * r * 0.06;
      c.beginPath();
      c.ellipse(
        px * 1.05,
        py,
        w,
        r * (0.1 + 0.12 * Math.max(0, fz)),
        fx * 0.1,
        0,
        Math.PI * 2,
      );
      c.strokeStyle = shade(color, -DARK);
      c.stroke();
      c.fillStyle = shade(color, -0.2);
      c.fill();
    }
    if (look.helmet && fz > -0.4) {
      // The grille before the face.
      c.beginPath();
      c.lineWidth = Math.max(0.9, r * 0.06);
      c.strokeStyle = '#4a4f60';
      const px = fx * r * 0.55,
        w = r * (0.55 + 0.3 * Math.max(0, fz));
      for (const y of [0.22, 0.5, 0.78]) {
        c.moveTo(px - w * (fx > 0.4 ? 0.2 : 1), r * y);
        c.lineTo(px + w * (fx < -0.4 ? 0.2 : 1), r * y);
      }
      c.stroke();
    }
  }
}

/**
 * Draws a person and tells where hands, head and feet are.
 * @example person(c, { x: 300, y: 460, h: 200, look: looks.you, pose: walk(k) });
 */
export function person(c: C, p: Person): Joints {
  const { h } = p,
    pose = p.pose ?? stand,
    look: Look = p.look ?? looks.you,
    turn = (((p.turn ?? 0) % 360) + 360) % 360;
  const b = build(p, pose, turn, h);
  const edge = Math.max(0.7, h * 0.0062);
  c.save();
  if (p.alpha !== undefined) c.globalAlpha *= p.alpha;
  if (!p.noShadow && !p.hip) {
    const thin = 1 - clamp(pose.lift * 2.4) * 0.6;
    const flat = Math.abs(Math.sin(pose.tilt * RAD));
    shadow(
      c,
      p.x + (b.hip.x + b.chest.x * flat) * 0.6,
      p.y,
      h * (0.17 + 0.2 * flat) * thin,
      h * 0.036 * thin,
      0.3 * thin,
    );
  }
  c.translate(p.x, p.y);
  const [R, L] = b.sides;
  const far = (l: Side) => (l.knee.d + l.ankle.d) / 2 + l.hip.d;
  const [first, second] = far(R) < far(L) ? [R, L] : [L, R];
  drawLeg(c, first, b, look, h, edge);
  drawLeg(c, second, b, look, h, edge);
  const behind = (l: Side) =>
    l.shoulder.d * 0.6 + (l.elbow.d + l.hand.d) * 0.6 < -0.035 * h;
  const holds = (l: Side) => (l.s > 0 ? p.inRight : p.inLeft);
  const back = b.eye.sin < -0.2;
  for (const l of [R, L])
    if (behind(l)) drawArm(c, b, l, look, h, edge, holds(l));
  if (look.bag && !back) drawBag(c, b, look.bag, h, edge);
  drawTrunk(c, b, look, pose, h, edge);
  if (look.bag && back) drawBag(c, b, look.bag, h, edge);
  // Arms before the chest, the head over the shoulder that is farther away.
  drawHead(c, b, look, p, pose, turn, h, edge);
  const front = [R, L].filter((l) => !behind(l));
  front.sort((m, n) => m.shoulder.d - n.shoulder.d);
  for (const l of front) drawArm(c, b, l, look, h, edge, holds(l));
  c.restore();
  const on = (q: P): Point => [p.x + q.x, p.y + q.y];
  const grip = (l: Side): Point => {
    const dx = l.hand.x - l.elbow.x,
      dy = l.hand.y - l.elbow.y,
      n = Math.hypot(dx, dy) || 1;
    return [
      p.x + l.hand.x + (dx / n) * 0.02 * h,
      p.y + l.hand.y + (dy / n) * 0.02 * h,
    ];
  };
  return {
    right: grip(R),
    left: grip(L),
    head: on(b.head),
    chest: on(b.chest),
    hip: on(b.hip),
    footR: on(R.ankle),
    footL: on(L.ankle),
  };
}

export interface PersonAbove {
  x: number;
  y: number;
  /** Width of the shoulders (px): 40 to 70 on a court, 100 and more close up. */
  size: number;
  look?: Look;
  pose?: Pose;
  /** Where he looks: 0 right, 90 down, 180 left, 270 up. */
  turn?: number;
  inRight?: ((c: C) => void) | undefined;
  inLeft?: ((c: C) => void) | undefined;
  alpha?: number;
}
/** A person from above: for courts, streets and every plan. */
export function personAbove(
  c: C,
  p: PersonAbove,
): { right: Point; left: Point } {
  const pose = p.pose ?? stand,
    look: Look = p.look ?? looks.you;
  const h = p.size / 0.3,
    top = look.top ?? '#1aa6b4',
    skin = look.skin ?? SKIN[1],
    hair = look.hair ?? '#2a211f',
    edge = Math.max(0.8, p.size * 0.026);
  const a = ((p.turn ?? 0) * Math.PI) / 180;
  c.save();
  if (p.alpha !== undefined) c.globalAlpha *= p.alpha;
  c.translate(p.x, p.y);
  c.save();
  c.translate(p.size * 0.1, p.size * 0.14);
  shadow(c, 0, 0, p.size * 0.62, p.size * 0.5, 0.26);
  c.restore();
  c.rotate(a);
  // Now x is ahead and y to his right; heights do not matter from here.
  const lean = pose.lean * RAD,
    ahead = Math.sin(lean) * SPINE * h;
  const tw = pose.twist * RAD;
  const joint = (
    l: Limb,
    s: number,
    one: number,
    two: number,
    from: P,
    size = 1,
  ) => {
    const k = (deg: number, out: number, long: number): [number, number] => [
      Math.sin(deg * RAD) * Math.cos(out * RAD) * long * h * size,
      s * Math.sin(out * RAD) * long * h,
    ];
    const u = k(l[0], l[1], one),
      v = k(l[0] + (one === THIGH ? -l[2] : l[2]), low(l), two);
    const mid: P = { x: from.x + u[0], y: from.y + u[1], d: 0 };
    return [mid, { x: mid.x + v[0], y: mid.y + v[1], d: 0 }] as const;
  };
  const shoe = look.shoes ?? (look.woman ? '#5b4a58' : '#5a3d2c');
  for (const s of [1, -1]) {
    const hip: P = { x: 0, y: s * HIPS * h * 1.25, d: 0 };
    const [knee, ankle] = joint(
      s > 0 ? pose.legR : pose.legL,
      s,
      THIGH,
      SHIN,
      hip,
      // Shorter than they are, or a runner seen from above is all legs.
      0.62,
    );
    const toe: P = { x: ankle.x + 0.1 * h, y: ankle.y, d: 0 };
    c.beginPath();
    piece(c, ankle, 0.03 * h, toe, 0.028 * h);
    c.lineWidth = edge * 2;
    c.strokeStyle = shade(shoe, -0.5);
    c.stroke();
    c.fillStyle = shoe;
    c.fill();
    limbOf(
      c,
      hip,
      0.05 * h,
      knee,
      0.048 * h,
      ankle,
      0.036 * h,
      look.bottom ?? '#f0ebdf',
      edge,
    );
  }
  const hands: Point[] = [];
  const m: P = { x: ahead, y: 0, d: 0 };
  // The cloth below the shoulders.
  if (look.woman || (look.wear ?? 'kameez') === 'kameez')
    oval(
      c,
      ahead * 0.35,
      0,
      0.1 * h,
      0.125 * h,
      shade(top, -0.18),
      shade(top, -DARK),
      edge * 2,
    );
  const arms = () => {
    for (const s of [1, -1]) {
      const from: P = {
        x: ahead + s * Math.sin(tw) * WIDE * h,
        y: s * Math.cos(tw) * WIDE * h,
        d: 0,
      };
      const [elbow, hand] = joint(
        s > 0 ? pose.armR : pose.armL,
        s,
        UPPER,
        FORE,
        from,
      );
      const bare = look.wear === 'sport' && !look.woman;
      limbOf(
        c,
        from,
        0.04 * h,
        elbow,
        0.033 * h,
        hand,
        0.027 * h,
        bare ? skin : top,
        edge,
      );
      const n = Math.atan2(hand.y - elbow.y, hand.x - elbow.x);
      const hold = s > 0 ? p.inRight : p.inLeft;
      if (hold) {
        c.save();
        c.translate(hand.x, hand.y);
        c.rotate(n);
        hold(c);
        c.restore();
      }
      circle(c, hand.x, hand.y, 0.027 * h, skin, shade(skin, -DARK), edge);
      const wx = Math.cos(a),
        wy = Math.sin(a);
      hands.push([
        p.x + hand.x * wx - hand.y * wy,
        p.y + hand.x * wy + hand.y * wx,
      ]);
    }
  };
  arms();
  c.save();
  c.translate(m.x, m.y);
  c.rotate(-tw);
  c.beginPath();
  c.roundRect(-0.062 * h, -0.142 * h, 0.124 * h, 0.284 * h, 0.06 * h);
  c.lineWidth = edge * 2;
  c.strokeStyle = shade(top, -DARK);
  c.stroke();
  c.fillStyle = top;
  c.fill();
  c.beginPath();
  c.roundRect(-0.05 * h, -0.13 * h, 0.04 * h, 0.26 * h, 0.02 * h);
  c.fillStyle = shade(top, 0.16);
  c.fill();
  if (look.vest && !look.woman) {
    c.beginPath();
    c.roundRect(-0.062 * h, -0.092 * h, 0.124 * h, 0.184 * h, 0.04 * h);
    c.fillStyle = look.vest;
    c.fill();
  }
  if (look.bag) {
    c.beginPath();
    c.roundRect(-0.15 * h, -0.08 * h, 0.11 * h, 0.16 * h, 0.04 * h);
    c.lineWidth = edge * 2;
    c.strokeStyle = shade(look.bag, -DARK);
    c.stroke();
    c.fillStyle = look.bag;
    c.fill();
  }
  c.restore();
  // Head: the hair, a little of the forehead and the nose show where he looks.
  const n = (pose.look * Math.PI) / 180,
    r = HEAD * h * 1.02;
  c.translate(ahead + Math.sin(lean) * 0.05 * h + 0.015 * h, 0);
  c.rotate(n);
  const cover = look.woman
    ? (look.scarf ?? '#e8dccb')
    : (look.cap ?? look.helmet ?? hair);
  oval(c, r * 0.98, 0, r * 0.2, r * 0.17, skin, shade(skin, -DARK), edge);
  if (look.cap || look.helmet)
    oval(
      c,
      r * 0.86,
      0,
      r * 0.46,
      r * 0.62,
      shade(cover, -0.2),
      shade(cover, -DARK),
      edge * 2,
    );
  else
    oval(c, r * 0.2, 0, r * 0.86, r * 0.86, skin, shade(skin, -DARK), edge * 2);
  oval(
    c,
    -r * 0.06,
    0,
    r * 0.98,
    r * 1.0,
    cover,
    shade(cover, -DARK),
    edge * 1.6,
  );
  oval(c, -r * 0.3, -r * 0.3, r * 0.42, r * 0.3, shade(cover, 0.18));
  c.restore();
  return { right: hands[0]!, left: hands[1]! };
}

export { SKIN as skins };
