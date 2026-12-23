import { expect, test } from 'vitest';
import { controlsTable } from './release-helpers';

test('controls help comes from the input map (every binding, readable keys)', () => {
  const explore = controlsTable('explore');
  const row = (action: string) =>
    explore.find((r) => r.action.startsWith(action))?.keys;
  expect(row('Walk')).toBe('W A S D or arrows');
  expect(row('Sprint')).toBe('Shift');
  expect(row('Use')).toBe('E');
  expect(row('Pause')).toBe('Esc');
  const minigame = controlsTable('minigame');
  expect(minigame.find((r) => r.action.startsWith('Kick'))?.keys).toBe(
    'Left mouse',
  );
  expect(minigame.find((r) => r.action === 'Pass')?.keys).toBe('Right mouse');
});

test('with "Arrow keys turn" the help says what Left and Right do', () => {
  const explore = controlsTable('explore', true);
  expect(explore[0]).toEqual({ action: 'Walk', keys: 'W A S D or ↑ ↓' });
  expect(explore[1]).toEqual({ action: 'Turn', keys: '← →' });
  // Aiming and diving keep all four arrows.
  expect(controlsTable('minigame', true)[0]?.keys).toBe('W A S D or arrows');
});
