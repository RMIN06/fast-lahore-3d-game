import type { ActRecord } from '../../src/realism/acts/types';

// The pack of art/acts_example.py, for tests and the people viewer. Not part of the game.

export const EXAMPLE_URL = '/tests/fixtures/acts-example.glb';
export const EXAMPLE_ACTS: ActRecord<'example'> = {
  'example.wave': { clip: 'Wave', posture: 'stand', loop: false },
  'example.shake': { clip: 'Shake', posture: 'stand', loop: false, fade: 0.2 },
  'example.glass': {
    clip: 'SitGlass',
    posture: 'sit',
    loop: true,
    held: { thing: 'example.glass', hand: 'r', from: 1, until: 4 },
  },
};
/** A glass of tea, as good as a box can be one. */
export const EXAMPLE_BOXES: Record<
  string,
  { size: [number, number, number]; color: string }
> = { 'example.glass': { size: [0.055, 0.12, 0.055], color: '#a8602c' } };
