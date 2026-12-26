import * as THREE from 'three';
import { OwnLimbs } from '../hands/limbs';
import type { GripName, Side } from '../hands/limbs';
import { AT, CloseBike, GRIP } from './model';
import type { Thing } from './model';
import { Bike } from './rules';
import type { Part } from './rules';

// What your two hands do to each part, from taking hold to letting go. Every
// job is a small film with a handle: `p` runs from 0 to 1 while the button is
// held, and at each point of it hands and parts stand where they really would.
// What it changes on the bike is decided in rules.ts when p reaches 1.

export type P3 = readonly [number, number, number];
export type View =
  | 'whole'
  | 'dash'
  | 'key'
  | 'tap'
  | 'tank'
  | 'plug'
  | 'filter'
  | 'chain'
  | 'screw'
  | 'kick';

export type Cue =
  | 'grab'
  | 'key'
  | 'tap'
  | 'lid'
  | 'pop'
  | 'snap'
  | 'ratchet'
  | 'scrub'
  | 'knock'
  | 'clip'
  | 'chain'
  | 'horn'
  | 'bonk'
  | 'twist'
  | 'pour'
  | 'lay';

export interface Act {
  view: View;
  /** Seconds of holding. */
  time: number;
  /** Rubbing with the mouse makes it quicker. */
  rub?: boolean;
  /** Let go half way: it stays there (cleaning) or slips back. */
  stays?: boolean;
  /** Everything at `p`; `t` is a clock for small movements. */
  pose(f: Fixer, p: number, t: number): void;
  cues?: readonly (readonly [at: number, cue: Cue, place: P3])[];
  /** This hand does not let go afterwards. */
  keep?: Side;
}

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** 0 before a, 1 after b, smooth between. */
export const ease = (x: number, a = 0, b = 1) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const Z = V(0, 0, 1),
  Y = V(0, 1, 0);
const a = V(),
  b = V(),
  c = V(),
  n = V();
const q = new THREE.Quaternion(),
  q2 = new THREE.Quaternion();
const basis = new THREE.Matrix4(),
  back = new THREE.Matrix4();
/** Turn whose y axis is `y` and whose x axis is near `x`. */
const turned = (x: P3, y: P3) => {
  const up = V(...y).normalize(),
    side = V(...x);
  side.addScaledVector(up, -side.dot(up)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(
    basis.makeBasis(side, up, V().crossVectors(side, up)),
  );
};
const BRUSH = turned([-0.8, -0.34, -0.5], [-0.32, 0.86, -0.4]);

/** The hands at the bike: everything here is in the frame of the bike. */
export class Fixer {
  act: Act | undefined;
  part: Part | undefined;
  p = 0;
  private cue = 0;
  private clock = 0;
  before = new Bike();
  after = new Bike();
  /** Said by a job at a point of its way. */
  onCue: (cue: Cue, at: P3) => void = () => undefined;

  constructor(
    readonly m: CloseBike,
    readonly limbs: OwnLimbs,
    /** What the bike stands in; its matrix must be up to date. */
    private readonly root: THREE.Object3D,
  ) {}

  /** Hand on a thing, given in the frame of the thing (or of the bike). */
  hand(
    side: Side,
    key: string,
    grip: GripName,
    at: P3 | THREE.Vector3,
    fingers: P3,
    palm: P3,
    on?: Thing | THREE.Quaternion,
    long = 0.34,
  ) {
    const goal = this.limbs.hold(side, key, long);
    goal.grip = grip;
    if (at instanceof THREE.Vector3) goal.at.copy(at);
    else goal.at.set(...at);
    goal.fingers.set(...fingers);
    goal.palm.set(...palm);
    if (on instanceof THREE.Quaternion) {
      goal.fingers.applyQuaternion(on);
      goal.palm.applyQuaternion(on);
    } else if (on && on !== 'chain') {
      const o = this.m[on];
      goal.at.applyQuaternion(o.quaternion).add(o.position);
      goal.fingers.applyQuaternion(o.quaternion);
      goal.palm.applyQuaternion(o.quaternion);
    }
    const w = this.root.matrixWorld;
    goal.at.applyMatrix4(w);
    goal.fingers.transformDirection(w);
    goal.palm.transformDirection(w);
    return goal;
  }

  /** From its old place to its new one, over a hill of `via`. */
  carry(
    thing: Exclude<Thing, 'lever' | 'chain'>,
    u: number,
    via: P3 = [0, 0, 0],
  ) {
    const o = this.m[thing];
    this.m.held.add(thing);
    this.m.home(thing, this.before, a, q);
    this.m.home(thing, this.after, b, q2);
    const hill = 4 * u * (1 - u);
    o.position.lerpVectors(a, b, u);
    o.position.x += via[0] * hill;
    o.position.y += via[1] * hill;
    o.position.z += via[2] * hill;
    o.quaternion.slerpQuaternions(q, q2, u);
    return o;
  }

  begin(part: Part, act: Act, bike: Bike) {
    this.stop();
    this.part = part;
    this.act = act;
    this.p = this.cue = 0;
    this.before = Object.assign(new Bike(), bike);
    this.after = Object.assign(new Bike(), bike);
    this.after.use(part);
  }
  /** Lets go of everything; what is not done falls back into its place. */
  stop() {
    const keep = this.act?.keep;
    const done = this.p >= 1;
    this.act = undefined;
    this.part = undefined;
    this.m.held.clear();
    this.m.stream.visible = false;
    this.m.look.unscrew = 0;
    for (const s of ['l', 'r'] as const)
      if (!(done && keep === s)) this.limbs.rest(s);
  }

  /** Tools come with the hand that fetches them. After `limbs.update`. */
  bring() {
    const thing =
      this.part === 'plug' || this.part === 'screw'
        ? 'spanner'
        : this.part === 'brush'
          ? 'brush'
          : 'rag';
    if (!thing || !this.m.held.has(thing)) return;
    const o = this.m[thing],
      m = this.root.matrixWorld;
    this.root.getWorldQuaternion(q);
    o.position.applyMatrix4(m);
    o.quaternion.premultiply(q);
    this.limbs.bring('r', o.position, o.quaternion);
    o.position.applyMatrix4(back.copy(m).invert());
    o.quaternion.premultiply(q.invert());
  }

  /** @returns true when the job is done now. */
  work(dt: number, holding: boolean, rub = 0): boolean {
    const { act } = this;
    if (!act) return false;
    this.clock += dt;
    const here =
      (this.limbs.r.free || this.limbs.there('r')) &&
      (this.limbs.l.free || this.limbs.there('l'));
    if (this.p === 0 && !here) {
      act.pose(this, 0, this.clock);
      return false;
    }
    if (holding)
      this.p += (dt / act.time) * (act.rub ? 0.75 + Math.min(1.6, rub) : 1);
    else if (!act.stays) this.p -= dt / act.time / 0.8;
    this.p = clamp(this.p);
    const cues = act.cues ?? [];
    while (this.cue < cues.length && this.p >= cues[this.cue]![0]) {
      const [, cue, at] = cues[this.cue]!;
      this.onCue(cue, at);
      this.cue += 1;
    }
    act.pose(this, this.p, this.clock);
    return this.p >= 1;
  }
}

// ------------------------------------------------------------------ the jobs

const times = (
  n: number,
  from: number,
  to: number,
  cue: Cue,
  at: P3,
): readonly (readonly [number, Cue, P3])[] =>
  Array.from({ length: n }, (_, i) => [from + ((to - from) * i) / n, cue, at]);

const key: Act = {
  view: 'key',
  time: 0.6,
  cues: [
    [0.02, 'grab', AT.key],
    [0.6, 'key', AT.key],
  ],
  pose(f, p) {
    f.carry('key', ease(p, 0.25, 0.8));
    f.hand(
      'r',
      'key',
      'pinch',
      [0, 0.037, 0],
      [0.5, -0.86, 0.12],
      [-0.2, -0.1, -1],
      'key',
    );
  },
};

const tap: Act = {
  view: 'tap',
  time: 0.7,
  cues: [
    [0.02, 'grab', AT.tap],
    [0.3, 'tap', AT.tap],
  ],
  pose(f, p) {
    // It is stiff: first nothing moves, then it gives way.
    const u = ease(p, 0.25, 0.85);
    f.carry('tap', u);
    f.m.tap.rotateZ(0.05 * Math.sin(p * 40) * (p < 0.25 && p > 0 ? 1 : 0));
    n.set(0, -1, 0).applyQuaternion(f.m.tap.quaternion);
    f.hand(
      'r',
      'tap',
      'pinch',
      a
        .set(0, -0.035, -0.004)
        .applyQuaternion(f.m.tap.quaternion)
        .add(f.m.tap.position),
      [0.42, 0.2, 0.88],
      [n.x * 0.8 + 0.3, n.y * 0.8 - 0.2, n.z],
    );
  },
};

const lid: Act = {
  view: 'tank',
  time: 1.1,
  cues: [
    [0.02, 'grab', AT.lid],
    [0.1, 'lid', AT.lid],
    [0.93, 'lay', AT.lid],
  ],
  pose(f, p) {
    const off = f.before.lidOn;
    // Seen backwards it is the same job.
    const u = off ? p : 1 - p;
    const turn = ease(u, 0.05, 0.38);
    const o = f.carry(
      'lid',
      off ? ease(p, 0.42, 1) : ease(p, 0, 0.58),
      [-0.02, 0.11, -0.03],
    );
    // Against the clock it opens.
    q.setFromAxisAngle(Y, 1.15 * turn);
    o.quaternion.copy(q);
    q2.setFromAxisAngle(Y, 1.15 * turn - 0.4);
    f.hand(
      'r',
      'lid',
      'claw',
      a.set(0, 0.012, 0).add(o.position),
      [0, -0.3, 1],
      [0, -1, -0.3],
      q2,
    );
    tankHand(f);
  },
};

/** The left hand holds the tank still. */
function tankHand(f: Fixer) {
  f.hand(
    'l',
    'tank',
    'flat',
    [0.285, 0.852, -0.075],
    [-0.35, 0.3, 0.88],
    [-0.1, -0.88, 0.42],
  );
}

const MOUTH = V(AT.lid[0] - 0.004, 0.945, -0.004);
const TILT = new THREE.Quaternion().setFromUnitVectors(
  Y,
  V(0.74, -0.6, 0.3).normalize(),
);
const bottle: Act = {
  view: 'tank',
  time: 2.6,
  cues: [
    [0.01, 'grab', AT.bottle],
    [0.3, 'pour', AT.lid],
  ],
  pose(f, p) {
    const o = f.m.bottle;
    f.m.held.add('bottle');
    const up = ease(p, 0, 0.22) - ease(p, 0.86, 1);
    const tip = ease(p, 0.16, 0.32) - ease(p, 0.8, 0.92);
    // Comes up from the cloth into the right of the picture, then leans over.
    f.m.home('bottle', f.before, a, q);
    b.set(-0.12, 0.9, -0.24);
    o.quaternion.identity().slerp(TILT, tip);
    c.set(0, 0.213, 0).applyQuaternion(o.quaternion);
    n.copy(MOUTH).sub(c);
    b.lerp(n, ease(tip, 0, 0.9));
    o.position.lerpVectors(a, b, up);
    f.hand(
      'r',
      'bottle',
      'bottle',
      [0, 0.066, 0.004],
      [0.97, 0, 0.24],
      [0.24, 0, -0.97],
      'bottle',
      0.5,
    );
    tankHand(f);
    const runs = tip > 0.93;
    f.m.look.fuel = 1 - 0.86 * ease(p, 0.3, 0.84);
    const { stream } = f.m;
    stream.visible = runs;
    if (runs) {
      stream.position.copy(MOUTH);
      stream.scale.set(
        1 + 0.2 * Math.sin(p * 90),
        0.06,
        1 + 0.2 * Math.cos(p * 71),
      );
    }
  },
};

const cap: Act = {
  view: 'plug',
  time: 0.95,
  cues: [
    [0.02, 'grab', AT.plug],
    [0.5, 'pop', AT.plug],
  ],
  pose(f, p) {
    const pull = f.before.capOn;
    // Pulled: it holds on, stretches, and comes with a jerk.
    const u = pull ? ease(p, 0.5, 1) : ease(p, 0, 0.72);
    const o = f.carry('cap', u, pull ? [0, 0.01, -0.07] : [0.01, 0.02, -0.09]);
    n.set(0, 1, 0).applyQuaternion(o.quaternion);
    if (pull && p < 0.5) {
      o.position.addScaledVector(n, 0.006 * ease(p, 0.1, 0.5));
      o.position.x += 0.0025 * Math.sin(p * 60) * ease(p, 0.1, 0.4);
    }
    if (!pull) o.position.addScaledVector(n, 0.012 * (1 - ease(p, 0.72, 0.95)));
    if (!f.before.plugIn)
      f.carry(
        'plug',
        pull ? ease(p, 0.5, 1) : ease(p, 0.45, 1),
        [0, 0.02, -0.05],
      );
    f.hand(
      'r',
      'cap',
      'pinch',
      a.copy(n).multiplyScalar(0.022).add(o.position),
      [0.5, 0.3, 0.82],
      [0.75, -0.5, -0.3],
    );
    if (!f.before.plugIn && !f.limbs.l.free) plugHand(f);
  },
};
/** The left hand has the plug between thumb and finger. */
export function plugHand(f: Fixer) {
  const o = f.m.plug;
  n.set(0, -0.022, 0).applyQuaternion(o.quaternion).add(o.position);
  // Its palm to you, so that you see what you hold.
  f.hand('l', 'plug', 'pinch', n, [-0.72, 0.5, 0.42], [-0.35, 0.05, -0.93]);
}

const SPAN = new THREE.Quaternion().setFromUnitVectors(Y, V(0, 0, -1));
const plug: Act = {
  view: 'plug',
  time: 2.1,
  keep: 'l',
  cues: times(4, 0.06, 0.62, 'ratchet', AT.plug),
  pose(f, p) {
    const out = f.before.plugIn,
      { plug: o, spanner } = f.m;
    const u = out ? p : 1 - p;
    // 0 … 0.62: four pulls at the spanner; then fingers take it out.
    const turns = clamp(u / 0.62) * 4;
    const inside = u < 0.66;
    const pull = inside ? turns - Math.floor(Math.min(turns, 3.999)) : 1;
    // Down against the thread, back over the ratchet.
    const swing =
      pull < 0.62 ? ease(pull / 0.62) : 1 - ease((pull - 0.62) / 0.38);
    const loose = 0.011 * clamp(turns / 4);
    f.m.held.add('plug');
    const from = out ? f.before : f.after,
      to = out ? f.after : f.before;
    f.m.home('plug', from, a, q);
    f.m.home('plug', to, b, q2);
    const away = ease(u, 0.7, 1);
    a.z -= loose + 0.03 * ease(u, 0.62, 0.78);
    o.position.lerpVectors(a, b, away);
    o.position.z -= 0.05 * 4 * away * (1 - away);
    o.quaternion.slerpQuaternions(q, q2, away);
    if (inside) o.rotateY(-turns * 1.4);

    const busy = u < 0.63;
    f.m.held.add('spanner');
    if (busy) {
      const angle = Math.PI - 0.5 + 0.95 * swing;
      spanner.quaternion.copy(SPAN).multiply(q.setFromAxisAngle(Y, angle));
      spanner.position.copy(o.position);
      spanner.position.z -= 0.004;
      q2.setFromAxisAngle(Z, -(angle - Math.PI));
      a.set(0.12, 0.045, 0)
        .applyQuaternion(spanner.quaternion)
        .add(spanner.position);
      f.hand(
        'r',
        'spanner',
        'handle',
        a,
        [0.12, 0.35, 0.92],
        [0, -1, 0.35],
        q2,
        0.42,
      );
      if (out || u < 0.6) {
        // The other hand keeps the spanner's head on the plug.
        a.set(0, 0.05, 0)
          .applyQuaternion(spanner.quaternion)
          .add(spanner.position);
        f.hand(
          'l',
          'head',
          'pinch',
          a,
          [-0.6, -0.1, 0.78],
          [-0.55, -0.75, -0.3],
        );
      }
    } else {
      f.limbs.rest('r');
      a.set(-0.25, 0.1, -0.6);
      spanner.position.lerp(a, 0.2);
      plugHand(f);
    }
  },
};
/** Backwards: the same pictures, the sounds at their other end. */
const plugIn: Act = {
  ...plug,
  cues: times(4, 0.38, 0.96, 'ratchet', AT.plug),
};
delete plugIn.keep;

const brush: Act = {
  view: 'plug',
  time: 2,
  rub: true,
  stays: true,
  keep: 'l',
  cues: times(9, 0.02, 0.98, 'scrub', AT.eyes),
  pose(f, p, t) {
    const o = f.m.plug;
    f.m.held.add('plug').add('brush');
    f.m.home('plug', f.before, a, q);
    // It is turned, so that the brush gets round it.
    o.position.copy(a);
    o.quaternion.copy(q);
    o.rotateY(p * 4.2);
    plugHand(f);
    const stroke = p > 0 && p < 1 ? Math.sin(t * 17) : 0;
    n.set(0, 0.03, 0).applyQuaternion(o.quaternion).add(o.position);
    f.m.brush.quaternion.copy(BRUSH);
    b.set(
      0.003 + 0.02 * stroke,
      0.0225 + 0.0015 * Math.cos(t * 34),
      0,
    ).applyQuaternion(BRUSH);
    f.m.brush.position.copy(n).add(b);
    f.hand(
      'r',
      'brush',
      'pinch',
      [0.088, 0.002, 0],
      [-1, -0.12, 0.12],
      [0.12, -1, 0.1],
      'brush',
      0.45,
    );
    f.m.look.soot = f.before.soot * (1 - ease(p, 0.05, 0.95));
    f.m.look.wet = (f.before.plugWet ? 1 : 0) * (1 - ease(p, 0.05, 0.7));
  },
};

const panel: Act = {
  view: 'filter',
  time: 1.15,
  cues: [
    [0.02, 'grab', AT.panel],
    [0.24, 'clip', AT.panel],
    [0.4, 'clip', AT.panel],
  ],
  pose(f, p) {
    const off = f.before.panelOn,
      u = off ? p : 1 - p;
    const o = f.carry(
      'panel',
      off ? ease(p, 0.42, 1) : ease(p, 0, 0.55),
      [0, 0.02, -0.16],
    );
    // Clip after clip: first the front comes off, then the back.
    o.position.z -= 0.012 * ease(u, 0.2, 0.42);
    const lean = ease(u, 0.2, 0.3) - ease(u, 0.38, 0.5);
    o.rotateY(0.12 * lean);
    f.hand(
      'r',
      'panel',
      'claw',
      [-0.155, 0.008, 0.012],
      [0.42, 0.42, 0.8],
      [0.86, -0.22, -0.3],
      'panel',
    );
    f.hand(
      'l',
      'panel',
      'claw',
      [0.15, -0.012, 0.012],
      [-0.42, 0.42, 0.8],
      [-0.86, -0.22, -0.3],
      'panel',
    );
  },
};
const panelOn: Act = {
  ...panel,
  cues: [
    [0.02, 'grab', AT.panel],
    [0.6, 'clip', AT.panel],
    [0.78, 'clip', AT.panel],
  ],
};

const PALM = V(-0.14, 0.6, -0.42);
const filter: Act = {
  view: 'filter',
  time: 2.5,
  stays: true,
  cues: [
    [0.02, 'grab', AT.filter],
    ...times(5, 0.27, 0.8, 'knock', [PALM.x, PALM.y, PALM.z]),
    [0.96, 'clip', AT.filter],
  ],
  pose(f, p) {
    const o = f.m.filter;
    f.m.held.add('filter');
    const away = ease(p, 0.05, 0.22) - ease(p, 0.82, 0.97);
    f.m.home('filter', f.before, a, q);
    // Five knocks on the other palm.
    const beat = p > 0.24 && p < 0.8 ? ((p - 0.27) / 0.53) * 5 : 0;
    const lift = beat ? Math.abs(Math.sin(Math.PI * beat)) : 0.8;
    b.copy(PALM);
    b.y += 0.022 + 0.075 * lift;
    o.position.lerpVectors(a, b, away);
    o.quaternion.setFromAxisAngle(a.set(1, 0, 0), -1.35 * away);
    f.hand(
      'r',
      'filter',
      'claw',
      [0, 0, -0.006],
      [0.45, 0.88, 0.1],
      [0.05, 0, 1],
      'filter',
    );
    f.hand('l', 'under', 'flat', PALM, [-0.75, 0.1, 0.6], [0.05, 1, -0.12]);
    if (f.before.dust > 0.5) f.m.look.dust = 1 - ease(p, 0.26, 0.8);
  },
};

const chain: Act = {
  view: 'chain',
  time: 2.9,
  stays: true,
  cues: times(6, 0.05, 0.98, 'chain', AT.chain),
  pose(f, p, t) {
    f.m.held.add('chain');
    f.m.look.chain = p;
    // The right hand turns the wheel in three pulls, the left feeds the links.
    const turns = p * 3,
      pull = turns - Math.floor(Math.min(turns, 2.999));
    const hold = pull < 0.7 ? ease(pull / 0.7) : 1 - ease((pull - 0.7) / 0.3);
    if (pull < 0.7) f.m.spin((p - (f.m.rear.userData.p ?? 0)) * 4.2);
    f.m.rear.userData.p = p;
    const w = 3.15 - 0.8 * hold,
      away = pull < 0.7 ? 0 : 0.045 * Math.sin((Math.PI * (pull - 0.7)) / 0.3);
    a.set(
      -0.6 + (0.292 + away) * Math.cos(w),
      0.285 + (0.292 + away) * Math.sin(w),
      -0.012,
    );
    f.hand(
      'r',
      'tyre',
      'bottle',
      a,
      [0.35, 0.12, 0.92],
      [-Math.cos(w), -Math.sin(w), 0.05],
    );
    const s = ease(p);
    a.set(-0.5 - 0.075 * s, 0.09 + 0.125 * s + 0.006 * Math.sin(t * 9), -0.086);
    f.hand('l', 'links', 'pinch', a, [-0.6, 0.25, 0.75], [-0.3, 0.5, -0.8]);
  },
};

const throttle: Act = {
  view: 'dash',
  time: 0.35,
  keep: 'r',
  cues: [
    [0.02, 'grab', AT.throttle],
    [0.3, 'twist', AT.throttle],
  ],
  pose(f, p) {
    f.carry('grip', ease(p));
    gripHand(f);
  },
};
/** Right hand round the handle; it turns with it. */
export function gripHand(f: Fixer) {
  const { grip } = f.m;
  q.copy(grip.quaternion).multiply(q2.copy(GRIP).invert());
  f.hand(
    'r',
    'grip',
    'bar',
    grip.position,
    [0.86, -0.42, 0.3],
    [-0.4, -0.9, -0.05],
    q,
  );
}
/** Left hand on the other handle, while kicking and riding. */
export function otherGrip(f: Fixer) {
  f.hand(
    'l',
    'left',
    'bar',
    [0.214, 1.006, -0.33],
    [0.82, -0.5, -0.24],
    [-0.45, -0.88, -0.1],
  );
}

const horn: Act = {
  view: 'dash',
  time: 0.3,
  cues: [
    [0.01, 'grab', AT.horn],
    [0.5, 'horn', AT.horned],
  ],
  pose(f, p) {
    a.set(
      AT.horn[0] - 0.004,
      AT.horn[1] + 0.012 - 0.008 * ease(p, 0.2, 0.7),
      AT.horn[2],
    );
    f.hand('l', 'horn', 'point', a, [0.5, -0.8, 0.25], [-0.75, -0.45, 0.35]);
  },
};
const unhorn: Act = {
  view: 'dash',
  time: 0.35,
  cues: [[0.72, 'bonk', AT.horned]],
  pose(f, p) {
    // Up, and down with the flat hand on the lamp.
    const up = ease(p, 0, 0.45) - ease(p, 0.5, 0.75);
    a.set(0.385, 0.972 + 0.13 * up, -0.03);
    f.hand(
      'l',
      'slap',
      'flat',
      a,
      [0.88, -0.3 + 0.35 * up, 0.35],
      [0.2, -1, 0.05],
      undefined,
      0.22,
    );
  },
};

const screw: Act = {
  view: 'screw',
  time: 1.1,
  cues: [
    [0.02, 'grab', AT.screw],
    [0.25, 'twist', AT.screw],
    [0.6, 'twist', AT.screw],
  ],
  pose(f, p) {
    const turn = 0.9 * Math.sin(Math.min(1, p) * Math.PI * 1.5);
    q.setFromAxisAngle(Z, -turn);
    f.hand(
      'r',
      'screw',
      'pinch',
      [AT.screw[0], AT.screw[1], AT.screw[2] - 0.004],
      [0.3, 0.15, 0.95],
      [0.85, -0.5, -0.1],
      q,
    );
  },
};

export function actOf(part: Part, bike: Bike): Act | undefined {
  switch (part) {
    case 'key':
      return key;
    case 'tap':
      return tap;
    case 'lid':
      return lid;
    case 'bottle':
      return bottle;
    case 'cap':
      return bike.capOn
        ? cap
        : {
            ...cap,
            cues: [
              [0.02, 'grab', AT.plug],
              [0.86, 'snap', AT.plug],
            ],
          };
    case 'plug':
      return bike.plugIn ? plug : plugIn;
    case 'brush':
      return brush;
    case 'panel':
      return bike.panelOn ? panel : panelOn;
    case 'filter':
      return filter;
    case 'chain':
      return chain;
    case 'throttle':
      return throttle;
    case 'horn':
      return bike.honks ? unhorn : horn;
    case 'screw':
      return screw;
    default:
      return undefined;
  }
}

/** Views in the frame of the bike: x forward, z to its right; one kneels at its left. */
export const VIEWS: Record<
  View,
  { at: P3; look: P3; fov: number; wide: number }
> = {
  whole: { at: [0.02, 1.22, -2.35], look: [-0.06, 0.7, 0], fov: 44, wide: 0.6 },
  dash: {
    at: [-0.28, 1.42, -0.1],
    look: [0.33, 0.95, 0.0],
    fov: 48,
    wide: 0.52,
  },
  key: {
    at: [-0.06, 1.27, -0.02],
    look: [0.345, 0.965, 0.045],
    fov: 38,
    wide: 0.4,
  },
  tap: {
    at: [0.03, 0.83, -0.6],
    look: [0.075, 0.665, -0.05],
    fov: 38,
    wide: 0.42,
  },
  tank: {
    at: [0.08, 1.33, -0.66],
    look: [0.1, 0.87, -0.02],
    fov: 42,
    wide: 0.48,
  },
  plug: {
    at: [0.27, 0.74, -0.76],
    look: [0.245, 0.53, -0.16],
    fov: 36,
    wide: 0.42,
  },
  filter: {
    at: [-0.2, 0.9, -0.86],
    look: [-0.17, 0.57, -0.14],
    fov: 42,
    wide: 0.46,
  },
  chain: {
    at: [-0.48, 0.66, -0.8],
    look: [-0.5, 0.27, -0.08],
    fov: 48,
    wide: 0.52,
  },
  screw: {
    at: [0.12, 0.52, -0.62],
    look: [0.1, 0.27, -0.1],
    fov: 38,
    wide: 0.42,
  },
  kick: { at: [-0.44, 1.5, 0.05], look: [0.2, 0.69, 0.14], fov: 66, wide: 0.7 },
};
