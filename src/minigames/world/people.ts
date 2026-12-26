import { CharacterRig } from '../../world/character-mesh';
import type { PersonId } from '../../realism/people';
import type { ActName } from '../../realism/acts';
import type { MotionInput } from '../../realism/people-motion';
import { DEFAULT_AVATAR } from '../../systems/save';
import type { Object3D } from 'three';
import { footingAt } from '../../world/footing';
import type { Vec3 } from '../types';
import { pointAlong, wayLength } from './routes';

/** Somebody who stands, turns and walks for a game. All people are invented. */
export class Somebody {
  readonly rig: CharacterRig;
  private readonly motion: MotionInput = { state: 'idle', distance: 0, dt: 0 };
  private way?: readonly Vec3[] | undefined;
  private long = 0;
  private gone = 0;
  private pace = 1.4;
  private acting = 0;
  /** Turns towards this (yaw) while standing. */
  private want: number;
  /** What they do while standing (src/realism/acts). */
  doing?: ActName | undefined;

  constructor(
    parent: Object3D,
    person: PersonId,
    color: string,
    at: Vec3,
    yaw = 0,
  ) {
    this.rig = new CharacterRig(
      person.startsWith('student_f') ? 'female' : 'male',
      { ...DEFAULT_AVATAR, person, outfitColor: color },
    );
    this.want = yaw;
    this.stand(at, yaw);
    this.rig.group.rotation.y = yaw;
    parent.add(this.rig.group);
  }
  get at(): Vec3 {
    const { x, y, z } = this.rig.group.position;
    return [x, y, z];
  }
  get walking() {
    return Boolean(this.way);
  }
  /** One act (docs/ACTS.md), once. */
  act(name: ActName) {
    this.motion.act = name;
    this.acting = 1.2;
  }
  face(target: readonly number[]) {
    const { x, z } = this.rig.group.position;
    this.want = Math.atan2(-(target[0]! - x), -(target[2]! - z));
  }
  goto(way: readonly Vec3[] | undefined, pace = 1.4) {
    this.way = way;
    this.pace = pace;
    this.gone = 0;
    this.long = way ? wayLength(way) : 0;
  }
  put(at: Vec3) {
    this.way = undefined;
    this.stand(at, this.want);
  }
  /** Outdoors on the ground, not on the walking map above it. */
  private stand(at: Readonly<Vec3>, yaw: number) {
    this.rig.group.position.set(at[0], footingAt(at, yaw) ?? at[1], at[2]);
  }
  update(dt: number) {
    const { group } = this.rig;
    let moved = 0;
    if (this.way) {
      const before = this.gone;
      this.gone = Math.min(this.long, this.gone + this.pace * dt);
      moved = this.gone - before;
      const { at, yaw } = pointAlong(this.way, this.gone);
      this.stand(at, yaw);
      this.want = yaw;
      if (this.gone >= this.long) this.way = undefined;
    }
    const turn = Math.atan2(
      Math.sin(this.want - group.rotation.y),
      Math.cos(this.want - group.rotation.y),
    );
    group.rotation.y += turn * Math.min(1, dt * 6);
    const m = this.motion;
    m.state = moved > 0 ? (this.pace > 2.6 ? 'run' : 'walk') : 'idle';
    m.distance = moved;
    m.dt = dt;
    if (this.acting > 0) this.acting -= dt;
    else m.act = moved > 0 ? undefined : this.doing;
    this.rig.move(m);
  }
  dispose() {
    this.rig.group.removeFromParent();
    this.rig.dispose();
  }
}
