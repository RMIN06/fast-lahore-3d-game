import { expect, test } from 'vitest';
import { controlsTable } from './release-helpers';

test('controls help comes from the input map (every binding, readable keys)', () => {
  const explore = controlsTable('explore');
  const row = (action: string) =>
    explore.find((r) => r.action.startsWith(action))?.keys;
  expect(row('Move forward')).toBe('W');
  expect(row('Sprint')).toBe('Shift');
  expect(row('Use')).toBe('E');
  expect(row('Pause')).toBe('Esc');
  const minigame = controlsTable('minigame');
  expect(minigame.find((r) => r.action.startsWith('Kick'))?.keys).toBe(
    'Left mouse',
  );
  expect(minigame.find((r) => r.action === 'Pass')?.keys).toBe('Right mouse');
});
