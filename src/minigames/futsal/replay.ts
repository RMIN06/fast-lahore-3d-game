import type { Bone, Object3D } from 'three';
import type { Athlete } from '../sports/athlete';

// The last seconds of the match, kept in one ring of numbers and shown again
// after a goal: every joint of every player, and the ball. No memory is taken
// while it records.

/** Pictures a second, and how many are kept. */
const RATE = 45;
const FRAMES = 135;
/** Ball: place and turning. Player: place, height, yaw and the pelvis. */
const BALL = 7,
  BODY = 7;
const FINGER = /index|middle|ring|pinky|thumb/;

interface Seat {
  who: Athlete;
  /** The skin it was made for: people arrive after the match has begun. */
  solver: unknown;
  bones: Bone[];
  from: number;
}

export class Replay {
  private seats: Seat[] = [];
  private data = new Float32Array(0);
  private size = 0;
  /** Pictures taken so far, and the clock between two of them. */
  private n = 0;
  private due = 0;

  constructor(private readonly people: () => readonly Athlete[]) {}

  private fits(all: readonly Athlete[]) {
    return (
      this.seats.length === all.length &&
      this.seats.every((s, i) => s.who === all[i] && s.solver === all[i].solver)
    );
  }
  private seat(all: readonly Athlete[]) {
    let from = BALL;
    this.seats = all.map((who) => {
      const bones = [...who.solver.joints.entries()]
        .filter(([name]) => !FINGER.test(name))
        .map(([, j]) => j.bone);
      const s = { who, solver: who.solver, bones, from };
      from += BODY + bones.length * 4;
      return s;
    });
    this.size = from;
    this.data = new Float32Array(from * FRAMES);
    this.n = 0;
  }

  /** Forget everything: a new kick-off. */
  clear() {
    this.n = 0;
    this.due = 0;
  }
  /** Seconds that can be shown. */
  get seconds() {
    return Math.max(0, Math.min(this.n, FRAMES) - 1) / RATE;
  }

  /** After the bodies have been posed. */
  record(dt: number, shown: Object3D) {
    this.due -= dt;
    if (this.due > 0) return;
    this.due = Math.max(0, this.due + 1 / RATE);
    const all = this.people();
    if (!this.fits(all)) this.seat(all);
    const { data } = this;
    let i = (this.n % FRAMES) * this.size;
    this.n += 1;
    data[i++] = shown.position.x;
    data[i++] = shown.position.y;
    data[i++] = shown.position.z;
    shown.quaternion.toArray(data, i);
    for (const { who, bones } of this.seats) {
      i = ((this.n - 1) % FRAMES) * this.size + this.seatAt(who);
      const { position, rotation } = who.root;
      data[i++] = position.x;
      data[i++] = position.y;
      data[i++] = position.z;
      data[i++] = rotation.y;
      const hips = who.solver.joints.get('pelvis')?.bone;
      hips?.position.toArray(data, i);
      i += 3;
      for (const b of bones) {
        b.quaternion.toArray(data, i);
        i += 4;
      }
    }
  }
  private seatAt(who: Athlete) {
    for (const s of this.seats) if (s.who === who) return s.from;
    return 0;
  }

  /** Puts everybody where they were `ago` seconds before the last picture. */
  show(ago: number, ball: Object3D) {
    const kept = Math.min(this.n, FRAMES);
    if (kept < 2) return;
    const at = Math.max(0, kept - 1 - ago * RATE);
    const one = Math.min(kept - 1, Math.floor(at)),
      two = Math.min(kept - 1, one + 1),
      k = at - one;
    const first = this.n - kept;
    const a = ((first + one) % FRAMES) * this.size,
      b = ((first + two) % FRAMES) * this.size;
    const { data } = this;
    const mix = (i: number) => data[a + i]! + (data[b + i]! - data[a + i]!) * k;
    ball.position.set(mix(0), mix(1), mix(2));
    ball.quaternion.fromArray(data, (k < 0.5 ? a : b) + 3);
    for (const { who, bones, from } of this.seats) {
      who.root.position.set(mix(from), mix(from + 1), mix(from + 2));
      const y0 = data[a + from + 3]!;
      let turn = (data[b + from + 3]! - y0) % (Math.PI * 2);
      if (turn > Math.PI) turn -= Math.PI * 2;
      if (turn < -Math.PI) turn += Math.PI * 2;
      who.root.rotation.y = y0 + turn * k;
      who.solver.joints
        .get('pelvis')
        ?.bone.position.set(mix(from + 4), mix(from + 5), mix(from + 6));
      let i = from + BODY;
      for (const bone of bones) {
        const q = bone.quaternion;
        // The same turning has two signs: take the near one.
        const dot =
          data[a + i]! * data[b + i]! +
          data[a + i + 1]! * data[b + i + 1]! +
          data[a + i + 2]! * data[b + i + 2]! +
          data[a + i + 3]! * data[b + i + 3]!;
        const w = dot < 0 ? -k : k;
        q.set(
          data[a + i]! * (1 - k) + data[b + i]! * w,
          data[a + i + 1]! * (1 - k) + data[b + i + 1]! * w,
          data[a + i + 2]! * (1 - k) + data[b + i + 2]! * w,
          data[a + i + 3]! * (1 - k) + data[b + i + 3]! * w,
        ).normalize();
        i += 4;
      }
    }
  }
}
