import type { Object3D } from 'three';
import type { Athlete } from './sports/athlete';

// The last seconds of a rally, kept for the slow repeat: the bones of both
// players, their rackets and the ball, some sixty times a second in one fixed
// piece of memory.

const RATE = 60,
  SECONDS = 4,
  FRAMES = RATE * SECONDS;

interface Track {
  o: Object3D;
  /** Its first number in a frame. */
  at: number;
  turn: boolean;
  place: boolean;
}

export class Tape {
  /** Seconds recorded since the start; `play` takes times on this clock. */
  now = 0;
  private data = new Float32Array(0);
  private tracks: Track[] = [];
  private size = 0;
  private frames = 0;
  private solvers: unknown[] = [];

  constructor(
    private readonly players: Athlete[],
    /** The ball, then one racket for each player. */
    private readonly things: Object3D[],
  ) {}

  /** Somebody else plays: they are recorded from now on. */
  cast(side: number, who: Athlete, racket: Object3D) {
    this.players[side] = who;
    this.things[1 + side] = racket;
    this.solvers = [];
  }

  /** The bodies change once, when they have been loaded. */
  private lay() {
    if (
      this.solvers.length === this.players.length &&
      this.players.every((p, i) => p.solver === this.solvers[i])
    )
      return;
    this.solvers = this.players.map((p) => p.solver);
    this.tracks = [];
    let at = 0;
    const add = (o: Object3D, turn: boolean, place: boolean) => {
      this.tracks.push({ o, at, turn, place });
      at += (turn ? 4 : 0) + (place ? 3 : 0);
    };
    for (const p of this.players) {
      // The body sets only the angle round the upright axis. In this order a
      // turn of more than 90 degrees comes back from the tape as that angle.
      p.root.rotation.order = 'YXZ';
      add(p.root, true, true);
      for (const [name, { bone }] of p.solver.joints)
        add(bone, true, name === 'pelvis');
    }
    for (const o of this.things) add(o, true, true);
    this.size = at;
    this.data = new Float32Array(at * FRAMES);
    this.frames = 0;
  }

  record(dt: number) {
    this.lay();
    const before = Math.floor(this.now * RATE);
    this.now += dt;
    // A slow picture fills the frames it was too late for.
    for (let f = before + 1; f <= Math.floor(this.now * RATE); f += 1)
      this.write(f);
  }
  private write(frame: number) {
    const { data } = this;
    const base = (frame % FRAMES) * this.size;
    for (let i = 0; i < this.tracks.length; i += 1) {
      const { o, at, turn, place } = this.tracks[i]!;
      let k = base + at;
      if (turn) {
        const q = o.quaternion;
        data[k] = q.x;
        data[k + 1] = q.y;
        data[k + 2] = q.z;
        data[k + 3] = q.w;
        k += 4;
      }
      if (!place) continue;
      data[k] = o.position.x;
      data[k + 1] = o.position.y;
      data[k + 2] = o.position.z;
    }
    this.frames = Math.min(FRAMES - 2, this.frames + 1);
  }

  /** The oldest moment that is still there. */
  get from() {
    return Math.max(0, this.now - (this.frames - 1) / RATE);
  }

  /** Puts everybody where they were at `time`. */
  show(time: number) {
    if (this.frames < 2) return;
    const { data, size } = this;
    const last = Math.floor(this.now * RATE);
    const at = Math.min(
      last - 1e-3,
      Math.max(time * RATE, last - this.frames + 1),
    );
    const f = Math.floor(at),
      u = at - f;
    const p = (f % FRAMES) * size,
      q = (Math.min(f + 1, last) % FRAMES) * size;
    for (let i = 0; i < this.tracks.length; i += 1) {
      const t = this.tracks[i]!;
      let k = t.at;
      if (t.turn) {
        const w = data[p + k + 3]! * data[q + k + 3]!;
        const dot =
          data[p + k]! * data[q + k]! +
          data[p + k + 1]! * data[q + k + 1]! +
          data[p + k + 2]! * data[q + k + 2]! +
          w;
        const s = dot < 0 ? -u : u;
        t.o.quaternion
          .set(
            data[p + k]! * (1 - u) + data[q + k]! * s,
            data[p + k + 1]! * (1 - u) + data[q + k + 1]! * s,
            data[p + k + 2]! * (1 - u) + data[q + k + 2]! * s,
            data[p + k + 3]! * (1 - u) + data[q + k + 3]! * s,
          )
          .normalize();
        k += 4;
      }
      if (t.place)
        t.o.position.set(
          data[p + k]! * (1 - u) + data[q + k]! * u,
          data[p + k + 1]! * (1 - u) + data[q + k + 1]! * u,
          data[p + k + 2]! * (1 - u) + data[q + k + 2]! * u,
        );
    }
  }
}
