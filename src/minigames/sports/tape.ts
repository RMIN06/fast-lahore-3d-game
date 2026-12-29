import type { Bone, Object3D, Vector3 } from 'three';
import type { Athlete } from './athlete';
import type { Net } from './net';

// The last seconds of a match as small numbers: every joint of everybody, what
// they hold and wear, the ball, stumps and nets. One ring that is made once; no
// memory is taken while it records. replay.ts shows it again.
//
// Every picture carries its own time, so slow motion is even also when the laptop
// was not.

export interface Cast {
  people: () => readonly Athlete[];
  /** The ball first; then all that can fly about. The list itself stays the same. */
  things?: readonly Object3D[];
  nets?: readonly Net[];
}

/** At most so many pictures a second; a slow laptop fills fewer. */
const RATE = 60;
/** Turnings fit into 16 bits, and so do the points of a net (m from its corner). */
const TURN = 32767,
  REACH = 8,
  POINT = TURN / REACH;

interface Seat {
  who: Athlete;
  /** The body it was made for: people arrive after the match has begun. */
  solver: unknown;
  root: Object3D;
  hips: Bone | undefined;
  bones: readonly Bone[];
  /** Bat, gloves, pads. */
  props: readonly Object3D[];
  gear: Object3D | undefined;
  worn: number;
}

export class Tape {
  private seats: Seat[] = [];
  /** Places (m) and turnings; one row for each picture and one spare. */
  private place = new Float32Array(0);
  private turn = new Int16Array(0);
  private readonly stamp: Float64Array;
  private places = 0;
  private turns = 0;
  private readonly rows: number;
  /** Pictures taken since `clear`, and what is due. */
  private n = 0;
  private due = 0;
  /** Seconds recorded since the beginning: the clock of the tape. */
  now = 0;
  private i = 0;
  private j = 0;

  constructor(
    private readonly cast: Cast,
    /** Seconds that are kept. */
    readonly longest = 4,
  ) {
    this.rows = Math.ceil(longest * RATE) + 1;
    this.stamp = new Float64Array(this.rows);
  }

  private get kept() {
    return Math.min(this.n, this.rows);
  }
  private row(i: number) {
    return (this.n - this.kept + i) % this.rows;
  }
  /** The first and the last moment that can be shown. */
  get from() {
    return this.n ? this.stamp[this.row(0)]! : 0;
  }
  get to() {
    return this.n ? this.stamp[this.row(this.kept - 1)]! : 0;
  }
  get seconds() {
    return this.to - this.from;
  }
  /** Bytes in use. */
  get bytes() {
    return this.place.byteLength + this.turn.byteLength;
  }

  /** Forget everything: a new kick-off, a new ball. */
  clear() {
    this.n = 0;
    this.due = 0;
  }

  // ---------------------------------------------------------------- the seats

  private fits(all: readonly Athlete[]) {
    const { seats } = this;
    if (seats.length !== all.length) return false;
    for (let i = 0; i < seats.length; i += 1) {
      const s = seats[i]!,
        who = all[i]!;
      if (
        s.who !== who ||
        s.solver !== who.solver ||
        (s.gear?.children.length ?? 0) !== s.worn
      )
        return false;
    }
    return true;
  }
  private seat(all: readonly Athlete[]) {
    const things = this.cast.things?.length ?? 0;
    let places = things * 4,
      turns = things * 4;
    this.seats = all.map((who) => {
      const { root, solver, figure } = who;
      const gear = root.children.find((o) => o !== figure.group);
      const s: Seat = {
        who,
        solver,
        root,
        hips: solver.joints.get('pelvis')?.bone,
        bones: [...solver.joints.values()].map((j) => j.bone),
        props: gear ? [...gear.children] : [],
        gear,
        worn: gear?.children.length ?? 0,
      };
      places += 8 + s.props.length * 4;
      turns += (s.bones.length + s.props.length) * 4;
      return s;
    });
    for (const n of this.cast.nets ?? []) turns += n.p.length;
    this.places = places;
    this.turns = turns;
    this.place = new Float32Array(places * (this.rows + 1));
    this.turn = new Int16Array(turns * (this.rows + 1));
    this.clear();
  }

  // ------------------------------------------------------------------ writing

  /** After everybody has been posed and the ball has been drawn. */
  record(dt: number) {
    this.now += dt;
    this.due -= dt;
    // Half a millisecond of grace: 60 pictures a second are never exactly 60.
    if (this.due > 0.0005) return;
    this.due = Math.max(0, this.due + 1 / RATE);
    const all = this.cast.people();
    if (!this.fits(all)) this.seat(all);
    const row = this.n % this.rows;
    this.n += 1;
    this.stamp[row] = this.now;
    this.write(row);
  }
  /** Keeps how everything stands now, and puts it there again. */
  hold() {
    this.write(this.rows);
  }
  release() {
    this.read(this.rows, this.rows, 0);
  }

  private put(o: Object3D) {
    const { place, turn } = this;
    const { position: p, quaternion: q } = o;
    let { i, j } = this;
    place[i++] = p.x;
    place[i++] = p.y;
    place[i++] = p.z;
    place[i++] = o.visible ? 1 : 0;
    turn[j++] = q.x * TURN;
    turn[j++] = q.y * TURN;
    turn[j++] = q.z * TURN;
    turn[j++] = q.w * TURN;
    this.i = i;
    this.j = j;
  }
  private write(row: number) {
    const { place, turn, seats } = this;
    const { things, nets } = this.cast;
    this.i = row * this.places;
    this.j = row * this.turns;
    if (things) for (let k = 0; k < things.length; k += 1) this.put(things[k]!);
    for (let k = 0; k < seats.length; k += 1) {
      const { root, hips, bones, props } = seats[k]!;
      let { i } = this;
      place[i++] = root.position.x;
      place[i++] = root.position.y;
      place[i++] = root.position.z;
      place[i++] = root.rotation.y;
      place[i++] = hips?.position.x ?? 0;
      place[i++] = hips?.position.y ?? 0;
      place[i++] = hips?.position.z ?? 0;
      place[i++] = root.visible ? 1 : 0;
      this.i = i;
      let { j } = this;
      for (let b = 0; b < bones.length; b += 1) {
        const q = bones[b]!.quaternion;
        turn[j++] = q.x * TURN;
        turn[j++] = q.y * TURN;
        turn[j++] = q.z * TURN;
        turn[j++] = q.w * TURN;
      }
      this.j = j;
      for (let b = 0; b < props.length; b += 1) this.put(props[b]!);
    }
    if (!nets) return;
    let { j } = this;
    for (let k = 0; k < nets.length; k += 1) {
      const { p } = nets[k]!;
      const x = p[0]!,
        y = p[1]!,
        z = p[2]!;
      for (let b = 0; b < p.length; b += 3) {
        turn[j++] = (p[b]! - x) * POINT;
        turn[j++] = (p[b + 1]! - y) * POINT;
        turn[j++] = (p[b + 2]! - z) * POINT;
      }
    }
  }

  // ------------------------------------------------------------------ reading

  private a = 0;
  private b = 0;
  private c = 0;
  private d = 0;
  private k = 0;
  /** Finds the two pictures round a moment. */
  private seek(t: number) {
    let lo = 0,
      hi = this.kept - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.stamp[this.row(mid)]! <= t) lo = mid;
      else hi = mid;
    }
    const from = this.row(lo),
      to = this.row(hi);
    const s = this.stamp[from]!,
      e = this.stamp[to]!;
    this.k = e > s ? Math.max(0, Math.min(1, (t - s) / (e - s))) : 0;
    this.i = from;
    this.j = to;
  }

  /** Everything as it was at this moment of the tape's clock. */
  show(t: number) {
    if (this.kept < 2) return;
    this.seek(t);
    this.read(this.i, this.j, this.k);
  }
  /** Where the thing with this number was (0 is the ball). */
  thingAt(t: number, thing: number, out: Vector3): Vector3 {
    if (this.kept < 2) return out;
    this.seek(t);
    return this.look(thing * 4, out);
  }
  /** Where the feet of the one with this number in `people` were. */
  personAt(t: number, person: number, out: Vector3): Vector3 {
    if (this.kept < 2 || person < 0) return out;
    this.seek(t);
    let from = (this.cast.things?.length ?? 0) * 4;
    for (let i = 0; i < person; i += 1)
      from += 8 + (this.seats[i]?.props.length ?? 0) * 4;
    return this.look(from, out);
  }
  private look(from: number, out: Vector3) {
    const { place, k } = this;
    const a = this.i * this.places + from,
      b = this.j * this.places + from;
    return out.set(
      place[a]! + (place[b]! - place[a]!) * k,
      place[a + 1]! + (place[b + 1]! - place[a + 1]!) * k,
      place[a + 2]! + (place[b + 2]! - place[a + 2]!) * k,
    );
  }

  private mix() {
    const from = this.place[this.a++]!,
      to = this.place[this.b++]!;
    return from + (to - from) * this.k;
  }
  private bend(o: Object3D) {
    const { turn, k } = this;
    let { c, d } = this;
    const x0 = turn[c++]!,
      y0 = turn[c++]!,
      z0 = turn[c++]!,
      w0 = turn[c++]!,
      x1 = turn[d++]!,
      y1 = turn[d++]!,
      z1 = turn[d++]!,
      w1 = turn[d++]!;
    this.c = c;
    this.d = d;
    // The same turning has two signs: take the near one.
    const f = x0 * x1 + y0 * y1 + z0 * z1 + w0 * w1 < 0 ? -k : k,
      g = 1 - k;
    o.quaternion
      .set(x0 * g + x1 * f, y0 * g + y1 * f, z0 * g + z1 * f, w0 * g + w1 * f)
      .normalize();
  }
  private move(o: Object3D) {
    const x = this.mix(),
      y = this.mix(),
      z = this.mix();
    o.position.set(x, y, z);
    o.visible = this.place[this.a]! > 0.5;
    this.a += 1;
    this.b += 1;
    this.bend(o);
  }
  private read(one: number, two: number, k: number) {
    const { seats, place, turn } = this;
    const { things, nets } = this.cast;
    this.k = k;
    this.a = one * this.places;
    this.b = two * this.places;
    this.c = one * this.turns;
    this.d = two * this.turns;
    if (things)
      for (let n = 0; n < things.length; n += 1) this.move(things[n]!);
    for (let n = 0; n < seats.length; n += 1) {
      const { root, hips, bones, props } = seats[n]!;
      const x = this.mix(),
        y = this.mix(),
        z = this.mix();
      root.position.set(x, y, z);
      const from = place[this.a++]!;
      let way = (place[this.b++]! - from) % (Math.PI * 2);
      if (way > Math.PI) way -= Math.PI * 2;
      if (way < -Math.PI) way += Math.PI * 2;
      root.rotation.y = from + way * k;
      const hx = this.mix(),
        hy = this.mix(),
        hz = this.mix();
      hips?.position.set(hx, hy, hz);
      root.visible = place[this.a]! > 0.5;
      this.a += 1;
      this.b += 1;
      for (let i = 0; i < bones.length; i += 1) this.bend(bones[i]!);
      for (let i = 0; i < props.length; i += 1) this.move(props[i]!);
    }
    if (!nets) return;
    let { c, d } = this;
    for (let n = 0; n < nets.length; n += 1) {
      const { p, mesh } = nets[n]!;
      // Its first point hangs at the post and never moves.
      const x = p[0]!,
        y = p[1]!,
        z = p[2]!;
      for (let i = 0; i < p.length; i += 3) {
        p[i] = x + (turn[c]! + (turn[d]! - turn[c]!) * k) / POINT;
        p[i + 1] =
          y + (turn[c + 1]! + (turn[d + 1]! - turn[c + 1]!) * k) / POINT;
        p[i + 2] =
          z + (turn[c + 2]! + (turn[d + 2]! - turn[c + 2]!) * k) / POINT;
        c += 3;
        d += 3;
      }
      mesh.geometry.getAttribute('position').needsUpdate = true;
    }
  }
}
