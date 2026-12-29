import { expect, test } from 'vitest';
import { controlsTable, isKeyOf, keyWays, settling } from './release-helpers';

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

test('the help lists the keys at the wheel, each with what it does there', () => {
  const drive = controlsTable('drive');
  const row = (action: string) => drive.find((r) => r.action === action)?.keys;
  expect(row('Gas')).toBe('W / ↑');
  expect(row('Brake, then reverse')).toBe('S / ↓');
  expect(row('Handbrake (hold)')).toBe('Space');
  expect(row('View from inside or from behind')).toBe('C / V');
  expect(row('Horn')).toBe('H');
  // Plain words everywhere, no name of an action from the code.
  for (const r of drive) expect(r.action).toMatch(/^[A-Z][^A-Z]/);
});

test('with "Arrow keys turn" the help says what Left and Right do', () => {
  const explore = controlsTable('explore', true);
  expect(explore[0]).toEqual({ action: 'Walk', keys: 'W A S D or ↑ ↓' });
  expect(explore[1]).toEqual({ action: 'Turn', keys: '← →' });
  // Aiming and diving keep all four arrows.
  expect(controlsTable('minigame', true)[0]?.keys).toBe('W A S D or arrows');
});

test('the loading screen opens on a calm picture, and in the end on any picture', () => {
  /** When it opens, for frames of these lengths; the last length goes on. */
  const opens = (...frames: number[]) => {
    const calm = settling(0);
    let now = 0;
    for (let i = 0; i < 1000; i += 1) {
      now += frames[Math.min(i, frames.length - 1)]!;
      if (calm(now)) return now;
    }
    return Infinity;
  };
  expect(opens(16)).toBeGreaterThan(450);
  expect(opens(16)).toBeLessThan(500);
  // A long stop, as for a big shader, never shows, however late it comes.
  expect(opens(100, 100, 9000, 16)).toBeGreaterThan(9200);
  expect(opens(100, 100, 9000, 16)).toBeLessThan(9300);
  // Slow computers: never four quick frames, or nothing but stops.
  expect(opens(150)).toBeLessThan(2700);
  expect(opens(1000)).toBeLessThan(16_000);
});

test('a pressed key finds its row', () => {
  expect(keyWays('W A S D or arrows')).toEqual([
    ['W', 'A', 'S', 'D'],
    ['arrows'],
  ]);
  expect(keyWays('Left mouse')).toEqual([['Left mouse']]);
  expect(isKeyOf('W A S D or arrows', 'ArrowUp')).toBe(true);
  expect(isKeyOf('W A S D or arrows', 'KeyD')).toBe(true);
  expect(isKeyOf('Shift', 'ShiftRight')).toBe(true);
  expect(isKeyOf('M', 'KeyP')).toBe(false);
});
