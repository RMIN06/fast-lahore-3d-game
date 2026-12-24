import type { ActRecord, ActSpec } from './types';

/** Acts of the pack `photo` (art/acts_photo.py). Owned by the branch of that pack. */
const pose = (clip: string, fade = 0.45): ActSpec => ({
  clip,
  posture: 'stand',
  loop: true,
  fade,
});
const once = (clip: string, fade = 0.25): ActSpec => ({
  clip,
  posture: 'stand',
  loop: false,
  fade,
});
/** Highest point of the jumps (s), for the shutter. */
export const JUMP_APEX = 0.74;

export const PHOTO_ACTS: ActRecord<'photo'> = {
  // Standing for the picture.
  'photo.smile': pose('Smile'),
  'photo.folded': pose('Folded'),
  'photo.proud': pose('Proud'),
  'photo.victory': pose('Victory'),
  'photo.victoryL': pose('VictoryL'),
  // Arm round the shoulders of the one on the left or right, 0.5 m away; Up: who is taller.
  'photo.armL': pose('ArmL', 0.6),
  'photo.armLUp': pose('ArmLUp', 0.6),
  'photo.armLDown': pose('ArmLDown', 0.6),
  'photo.armR': pose('ArmR', 0.6),
  'photo.armRUp': pose('ArmRUp', 0.6),
  'photo.armRDown': pose('ArmRDown', 0.6),
  'photo.armBoth': pose('ArmBoth', 0.6),
  'photo.squat': pose('Squat', 0.7),
  'photo.squatVictory': pose('SquatVictory', 0.7),
  'photo.strong': pose('Strong'),
  'photo.thinker': pose('Thinker'),
  'photo.ears': pose('Ears'),
  // A choice of the player for one friend; L is the left hand.
  'photo.thumbs': pose('Thumbs'),
  'photo.heart': pose('Heart'),
  'photo.point': pose('Point'),
  'photo.pointL': pose('PointL'),
  'photo.jump': once('Jump', 0.12),
  'photo.jumpHappy': once('JumpHappy', 0.12),
  // Before and after.
  'photo.call': pose('Call', 0.35),
  'photo.hair': once('Hair'),
  'photo.scarf': once('Scarf'),
  'photo.laugh': once('Laugh'),
  'photo.laughBack': once('LaughBack'),
  'photo.peek': pose('Peek', 0.5),
  'photo.thanks': once('Thanks'),
  // With the phone: taking the picture of others.
  'photo.shoot': {
    ...pose('Shoot'),
    held: {
      thing: 'photo.phone',
      hand: 'r',
      at: [0.02, -0.013, -0.046],
      turn: [-105, -35.4, -17.8],
    },
  },
};
