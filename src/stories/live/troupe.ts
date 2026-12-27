import { Group, Vector3 } from 'three';
import type { Object3D, SkinnedMesh } from 'three';
import { Athlete } from '../../minigames/sports/athlete';
import type { Motion, Stance } from '../../minigames/sports/athlete';
import { EASY } from '../../minigames/sports/motion';
import { Players } from '../../minigames/sports/players';
import type { PlayerSpec } from '../../minigames/sports/players';
import type { Body } from '../../systems/character';
import { DEFAULT_AVATAR } from '../../systems/save';
import { useAppStore } from '../../state/app-store';
import { fxPlay } from '../../fx/sound';
import { drawnGroundAt } from '../../world/footing';
import type { Vec3 } from '../../minigames/types';
import { Stains } from './stains';
import { coveredPerson } from '../covered';

// The people of the two outdoor stories: the bodies of the campus moved like
// the players of the sports, so that they throw, dodge, point and fall into
// each other at the right moment. "You" is one of them.

const a = new Vector3(),
  b = new Vector3(),
  c = new Vector3(),
  d = new Vector3();

/** Parts of a body as thick lines between joints: from, to, radius (m). */
const PARTS: readonly (readonly [string, string, number])[] = [
  ['pelvis', 'neck_01', 0.2],
  ['upperarm_l', 'hand_l', 0.075],
  ['upperarm_r', 'hand_r', 0.075],
  ['thigh_l', 'foot_l', 0.1],
  ['thigh_r', 'foot_r', 0.1],
];
const HEAD_UP = 0.1,
  HEAD_WIDE = 0.15;

export interface Hit {
  person: Person;
  /** On the body, in the world. */
  at: Vector3;
  /** The same point on the body at rest. */
  rest: Vector3;
  head: boolean;
}

/** Shortest way between two pieces of line; gives the squared distance and where on the first. */
function between(
  p1: Vector3,
  p2: Vector3,
  q1: Vector3,
  q2: Vector3,
): [number, number, number] {
  const ux = p2.x - p1.x,
    uy = p2.y - p1.y,
    uz = p2.z - p1.z;
  const vx = q2.x - q1.x,
    vy = q2.y - q1.y,
    vz = q2.z - q1.z;
  const wx = p1.x - q1.x,
    wy = p1.y - q1.y,
    wz = p1.z - q1.z;
  const uu = ux * ux + uy * uy + uz * uz,
    vv = vx * vx + vy * vy + vz * vz,
    uv = ux * vx + uy * vy + uz * vz,
    uw = ux * wx + uy * wy + uz * wz,
    vw = vx * wx + vy * wy + vz * wz;
  const den = uu * vv - uv * uv;
  let s = den > 1e-9 ? (uv * vw - vv * uw) / den : 0;
  s = Math.min(1, Math.max(0, s));
  let t = vv > 1e-9 ? (uv * s + vw) / vv : 0;
  t = Math.min(1, Math.max(0, t));
  s = uu > 1e-9 ? Math.min(1, Math.max(0, (uv * t - uw) / uu)) : 0;
  const x = wx + ux * s - vx * t,
    y = wy + uy * s - vy * t,
    z = wz + uz * s - vz * t;
  return [x * x + y * y + z * z, s, t];
}

export class Person {
  readonly athlete: Athlete;
  readonly stains = new Stains();
  readonly id: string;
  readonly name: string;
  readonly body: Body;
  /** Goes there by itself. */
  way: { x: number; z: number; speed: number } | undefined;
  /** Looks and turns to this yaw when it is not walking. */
  heading: number | undefined;
  /** Hidden people cost nothing. */
  hidden = false;
  /** Height of the ground; undefined: read from the campus. */
  floor: number | undefined;
  /** Held somewhere by a scene (in the air, on a chair). */
  lift = 0;
  quiet = false;
  private dressed = false;
  /** Height above the ground of a jump that runs now. */
  private jump:
    | { of: (t: number) => number; t: number; rate: number; end: number }
    | undefined;

  constructor(
    private readonly drawn: boolean,
    spec: PlayerSpec & { name: string },
    players: Players,
  ) {
    this.id = spec.id;
    this.name = spec.name;
    this.body = spec.body;
    const person = coveredPerson(spec.body, spec.person);
    this.athlete = new Athlete(
      players.figure(person && !spec.avatar ? { ...spec, person } : spec),
      EASY,
    );
    this.athlete.root.name = `npc:live:${spec.id}`;
  }

  get at(): Vector3 {
    return this.athlete.at;
  }
  get yaw(): number {
    return this.athlete.yaw;
  }
  get head(): number {
    return this.at.y + this.athlete.hop + 1.6 * this.athlete.solver.scale;
  }
  put(x: number, z: number, yaw: number): this {
    this.way = undefined;
    this.jump = undefined;
    this.heading = yaw;
    this.athlete.place(x, this.ground(x, z), z, yaw);
    return this;
  }
  go(x: number, z: number, speed = 1.5): void {
    this.way = { x, z, speed };
  }
  play(motion: Motion, rate = 1, at = 0): void {
    this.athlete.play(motion, at, rate);
    const { hop } = motion as { hop?: (t: number) => number };
    this.jump = hop && { of: hop, t: at, rate, end: motion.seconds };
    if (!hop) this.athlete.hop = 0;
  }
  stand(stance: Stance): void {
    this.athlete.stand(stance);
  }
  /** Turns to a point, with the eyes on it. */
  watch(x: number, y: number, z: number, turn = true): void {
    this.athlete.look.set(x, y, z);
    if (turn) this.heading = Math.atan2(-(x - this.at.x), -(z - this.at.z));
  }
  see(p: Person, turn = true): void {
    this.watch(p.at.x, p.head, p.at.z, turn);
  }
  far(x: number, z: number): number {
    return Math.hypot(this.at.x - x, this.at.z - z);
  }
  private ground(x: number, z: number): number {
    return this.floor ?? (this.drawn ? drawnGroundAt(x, z) : 0);
  }

  update(dt: number): void {
    const { athlete: who } = this;
    who.root.visible = !this.hidden;
    if (this.hidden) return;
    if (!this.dressed && this.drawn && who.here) {
      who.root.traverse((o) => {
        if (o.name.startsWith('person:')) this.stains.attach(o as SkinnedMesh);
      });
      this.dressed = true;
    }
    this.stains.update(dt);
    if (this.way) {
      const left = who.go(dt, this.way.x, this.way.z, this.way.speed);
      if (left > 0.25)
        who.face(
          dt,
          Math.atan2(-who.vx, -who.vz),
          this.heading === undefined ? 7 : 9,
        );
      if (left < 0.12) this.way = undefined;
    } else if (this.id !== 'you') {
      who.push(dt, 0, 0);
      if (this.heading !== undefined) who.face(dt, this.heading, 7);
    }
    const y = this.ground(who.at.x, who.at.z) + this.lift;
    who.at.y += (y - who.at.y) * Math.min(1, dt * 14);
    const { jump } = this;
    if (jump) {
      jump.t += dt * jump.rate;
      who.hop = jump.t < jump.end ? jump.of(jump.t) : 0;
      if (jump.t >= jump.end) this.jump = undefined;
    }
    who.update(dt);
    if (who.footfall && !this.quiet)
      fxPlay(who.footfall > 1.5 ? 'run-grass' : 'step-grass', {
        at: [who.at.x, who.at.y, who.at.z],
        gain: this.id === 'you' ? 0.8 : 0.6,
      });
  }

  /** Does something of radius `r` that flies from p to q touch this body? */
  touches(p: Vector3, q: Vector3, r: number): Hit | undefined {
    const { athlete: who } = this;
    if (this.hidden) return undefined;
    const mx = (p.x + q.x) / 2 - who.at.x,
      mz = (p.z + q.z) / 2 - who.at.z;
    if (Math.hypot(mx, mz) > 1.6 + p.distanceTo(q) / 2) return undefined;
    who.local(p, a);
    const ax = a.x,
      ay = a.y,
      az = a.z;
    who.local(q, b);
    a.set(ax, ay, az);
    const { joints, scale } = who.solver;
    let best = Infinity,
      along = 0,
      joint = '',
      head = false,
      wide = 0;
    const from = new Vector3();
    const try_ = (
      p1: Vector3,
      p2: Vector3,
      size: number,
      n1: string,
      n2: string,
      isHead: boolean,
    ) => {
      const [d2, s, t] = between(a, b, p1, p2);
      const gap = Math.sqrt(d2) - size - r;
      if (gap > 0 || gap >= best) return;
      best = gap;
      along = s;
      joint = t < 0.5 ? n1 : n2;
      head = isHead;
      wide = size;
      from.lerpVectors(p1, p2, t);
    };
    const h = joints.get('head');
    if (h) {
      c.set(0, HEAD_UP * scale, 0)
        .applyQuaternion(h.q)
        .add(h.at);
      try_(c, c, HEAD_WIDE * scale, 'head', 'head', true);
    }
    for (const [n1, n2, size] of PARTS) {
      const j1 = joints.get(n1),
        j2 = joints.get(n2);
      if (j1 && j2) try_(j1.at, j2.at, size * scale, n1, n2, false);
    }
    if (!joint) return undefined;
    // On the skin, on the side it came from.
    d.lerpVectors(a, b, along).sub(from);
    if (d.lengthSq() < 1e-8) d.subVectors(a, b);
    d.normalize()
      .multiplyScalar(wide * 0.8)
      .add(from);
    return {
      person: this,
      at: who.world(d, new Vector3()),
      rest: this.toRest(joint, d, new Vector3()),
      head,
    };
  }
  /** A point in the person's own space → the same point of the body at rest. */
  toRest(joint: string, p: Vector3, out: Vector3): Vector3 {
    const j = this.athlete.solver.joints.get(joint);
    if (!j) return out.copy(p);
    out.copy(p).sub(j.at);
    const q = j.q;
    // Turned back: the conjugate of a unit quaternion.
    const { x, y, z } = q;
    q.set(-x, -y, -z, q.w);
    out.applyQuaternion(q);
    q.set(x, y, z, q.w);
    return out.add(j.rest);
  }
  /** Middle of the face on the body at rest. */
  faceAt(out: Vector3): Vector3 {
    const j = this.athlete.solver.joints.get('head');
    return j
      ? out.copy(j.rest).add(c.set(0, 0.075, -0.1))
      : out.set(0, 1.68, -0.14);
  }
  /** The face in the world, `out` metres in front of it. */
  faceNow(out: Vector3, ahead = 0.12): Vector3 {
    const j = this.athlete.solver.joints.get('head');
    if (j) out.set(0, 0.075, -ahead).applyQuaternion(j.q).add(j.at);
    else out.set(0, 1.6, -ahead);
    return this.athlete.world(out, out);
  }
  dispose(): void {
    this.stains.dispose();
  }
}

export interface Role {
  id: string;
  name: string;
  body: Body;
  shirt: string;
  person?: PlayerSpec['person'];
  pants?: PlayerSpec['pants'];
}

export class Troupe {
  readonly group = new Group();
  readonly people: Person[] = [];
  readonly players = new Players();
  you: Person | undefined;
  private hiddenBody: Object3D | undefined;

  constructor(private readonly drawn: boolean) {
    this.group.name = 'npc:live-troupe';
  }

  add(role: Role): Person {
    const p = new Person(this.drawn, role, this.players);
    this.people.push(p);
    if (this.drawn) this.group.add(p.athlete.root);
    return p;
  }
  /** The player's own body as one of the troupe; the usual one is put away meanwhile. */
  addYou(shirt?: string): Person {
    const profile = useAppStore.getState().profile;
    const avatar = profile?.avatar ?? DEFAULT_AVATAR;
    const p = new Person(
      this.drawn,
      {
        id: 'you',
        name: 'You',
        body: avatar.body,
        shirt: shirt ?? avatar.outfitColor,
        avatar,
      },
      this.players,
    );
    this.people.push(p);
    this.you = p;
    if (this.drawn) this.group.add(p.athlete.root);
    return p;
  }
  get(id: string): Person {
    const p = this.people.find((x) => x.id === id);
    if (!p) throw new Error(`Nobody is called ${id}`);
    return p;
  }

  /** `feet` moves "you"; the body turns to `yaw`. */
  update(dt: number, feet: Vec3, yaw: number): void {
    const { you } = this;
    if (you && !you.hidden) {
      this.hide();
      if (!you.way) {
        you.athlete.follow(dt, feet[0], feet[2]);
        you.athlete.face(dt, yaw, 12);
      }
    }
    for (const p of this.people) p.update(dt);
  }
  /** The rig of the campus shows its own body in third person: made tiny. */
  private hide() {
    if (!this.drawn || this.hiddenBody) return;
    let root: Object3D = this.group;
    while (root.parent) root = root.parent;
    const body = root.getObjectByName('player-body');
    if (!body) return;
    body.scale.setScalar(1e-4);
    this.hiddenBody = body;
  }
  showBody(): void {
    this.hiddenBody?.scale.setScalar(1);
    this.hiddenBody = undefined;
  }

  dispose(): void {
    this.showBody();
    for (const p of this.people) p.dispose();
    this.players.dispose();
    this.group.removeFromParent();
  }
}

/** The gender of the player: friends one touches are of the same. */
export const ownBody = (): Body =>
  useAppStore.getState().profile?.avatar.body ?? DEFAULT_AVATAR.body;
