import { expect, test } from 'vitest';
import { presetOf, setAutomaticStep } from './presets';
import { STEPS } from './quality';
import { ACTIVE_CAP } from './npc-sim';

test('Low, Medium and High grow in cost; Automatic follows the measured step', () => {
  const [low, medium, high] = (['low', 'medium', 'high'] as const).map(
    (graphics) => presetOf({ graphics }),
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
  expect(presetOf({ graphics: 'auto' })).toBe(STEPS[6]);
  // Never more NPCs drawn than crowd agents.
  expect(STEPS.at(-1)!.npcCap).toBeLessThanOrEqual(ACTIVE_CAP);
});

test('one detail can be set apart, and the same choice gives the same object', () => {
  const choice = () =>
    presetOf({
      graphics: 'high',
      detail: { shadows: 'smooth', plants: 'low' },
    });
  const p = choice();
  expect(p.shadows).toBe(false);
  expect(p.plants).toBe(STEPS[1]!.plants);
  expect(p.scale).toBe(STEPS[5]!.scale);
  expect(p.npcCap).toBe(STEPS[5]!.npcCap);
  expect(choice()).toBe(p);
  expect(presetOf({ graphics: 'high', detail: {} })).toBe(STEPS[5]);
});
