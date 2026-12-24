import type { ActRecord } from './types';

/**
 * Acts of the pack `social` (art/acts_social.py): greetings, laughter, talking with
 * the hands. Owned by the branch of that pack. The seconds of `meet` are those of
 * the clips; `at` is where the palm lies on a hand or a shoulder.
 */
export const SOCIAL_ACTS: ActRecord<'social'> = {
  // ---- greeting ----
  'social.waveNear': { clip: 'WaveNear', posture: 'stand', loop: false },
  'social.waveFar': { clip: 'WaveFar', posture: 'stand', loop: false },
  'social.heart': { clip: 'Heart', posture: 'stand', loop: false },
  'social.nod': { clip: 'Nod', posture: 'stand', loop: false, fade: 0.3 },
  'social.shake': {
    clip: 'Shake',
    posture: 'stand',
    loop: false,
    meet: [
      {
        hand: 'r',
        to: 'middle',
        from: 0.9,
        until: 2.04,
        height: 1.02,
        beat: { hz: 2.7, by: 0.024, from: 0.95, until: 2 },
      },
    ],
  },
  // The left hand closes over the hand of the other one.
  'social.shakeWarm': {
    clip: 'ShakeWarm',
    posture: 'stand',
    loop: false,
    meet: [
      {
        hand: 'r',
        to: 'middle',
        from: 0.94,
        until: 2.96,
        height: 1.02,
        beat: { hz: 2.1, by: 0.022, from: 1.05, until: 2.75 },
      },
      {
        hand: 'l',
        to: 'middle',
        from: 1.4,
        until: 2.73,
        height: 1.02,
        at: [-0.058, 0.012, -0.045],
        beat: { hz: 2.1, by: 0.022, from: 1.05, until: 2.75 },
      },
    ],
  },
  // Young friends: hands clap together, half a step in, a pat on the shoulder.
  'social.clap': {
    clip: 'Clap',
    posture: 'stand',
    loop: false,
    fade: 0.3,
    meet: [
      { hand: 'r', to: 'middle', from: 0.78, until: 2.38, height: 1.18 },
      {
        hand: 'l',
        to: 'shoulder',
        from: 1.43,
        until: 2.14,
        at: [-0.08, -0.02, -0.01],
        beat: { hz: 1.6, by: 0.04, from: 1.5, until: 2.05, pat: true },
      },
    ],
  },
  // ---- laughing ----
  'social.giggle': { clip: 'Giggle', posture: 'stand', loop: false },
  'social.belly': {
    clip: 'Belly',
    posture: 'stand',
    loop: false,
    meet: [{ hand: 'r', to: 'belly', from: 1.1, until: 3.1 }],
  },
  'social.laughHand': { clip: 'LaughHand', posture: 'stand', loop: false },
  'social.slap': {
    clip: 'Slap',
    posture: 'stand',
    loop: false,
    meet: [
      {
        hand: 'r',
        to: 'shoulder',
        from: 0.99,
        until: 1.75,
        at: [0.03, 0.055, 0.03],
        beat: { hz: 1.3, by: 0.1, from: 1.02, until: 1.7, pat: true },
      },
    ],
  },
  'social.sitLaugh': { clip: 'SitLaugh', posture: 'sit', loop: false },
  // ---- talking in a group ----
  'social.explain': {
    clip: 'Explain',
    posture: 'stand',
    loop: true,
    fade: 0.6,
    talk: true,
  },
  'social.explainOne': {
    clip: 'ExplainOne',
    posture: 'stand',
    loop: true,
    fade: 0.6,
    talk: true,
  },
  'social.point': { clip: 'Point', posture: 'stand', loop: false, talk: true },
  'social.listen': {
    clip: 'Listen',
    posture: 'stand',
    loop: true,
    fade: 0.8,
    meet: [
      { hand: 'l', to: 'belly', from: 0, until: 60 },
      { hand: 'r', to: 'belly', from: 0, until: 60 },
    ],
  },
  'social.folded': {
    clip: 'Folded',
    posture: 'stand',
    loop: true,
    fade: 0.9,
  },
};
