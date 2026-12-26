import {
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import type { Object3D } from 'three';
import { fxPlay } from '../../fx/sound';
import type { Athlete, Motion, Stance } from '../../minigames/sports/athlete';
import { NOD, STROLL, THINK } from '../../minigames/classroom/poses';
import type { Vec3 } from '../../minigames/types';
import { walkMap } from '../../state/npc-store';
import type { FilmSet } from '../scene/set';
import { facing } from '../scene/set';
import type { Kit } from '../scene/things';
import { Track } from '../examweek/track';
import type { Place } from '../examweek/track';
import type { FypData } from './data';
import { DOOR, legAt, STOPS } from './rules';

// Dr. Kyunke, Sir Kitna and Ms. Shabash. They come as slowly as only judges
// can, and one hears every heel.

/** Clipboard on the left arm, pen in the right hand. */
const WRITES: Stance = {
  width: 0.1,
  stagger: 0.03,
  splay: 0.12,
  hold: true,
  tracks: {
    handL: [[0, -0.06, 1.12, -0.28]],
    handR: [[0, 0.12, 1.2, -0.27]],
    elbowL: [[0, -0.8, -0.6, 0.3]],
    elbowR: [[0, 0.8, -0.6, 0.3]],
    dir: [[0, -0.5, -0.5, -0.4]],
    face: [[0, -0.5, -0.8, 0]],
    reach: [[0, 1, 1]],
    curl: [[0, 0.55, 0.8]],
  },
};
/** Handbag over the left arm. */
const CARRIES: Stance = {
  ...WRITES,
  tracks: {
    handL: [[0, -0.12, 1.08, -0.22]],
    elbowL: [[0, -0.7, -0.7, 0.3]],
    handR: [[0, 0.22, 0.86, -0.06]],
    elbowR: [[0, 0.6, -0.3, 0.8]],
    reach: [[0, 1, 0.6]],
    curl: [[0, 0.5, 0.35]],
  },
};
const SCRIBBLE: Motion = {
  seconds: 1.5,
  contact: 0.4,
  fade: [0.15, 0.3],
  tracks: {
    handR: Array.from({ length: 13 }, (_, i) => [
      i * 0.12,
      0.03 + (i % 2) * 0.03 + i * 0.002,
      1.2 - (i % 3) * 0.008,
      -0.3,
    ]),
    head: [[0, 0.35, 0, 0]],
  },
};
/** Bends down to see better. */
const PEER: Motion = {
  seconds: 2.6,
  contact: 0.7,
  fade: [0.4, 0.5],
  tracks: {
    spine: [
      [0, 0, 0, 0],
      [0.7, 0.5, 0, 0],
      [2, 0.46, 0.1, 0],
      [2.6, 0, 0, 0],
    ],
    head: [[0, -0.2, 0, 0]],
  },
};

const SIDE = [-0.6, 0, 0.6];

export class Judges {
  readonly people: Athlete[] = [];
  readonly glasses = new Group();
  /** Both hang in the left hand; one frame behind is near enough. */
  readonly bag = new Group();
  private readonly pad = new Group();
  /** Seconds of their round. */
  t = 0;
  leg = 0;
  stands = false;
  private readonly tracks: (Track | undefined)[] = [];
  private readonly spot: Place = { x: 0, y: 0, z: 0, tx: 0, tz: -1 };
  private readonly target = new Vector3();
  private readonly tmp = new Vector3();
  private readonly acts = [3, 1.6, 2.4];
  private readonly blots: Object3D[][] = [];
  private seen = -1;

  constructor(
    set: FilmSet,
    kit: Kit,
    data: FypData,
    /** From the frame of your table to the world. */
    private readonly world: (
      x: number,
      y: number,
      z: number,
      out: Vector3,
    ) => Vector3,
    /** Stop reached: 0 far, 1 middle, 2 next table, 3 you. */
    private readonly arrived: (stop: number) => void,
    private readonly random: () => number,
  ) {
    const looks = [
      ['#4a3f63', 'student_f3', WRITES],
      ['#e6e3da', 'teacher', STROLL],
      ['#1f7a6c', 'student_f4', CARRIES],
    ] as const;
    data.people.judges.forEach((p, i) => {
      const [shirt, person, stance] = looks[i]!;
      const a = set.person(`judge:${p.id}`, p.body, shirt, stance, { person });
      world(DOOR.x + SIDE[i]! * 0.8, 0, DOOR.z - i * 0.5, this.tmp);
      a.place(this.tmp.x, this.tmp.y, this.tmp.z, 0);
      this.people.push(a);
      this.blots.push([]);
    });
    const pad = new Group();
    kit.add(
      pad,
      kit.box(0.2, 0.008, 0.28, 0.003),
      kit.paint('#7a5a3c', 0.7),
      0,
      0,
      -0.04,
    );
    kit.add(pad, kit.box(0.18, 0.004, 0.24), '#fbf8ef', 0, 0.006, -0.03);
    kit.add(
      pad,
      kit.box(0.07, 0.01, 0.02),
      kit.paint('#b9bec4', 0.3, 0.8),
      0,
      0.009,
      -0.16,
    );
    this.pad.add(kit.fuse(pad));
    pad.rotation.x = 0.55;
    pad.position.set(0.05, 0.02, -0.03);
    this.pad.rotation.order = this.bag.rotation.order = 'YXZ';
    set.group.add(this.pad, this.bag);
    const pen = new Group();
    kit.add(pen, kit.pipe(0.004, 0.13), kit.paint('#1f3f8c', 0.3), 0, 0.03);
    this.people[0]!.holdThing(pen);

    const frame = kit.paint('#1b1b1e', 0.3);
    for (const x of [-0.033, 0.033])
      kit.add(
        this.glasses,
        new TorusGeometry(0.024, 0.0026, 8, 24),
        frame,
        x,
        0,
        0,
      );
    kit.add(this.glasses, kit.box(0.018, 0.003, 0.003), frame, 0, 0.004);
    for (const x of [-0.06, 0.06])
      kit.add(this.glasses, kit.box(0.003, 0.003, 0.1), frame, x, 0.004, 0.05);
    kit.fuse(this.glasses);
    this.people[1]!.wear(
      this.glasses,
      'head',
      undefined,
      new Vector3(0, 0.125, -0.085),
    );

    const red = kit.paint('#8a2f45', 0.5);
    kit.add(this.bag, kit.box(0.24, 0.17, 0.1, 0.025), red, 0, -0.27, 0);
    kit.add(
      this.bag,
      kit.box(0.05, 0.03, 0.104),
      kit.paint('#d5b25a', 0.3, 0.8),
      0,
      -0.22,
      0,
    );
    for (const x of [-0.07, 0.07])
      kit.add(this.bag, kit.pipe(0.006, 0.18), red, x, -0.1, 0);
    kit.add(this.bag, kit.box(0.15, 0.012, 0.012), red, 0, -0.01, 0);
    kit.fuse(this.bag);
  }

  /** Real ways through the hall, round benches and pillars. */
  private track(leg: number): Track | undefined {
    if (this.tracks[leg]) return this.tracks[leg];
    const from = leg === 0 ? DOOR : STOPS[leg - 1]!,
      to = STOPS[leg]!;
    const a = this.world(from.x, 0, from.z, new Vector3()),
      b = this.world(to.x, 0, to.z, new Vector3());
    const A: Vec3 = [a.x, a.y, a.z],
      B: Vec3 = [b.x, b.y, b.z];
    const way = walkMap.route?.(A, B);
    const long = Math.hypot(a.x - b.x, a.z - b.z);
    let t = way && way.length > 1 ? new Track(way) : undefined;
    // A way round half the building is no way for judges.
    if (!t || t.length > long * 1.7 + 2) t = new Track([A, B]);
    this.tracks[leg] = t;
    return t;
  }

  /** Straight to you from wherever they are now. */
  call() {
    if (this.leg === 3) return;
    const at = this.people[1]!.at;
    const to = this.world(STOPS[3]!.x, 0, STOPS[3]!.z, new Vector3());
    const way = walkMap.route?.([at.x, at.y, at.z], [to.x, to.y, to.z]);
    const t = new Track(
      way && way.length > 1
        ? way
        : [
            [at.x, at.y, at.z],
            [to.x, to.y, to.z],
          ],
    );
    this.tracks[3] = t;
    // They walk at 1.3 m/s, no faster: they are judges.
    this.t =
      STOPS[3]!.at - Math.min(STOPS[3]!.at - STOPS[2]!.at - STOPS[2]!.stay, 7);
    this.leg = 3;
    this.quick = Math.min(1, (7 * 1.3) / Math.max(1, t.length));
  }
  private quick = 0;

  update(dt: number, walking = true) {
    this.t += dt * (this.quick || 1);
    const { leg, k, stands } = legAt(this.t);
    this.leg = leg;
    this.stands = stands;
    const stop = STOPS[leg]!;
    const track = this.track(leg)!;
    track.at(track.length * k, this.spot);
    const { spot, target, tmp } = this;
    this.world(stop.lookX, 0, stop.lookZ, tmp);
    const lookX = tmp.x,
      lookZ = tmp.z;
    if (stands && this.seen !== leg) {
      this.seen = leg;
      this.arrived(leg);
    }
    for (let i = 0; i < 3; i += 1) {
      const a = this.people[i]!;
      if (stands || k > 0.94)
        this.world(stop.x + SIDE[i]!, 0, stop.z + (i === 1 ? 0 : 0.06), target);
      else {
        // One in front, two behind, like geese.
        track.at(
          Math.max(0, track.length * k - (i === 1 ? 0 : 0.75 + i * 0.1)),
          spot,
        );
        const o = i === 1 ? 0 : (i - 1) * 0.42;
        target.set(spot.x - spot.tz * o, spot.y, spot.z + spot.tx * o);
      }
      if (walking) {
        const left = a.go(dt, target.x, target.z, 1.7, 7);
        a.at.y += (target.y - a.at.y) * Math.min(1, dt * 8);
        const moves = Math.hypot(a.vx, a.vz) > 0.25 && left > 0.12;
        a.face(
          dt,
          moves
            ? facing(0, 0, a.vx, a.vz)
            : facing(a.at.x, a.at.z, lookX, lookZ),
          4,
        );
        if (stands) a.look.set(lookX, a.at.y + 1.05, lookZ);
        else a.look.set(a.at.x + a.vx * 5, a.at.y + 1.4, a.at.z + a.vz * 5);
      } else a.push(dt, 0, 0);
      if (a.footfall)
        fxPlay('fx-demo-heel', {
          at: [a.at.x, a.at.y, a.at.z],
          gain: i === 1 ? 0.55 : 1,
          rate: i === 1 ? 0.8 : 1,
        });
      if (!stands || !walking || leg === 3) continue;
      if ((this.acts[i]! -= dt) < 0) {
        this.acts[i] = 3 + this.random() * 3.5;
        const m =
          i === 0
            ? SCRIBBLE
            : this.random() < 0.5
              ? PEER
              : i === 1
                ? THINK
                : NOD;
        a.play(m);
        if (i === 0)
          fxPlay('fx-demo-scribble', { at: [a.at.x, a.at.y + 1.2, a.at.z] });
      }
    }
    this.carry(this.people[0]!, this.pad);
    this.carry(this.people[2]!, this.bag);
    this.bag.rotation.x =
      0.12 *
      Math.sin(this.t * 5) *
      Math.min(1, Math.hypot(this.people[2]!.vx, this.people[2]!.vz));
  }

  private carry(who: Athlete, thing: Group) {
    who.palm(0, thing.position);
    thing.rotation.y = who.yaw;
  }

  /** The middle of the three, for cameras and ears. */
  get at(): Vector3 {
    return this.people[1]!.at;
  }

  /** Spots of chai on a clean shirt. */
  stain(who: number, kit: Kit) {
    const a = this.people[who]!;
    if (this.blots[who]!.length) return;
    const wet = kit.set.own(
      new MeshStandardMaterial({ color: '#7a4218', roughness: 0.35 }),
    );
    for (let i = 0; i < 7; i += 1) {
      const g = new Group();
      const m = new Mesh(kit.set.own(new SphereGeometry(1, 10, 8)), wet);
      const s = 0.014 + this.random() * 0.03;
      m.scale.set(s, s * (1 + this.random() * 0.7), 0.03);
      g.add(m);
      a.wear(
        g,
        'spine_03',
        undefined,
        new Vector3(
          (this.random() - 0.5) * 0.24,
          -0.12 + this.random() * 0.24,
          -0.1,
        ),
      );
      this.blots[who]!.push(g);
    }
  }
}
