import { expect, test } from 'vitest';
import { PRESETS, presetOf } from './presets';
import { ACTIVE_CAP } from './npc-sim';

test('presets scale cost down from High to Low; Low has no shadows', () => {
  expect(presetOf('low').shadows).toBe(false);
  expect(presetOf('medium').shadows).toBe(true);
  for (const key of [
    'dprMax',
    'shadowMapSize',
    'npcCap',
    'viewDistance',
  ] as const) {
    expect(PRESETS.low[key]).toBeLessThan(PRESETS.medium[key]);
    expect(PRESETS.medium[key]).toBeLessThan(PRESETS.high[key]);
  }
  // Never more NPCs drawn than crowd agents.
  expect(PRESETS.high.npcCap).toBeLessThanOrEqual(ACTIVE_CAP);
});
