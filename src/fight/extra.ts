import type { Object3D } from 'three';
import type { MotionInput } from '../realism/people-motion';
import { SKIN_TONES } from '../systems/save';
import { CharacterRig } from '../world/character-mesh';
import { EXTRA } from './fight';
import type { Mover } from './mover';

/** What one sees of somebody in a fight. */
export type Seen = Pick<
  Mover,
  'x' | 'y' | 'z' | 'yaw' | 'state' | 'moved' | 'act' | 'actTime'
>;

/** The body of the guard who is on no plan of the day; made when he comes. */
export class ExtraGuard {
  private rig: CharacterRig | undefined;
  private readonly motion: MotionInput = { state: 'idle', distance: 0, dt: 0 };

  constructor(private readonly root: Object3D) {}

  show(g: Seen, dt: number): void {
    const { motion } = this;
    const rig = (this.rig ??= new CharacterRig('male', {
      skinTone: SKIN_TONES[2]!,
      hair: 'short',
      outfitColor: '#27324a',
      person: 'guard',
    }));
    if (rig.group.parent !== this.root) {
      rig.group.name = EXTRA;
      this.root.add(rig.group);
    }
    rig.group.position.set(g.x, g.y, g.z);
    rig.group.rotation.y = g.yaw;
    motion.state = g.state;
    motion.distance = g.moved;
    motion.dt = dt;
    motion.act = g.act;
    motion.actTime = g.actTime;
    rig.move(motion);
  }
  hide(): void {
    if (!this.rig) return;
    this.rig.group.removeFromParent();
    this.rig.dispose();
    this.rig = undefined;
  }
}
