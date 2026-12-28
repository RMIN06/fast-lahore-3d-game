import { Quaternion, Vector3 } from 'three';
import type { Bone } from 'three';
import type { Athlete } from '../sports/athlete';
import type { Flight } from '../sports/flight';

// The last seconds, kept as they were drawn, for a slow repeat. A ring of
// pictures in fixed arrays: every bone of the players and the ball.

const RATE = 30,
  SECONDS = 1.5,
  N = RATE * SECONDS;
const BALL = 6;
const v = new Vector3(),
  next = new Quaternion();

interface Track {
  who: Athlete;
  bones: Bone[];
  /** Place and yaw of the player and of his hips, then the bones. */
  data: Float32Array;
  row: number;
}

export class Replay {
  private tracks: Track[] = [];
  private you: Athlete | undefined;
  private them: Athlete | undefined;
  private readonly ball = new Float32Array(N * BALL);
  private count = 0;
  private due = 0;
  /** Seconds of the repeat that have been shown. */
  private t = 0;
  /** Speed of the ball in the picture shown last. */
  readonly speed = new Vector3();

  /** Bodies come late: the bones are listed when everybody is there. */
  private list() {
    const { you, them } = this;
    if (this.tracks.length || !you || !them || !you.here || !them.here) return;
    for (const who of [you, them]) {
      const bones = [...who.solver.joints.values()].map((j) => j.bone);
      const row = 8 + bones.length * 4;
      this.tracks.push({ who, bones, row, data: new Float32Array(N * row) });
    }
  }

  /** A new ball for these two. */
  clear(you: Athlete, them: Athlete) {
    this.count = 0;
    if (you !== this.you || them !== this.them) this.tracks = [];
    this.you = you;
    this.them = them;
  }

  /** After everything of this frame has been moved. */
  keep(dt: number, f: Flight) {
    this.due -= dt;
    if (this.due > 0) return;
    this.due += 1 / RATE;
    if (this.due < 0) this.due = 0;
    this.list();
    const i = this.count % N;
    this.count += 1;
    for (const { who, bones, data, row } of this.tracks) {
      let o = i * row;
      const { root } = who;
      const hips = bones[this.hips(bones)]!;
      data[o++] = root.position.x;
      data[o++] = root.position.y;
      data[o++] = root.position.z;
      data[o++] = root.rotation.y;
      hips.position.toArray(data, o);
      o += 4;
      for (const b of bones) {
        b.quaternion.toArray(data, o);
        o += 4;
      }
    }
    this.ball.set([f.x, f.y, f.z, f.vx, f.vy, f.vz], i * BALL);
  }
  private at = -1;
  private hips(bones: Bone[]) {
    if (this.at < 0) this.at = bones.findIndex((b) => b.name === 'pelvis');
    return Math.max(0, this.at);
  }

  start(): boolean {
    this.t = 0;
    return this.tracks.length > 0 && this.count > RATE;
  }

  /** Shows the picture `dt` later; false when the last one was shown. */
  show(dt: number, f: Flight): boolean {
    const have = Math.min(N, this.count) - 1;
    const x = this.t * RATE;
    this.t += dt;
    if (x >= have) return false;
    const k = x % 1;
    const first = this.count - 1 - have + Math.floor(x);
    const i = first % N,
      j = (first + 1) % N;
    for (const { who, bones, data, row } of this.tracks) {
      const a = i * row,
        b = j * row;
      const mix = (n: number) =>
        data[a + n]! + (data[b + n]! - data[a + n]!) * k;
      who.root.position.set(mix(0), mix(1), mix(2));
      let turn = data[b + 3]! - data[a + 3]!;
      turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
      who.root.rotation.y = data[a + 3]! + turn * k;
      bones[this.hips(bones)]!.position.set(mix(4), mix(5), mix(6));
      for (let n = 0; n < bones.length; n += 1) {
        const q = bones[n]!.quaternion;
        q.fromArray(data, a + 8 + n * 4);
        next.fromArray(data, b + 8 + n * 4);
        q.slerp(next, k);
      }
    }
    const p = i * BALL,
      q = j * BALL;
    v.fromArray(this.ball, p);
    f.px = f.x = v.x + (this.ball[q]! - v.x) * k;
    f.py = f.y = v.y + (this.ball[q + 1]! - v.y) * k;
    f.pz = f.z = v.z + (this.ball[q + 2]! - v.z) * k;
    this.speed.fromArray(this.ball, p + 3);
    return true;
  }
}
