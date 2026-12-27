// How two bodies at the table look while they wrestle. Pure numbers: from what
// happens in the round to what back, hips, hands and face of one of them do.
// Nothing here changes the rules. Everything is said from this person's own
// side, so both are moved by the same code. Angles in rad, metres for a person
// of 1.75 m; the arm itself is solved afterwards (wrestlers.ts).

/** What the body is busy with. */
export const ACTS = ['rest', 'grip', 'cheer', 'rub', 'shake'] as const;
export type Act = (typeof ACTS)[number];

/** What happens now, for one of the two. */
export interface Situation {
  act: Act;
  /** −1 my hand is on the table … 1 the other one is. */
  lean: number;
  /** 0..1: I push now. */
  push: number;
  /** 0..1: I hold against a push. */
  guard: number;
  /** 0..1: how much strength is gone. */
  tired: number;
  /** The fingers may close. */
  close: boolean;
}

/** How the body is held. Lean forward, turn to the left, bend to the left. */
export interface Strain {
  spine: [number, number, number];
  hip: [number, number, number];
  head: [number, number, number];
  /** 0..1 each, together 1: which act the arms belong to. */
  part: Record<Act, number>;
  /** Index, middle, ring, little finger, thumb: 0 open … 1 locked. */
  fingers: [number, number, number, number, number];
  /** The free hand: 0 lies on the table … 1 pulls at its edge. */
  edge: number;
  /** Heels off the ground (rad). */
  heels: number;
  /** Eyes pressed shut, teeth shown, blood in the face: 0..1. */
  squint: number;
  jaw: number;
  flush: number;
  /** Where the breath is, −1..1, already with its size. */
  breath: number;
  /** Seconds of the present act, and of everything: that one never jumps. */
  time: number;
  clock: number;
}

export const newStrain = (): Strain => ({
  spine: [0, 0, 0],
  hip: [0, 0, 0],
  head: [0, 0, 0],
  part: { rest: 1, grip: 0, cheer: 0, rub: 0, shake: 0 },
  fingers: [0, 0, 0, 0, 0],
  edge: 0,
  heels: 0,
  squint: 0,
  jaw: 0,
  flush: 0,
  breath: 0,
  time: 0,
  clock: 0,
});

/** The most a body does (rad, m). */
export const MOST = { turn: 0.244, over: 0.314, lift: 0.03, forward: 0.06 };
/** Seconds from one act to the next. */
const CHANGE = 0.55;
/** The glance into the other one's eyes before a push (s). */
export const GLANCE = 0.4;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const soft = (t: number) => {
  const k = clamp(t);
  return k * k * (3 - 2 * k);
};

/** The eyes go up when a push begins to show: with the ring, never before it. */
export const glances = (kind: string, t: number) =>
  kind !== 'rest' && t < GLANCE;

/** Moves one body from what it did to what it has to do now. */
export class Effort {
  readonly out = newStrain();
  private readonly now = { lean: 0, push: 0, guard: 0, tired: 0 };
  private readonly weight: Record<Act, number> = { ...this.out.part };
  private readonly closed = [0, 0, 0, 0, 0];
  private act: Act = 'rest';
  private wind = 0;
  private clock = 0;

  /** @param first Where the breath begins, so that two do not breathe as one. */
  constructor(first = 0) {
    this.wind = first;
  }

  step(dt: number, s: Situation): Strain {
    const { now, out, weight, closed } = this;
    const near = (from: number, to: number, rate: number) =>
      from + (to - from) * (1 - Math.exp(-rate * dt));
    now.lean = near(now.lean, s.lean, 14);
    now.push = near(now.push, s.push, s.push > now.push ? 13 : 5);
    now.guard = near(now.guard, s.guard, 9);
    now.tired = near(now.tired, s.tired, 3);
    if (s.act !== this.act) {
      this.act = s.act;
      out.time = 0;
    } else out.time += dt;
    this.clock += dt;
    out.clock = this.clock;

    let all = 0;
    for (const a of ACTS) {
      const to = a === s.act ? 1 : 0;
      weight[a] += clamp(to - weight[a], -dt / CHANGE, dt / CHANGE);
      all += out.part[a] = soft(weight[a]);
    }
    for (const a of ACTS) out.part[a] /= all || 1;
    // One finger after the other; they all open at once.
    const lock = (s.act === 'grip' && s.close) || s.act === 'shake';
    for (let i = 0; i < 5; i += 1) {
      const free = i === 0 || closed[i - 1]! > 0.35;
      const by = lock ? (free ? dt / 0.24 : 0) : -dt / 0.18;
      closed[i] = clamp(closed[i]! + by);
      out.fingers[i] = soft(closed[i]!);
    }

    const { grip, cheer, rub, shake, rest } = out.part;
    const { push, guard, tired } = now;
    const ahead = Math.max(0, now.lean) * grip,
      behind = Math.max(0, -now.lean) * grip;
    const p = push * grip,
      g = guard * grip,
      w = Math.max(p, g);
    this.wind += dt * (0.25 + 0.35 * Math.max(tired, 0.6 * w)) * Math.PI * 2;
    out.breath = Math.sin(this.wind) * (0.008 + 0.024 * tired);
    const shiver = w * Math.sin(this.clock * 37) * 0.006;
    const joy = cheer * Math.sin(this.clock * 9) * 0.03;

    out.spine[0] =
      0.4 * grip +
      0.26 * rest +
      0.04 * cheer +
      0.34 * rub +
      0.2 * shake +
      0.12 * p +
      0.06 * g +
      0.05 * ahead +
      0.09 * tired * grip +
      out.breath;
    out.spine[1] =
      0.06 * grip + (MOST.turn - 0.06) * p + 0.08 * ahead - 0.1 * behind;
    out.spine[2] =
      0.12 * ahead * (1 - 0.3 * p) + 0.05 * p - MOST.over * behind + shiver;
    out.hip[0] = 0.02 * behind;
    out.hip[1] = MOST.lift * Math.max(p, 0.6 * g) - 0.012 * tired * grip + joy;
    out.hip[2] =
      -0.06 * grip - MOST.forward * p - 0.03 * shake + 0.02 * g * (1 - p);
    // The head stays up: against the forward lean, a little to the losing side.
    out.head[0] = 0.12 * tired * grip + 0.06 * p + 0.25 * rub - 0.12 * cheer;
    out.head[1] = 0;
    out.head[2] = 0.16 * behind - 0.08 * ahead + shiver * 2 - 0.1 * p;
    out.edge = Math.max(p, g, 0.7 * behind);
    out.heels = 0.35 * p + 0.2 * g;
    out.squint = clamp(0.85 * p + 0.6 * g + 0.35 * behind + 0.3 * rub);
    out.jaw = clamp(0.5 * p + 0.35 * g + 0.6 * tired * grip + 0.7 * cheer);
    out.flush = clamp(0.35 * w + 0.45 * Math.max(ahead, behind) + 0.3 * tired);
    return out;
  }
}

/** When what happens after a round is decided (s, real time). */
export const END = {
  /** The hand meets the table. */
  slam: 0.35,
  /** The picture runs slowly from the slam until here. */
  slow: 0.75,
  /** Winner and loser let go. */
  free: 0.8,
  /** The next round, or hands are shaken. */
  next: 2.2,
  /** Hands have been shaken. */
  shaken: 3.7,
};
/** Speed of the picture `t` seconds after the end; the rules never see this. */
export const pace = (t: number) => (t >= END.slam && t < END.slow ? 0.35 : 1);

/** What somebody does `t` seconds after the round is over. */
export function after(t: number, won: boolean, last: boolean): Act {
  if (t < END.free) return 'grip';
  if (t < END.next) return won ? 'cheer' : 'rub';
  return last && t < END.shaken ? 'shake' : 'rest';
}

/** How far the hand still is from the table: 0 where the round ended … 1 down. */
export const falling = (t: number) => {
  const k = clamp(t / END.slam);
  return k * k;
};
/** The jump of the things on the table after the slam (0..1, twice). */
export function bounce(t: number): number {
  const s = t - END.slam;
  if (s < 0 || s > 0.42) return 0;
  return s < 0.26
    ? Math.sin((s / 0.26) * Math.PI)
    : 0.35 * Math.sin(((s - 0.26) / 0.16) * Math.PI);
}
