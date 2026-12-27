import type { ActRecord, ActSpec } from './types';

/**
 * Acts of the pack `fight` (art/acts_fight.py). Who plays them tells the time
 * (`actTime`): the seconds are those of src/fight/rules.ts.
 */
const once = (clip: string, fade = 0.07): ActSpec => ({
  clip,
  posture: 'stand',
  loop: false,
  fade,
});
const pose = (clip: string, fade: number): ActSpec => ({
  clip,
  posture: 'stand',
  loop: true,
  fade,
});

export const FIGHT_ACTS: ActRecord<'fight'> = {
  /** Fists up. */
  'fight.ready': pose('Ready', 0.18),
  'fight.jab': once('Jab'),
  'fight.cross': once('Cross'),
  'fight.kick': once('Kick'),
  /** The shoulder goes back: a blow comes. */
  'fight.warn': once('Warn', 0.12),
  'fight.dodgeL': once('DodgeL'),
  'fight.dodgeR': once('DodgeR'),
  'fight.dodgeB': once('DodgeB'),
  'fight.hit': once('Hit', 0.06),
  /** Hit, and one step back. */
  'fight.stagger': once('Stagger', 0.06),
  /** Open hands before the chest: enough. */
  'fight.hands': pose('Hands', 0.25),
  'fight.stepback': once('StepBack', 0.1),
  /** Down on the ground, holding the arm, and up again. */
  'fight.down': once('Down', 0.12),
  /** The guard between the two. */
  'fight.stop': pose('Stop', 0.2),
};
