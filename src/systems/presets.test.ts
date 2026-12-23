import { expect, test } from 'vitest';
import { presetOf, setAutomaticStep } from './presets';
import { STEPS } from './quality';
import { ACTIVE_CAP } from './npc-sim';

test('Low, Medium and High grow in cost; Automatic follows the measured step', () => {
  const [low, medium, high] = (['low', 'medium', 'high'] as const).map(
    presetOf,
  );
  for (const key of [
    'scale',
    'shadowMapSize',
    'npcCap',
    'viewDistance',
  ] as const) {
    expect(low![key]).toBeLessThan(medium![key]);
    expect(medium![key]).toBeLessThan(high![key]);
  }
  // The cheapest automatic step still runs without shadows for very weak chips.
  expect(STEPS[0]!.shadows).toBe(false);
  setAutomaticStep(6);
  expect(presetOf('auto')).toBe(STEPS[6]);
  // Never more NPCs drawn than crowd agents.
  expect(STEPS.at(-1)!.npcCap).toBeLessThanOrEqual(ACTIVE_CAP);
});
