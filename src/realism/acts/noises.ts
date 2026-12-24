import { playSound } from '../../systems/audio-events';
import type { Vec3 } from '../../systems/npc';
import type { PersonMotion } from '../people-motion';
import { actSpec } from './index';
import type { ActName } from './types';

/** Small sounds of an act are heard from this close (m), and never two at once (s). */
const HEARD = 6,
  GAP = 0.22;

/** Plays what the acts of people near the player sound like (`sounds` in their specs). */
export class ActNoises {
  private readonly seen = new WeakMap<
    PersonMotion,
    { act: ActName | undefined; at: number }
  >();
  private quiet = 0;

  /** Every frame, once. */
  tick(dt: number): void {
    this.quiet -= dt;
  }

  /** Every frame for people near the player, after they moved. */
  hear(motion: PersonMotion, position: Vec3, distance: number): void {
    let was = this.seen.get(motion);
    if (!was) {
      was = { act: undefined, at: 0 };
      this.seen.set(motion, was);
    }
    const { act, actAt } = motion;
    const from = was.act === act && was.at <= actAt ? was.at : actAt;
    was.act = act;
    was.at = actAt;
    if (!act || distance > HEARD) return;
    const sounds = actSpec(act)?.sounds;
    if (!sounds) return;
    for (let i = 0; i < sounds.length; i += 1) {
      const { id, at, strength } = sounds[i]!;
      if (at <= from || at > actAt || this.quiet > 0) continue;
      this.quiet = GAP;
      playSound(id, {
        at: [position[0], position[1] + 1, position[2]],
        strength: strength ?? 0.6,
      });
    }
  }
}
