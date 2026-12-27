import type { Object3D } from 'three';
import { Vector3 } from 'three';
import type { ActName } from '../../realism/acts';
import type { PersonId } from '../../realism/people';
import type { MotionInput } from '../../realism/people-motion';
import { CharacterRig } from '../../world/character-mesh';
import { footingAt } from '../../world/footing';
import { npcLook } from '../../world/npc-meshes';
import type { Vec3 } from '../types';
import { ROAM, beside } from './rush-course';
import type { Mark, Walker } from './rush-course';

// People in the corridors who have time, met by somebody who has none. They are
// invented; a body is used again for the next place when it is far behind.

type Crowd = Extract<Mark, { kind: 'crowd' }>;
const ACTS: Record<Crowd['who'], readonly ActName[]> = {
  pair: ['social.explain', 'social.listen'],
  stream: ['social.listen', 'social.nod'],
  group: ['social.explain', 'social.giggle', 'social.listen'],
  reader: [],
};

/** Farther away a shadow is a few pixels, and costs a whole body (m). */
const SHADE = 16;

export class Passer {
  readonly rig: CharacterRig;
  readonly at: Vec3 = [0, 0, 0];
  readonly low: boolean;
  /** Seconds since the shoulder; below 0: none yet. */
  hit = -1;
  private readonly motion: MotionInput = { state: 'idle', distance: 0, dt: 0 };
  private readonly eyes = new Vector3();
  private walker: Walker | undefined;
  private who: Crowd['who'] = 'pair';
  private path: readonly Vec3[] = [];
  private along = 0;
  private lat = 0;
  private latGoal = 0;
  private place = 0;
  /** Beside the way, where they step to. */
  private edge = 0;
  private yaw = 0;
  private turn = 0;
  private pushX = 0;
  private pushZ = 0;
  private aside = 0;
  /** The act now, its age and how long it goes on. */
  private act: ActName | undefined;
  private actTime = 0;
  private actFor = 0;

  constructor(
    parent: Object3D,
    id: string,
    body: 'male' | 'female',
    person?: PersonId,
  ) {
    const { look } = npcLook({
      id,
      archetype: 'student',
      body,
      spawn: [0, 0, 0],
      spawnAt: 0,
      activities: [],
    });
    this.low = body === 'male';
    this.rig = new CharacterRig(body, person ? { ...look, person } : look);
    this.rig.group.name = id;
    this.rig.group.visible = false;
    parent.add(this.rig.group);
  }

  get used() {
    return Boolean(this.walker);
  }
  put(path: readonly Vec3[], crowd: Crowd, i: number) {
    const w = crowd.people[i]!;
    this.walker = w;
    this.path = path;
    this.who = crowd.who;
    this.place = i;
    this.along = w.at;
    this.lat = this.latGoal = w.lat;
    this.edge = crowd.aside;
    this.hit = -1;
    this.aside = this.pushX = this.pushZ = 0;
    this.actTime = i * 0.7;
    this.act = undefined;
    this.stand();
    this.rig.group.rotation.y = this.yaw = this.wanted();
    this.rig.group.visible = true;
  }
  free() {
    this.walker = undefined;
    this.rig.group.visible = false;
  }

  /** People in a group look at each other, the others along the way. */
  private wanted() {
    const { yaw } = beside(this.path, this.along, 0);
    const w = this.walker!;
    if (this.who === 'group')
      return (
        yaw + [Math.PI, Math.PI / 2, 0][this.place]! * (w.lat > 0 ? 1 : -1)
      );
    return w.speed > 0 || (w.speed === 0 && this.who === 'pair' && this.place)
      ? yaw
      : yaw + Math.PI;
  }
  private stand() {
    const p = beside(this.path, this.along, this.lat).at;
    const y = footingAt(p, this.yaw) ?? p[1];
    this.at[0] = p[0] + this.pushX;
    this.at[1] = y;
    this.at[2] = p[2] + this.pushZ;
    this.rig.group.position.set(this.at[0], y, this.at[2]);
  }

  /** "Side please!": to the wall, one behind the other. */
  giveWay() {
    if (this.aside > 0 || !this.walker) return;
    this.aside = 3.4;
    // Along their own wall, one step apart.
    this.latGoal = this.edge;
    if (!this.act) this.play('social.nod', 1.2);
  }
  /** A shoulder: off to the side they go, half round. */
  bump(dx: number, dz: number, side: number) {
    this.hit = 0;
    this.pushVx = dx;
    this.pushVz = dz;
    this.turn = side * 5.5;
    this.play('crowd.ohNo', 1.9);
  }
  private pushVx = 0;
  private pushVz = 0;
  private play(act: ActName, seconds: number) {
    this.act = act;
    this.actTime = 0;
    this.actFor = seconds;
  }

  update(dt: number, you: readonly number[]) {
    const w = this.walker;
    if (!w) return;
    const { motion } = this;
    if (this.hit >= 0) this.hit += dt;
    const stunned = this.hit >= 0;
    const far = Math.abs(this.along - w.at) > ROAM;
    const before = this.along;
    if (this.aside > 0) this.aside -= dt;
    if (!stunned && !far && this.aside <= 0) this.along += w.speed * dt;
    // The second one steps behind the first.
    else if (!stunned && this.aside > 2.4 && this.place)
      this.along += (w.speed < 0 ? 0.9 : -0.9) * dt;
    const lat = this.lat;
    this.lat += (this.latGoal - this.lat) * (1 - Math.exp(-dt * 5));
    // The push runs out by itself.
    const stop = Math.exp(-dt * 6);
    this.pushX += this.pushVx * dt;
    this.pushZ += this.pushVz * dt;
    this.pushVx *= stop;
    this.pushVz *= stop;
    this.turn *= Math.exp(-dt * 4);
    let want = this.wanted();
    const near = Math.hypot(you[0]! - this.at[0], you[2]! - this.at[2]);
    // Every frame: a body that is still being downloaded forgets it.
    this.rig.castShadow = near < SHADE;
    if (stunned && this.hit > 0.5)
      // They look after whoever that was.
      want = Math.atan2(-(you[0]! - this.at[0]), -(you[2]! - this.at[2]));
    this.yaw += this.turn * dt;
    const by = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
    this.yaw += by * (1 - Math.exp(-dt * (stunned ? 3 : 7)));
    this.stand();
    this.rig.group.rotation.y = this.yaw;
    const moved =
      Math.hypot(this.along - before, this.lat - lat) +
      Math.hypot(this.pushVx, this.pushVz) * dt;
    const walks = moved > dt * 0.2;
    motion.state = walks ? 'walk' : 'idle';
    motion.distance = moved;
    motion.dt = dt;
    if (this.act) {
      this.actTime += dt;
      if (this.actTime > this.actFor) this.act = undefined;
    }
    motion.activity = this.who === 'reader' && !stunned ? 'phone' : 'none';
    motion.act =
      this.act ?? (walks || stunned ? undefined : ACTS[this.who][this.place]);
    motion.actTime = this.act ? this.actTime : undefined;
    const seen =
      !motion.act && (stunned || (near < 7 && this.who !== 'reader'));
    this.rig.lookAt = seen
      ? this.eyes.set(you[0]!, you[1]! + 1.5, you[2]!)
      : undefined;
    this.rig.move(motion);
  }
  dispose() {
    this.rig.group.removeFromParent();
    this.rig.dispose();
  }
}

const MOST = 11,
  NEAR = 42,
  LEVEL = 5;

/** The bodies for the places that are near. */
export class Passers {
  readonly all: Passer[] = [];
  private readonly on = new Map<Crowd, Passer[]>();
  private wait = 0;

  constructor(
    parent: Object3D,
    body: 'male' | 'female',
    private readonly path: readonly Vec3[],
    private readonly crowds: readonly Crowd[],
  ) {
    const most = Math.min(
      MOST,
      crowds.reduce((n, c) => n + c.people.length, 0),
    );
    if (typeof document !== 'undefined')
      for (let i = 0; i < most; i += 1) {
        // Shoulders only meet among men or among women.
        const p = new Passer(parent, `passer:${body}:${i}`, body);
        p.rig.minLevel = i < 5 ? 0 : 1;
        this.all.push(p);
      }
  }

  update(dt: number, you: readonly number[]) {
    if ((this.wait -= dt) <= 0) {
      this.wait = 0.25;
      this.share(you);
    }
    for (let i = 0; i < this.all.length; i += 1) this.all[i]!.update(dt, you);
  }

  /** Who stands in the lens is not drawn: one runs past, not through them. */
  clearLens(eye: { x: number; y: number; z: number }) {
    for (const p of this.all)
      if (p.used)
        p.rig.group.visible =
          Math.hypot(p.at[0] - eye.x, p.at[2] - eye.z) > 0.62 ||
          Math.abs(p.at[1] + 1 - eye.y) > 1.2;
  }

  /** The nearest places get people first. */
  private share(you: readonly number[]) {
    const far = (c: Crowd) => {
      const p = beside(this.path, c.at, 0).at;
      return Math.abs(p[1] - you[1]!) > LEVEL
        ? Infinity
        : Math.hypot(p[0] - you[0]!, p[2] - you[2]!);
    };
    for (const [c, people] of this.on)
      if (far(c) > NEAR + 4) {
        for (const p of people) p.free();
        this.on.delete(c);
      }
    const near = this.crowds
      .filter((c) => !this.on.has(c) && far(c) < NEAR)
      .sort((a, b) => far(a) - far(b));
    for (const c of near) {
      const free = this.all.filter((p) => !p.used);
      if (free.length < c.people.length) break;
      const people = c.people.map((_, i) => free[i]!);
      people.forEach((p, i) => p.put(this.path, c, i));
      this.on.set(c, people);
    }
  }

  dispose() {
    for (const p of this.all) p.dispose();
    this.all.length = 0;
    this.on.clear();
  }
}
