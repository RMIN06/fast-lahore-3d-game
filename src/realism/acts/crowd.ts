import type { ActRecord, ActSpec } from './types';

const stand = (clip: string, loop = false, fade = 0.25): ActSpec => ({
  clip,
  posture: 'stand',
  loop,
  fade,
});
const sit = (clip: string, loop = false): ActSpec => ({
  clip,
  posture: 'sit',
  loop,
  fade: 0.3,
});

/**
 * Acts of the pack `crowd` (art/acts_crowd.py): people who watch a game. Only the
 * small games use them (src/minigames/sports/watchers.ts), no picker chooses them.
 */
export const CROWD_ACTS: ActRecord<'crowd'> = {
  'crowd.applaud': stand('Applaud', true),
  'crowd.cheer': stand('Cheer'),
  'crowd.ohNo': stand('OhNo'),
  'crowd.sitApplaud': sit('SitApplaud', true),
  'crowd.sitCheer': sit('SitCheer'),
  'crowd.sitOhNo': sit('SitOhNo'),
};
