import { expect, test } from '@playwright/test';
import { startNewGame, teleport } from './helpers';

// Everybody walks at a pace of their own, and those who pray stay on their mats.

const setTime = async (page: import('@playwright/test').Page, time: string) => {
  await page.keyboard.press('KeyT');
  const panel = page.getByRole('dialog', { name: 'Time panel' });
  await panel.getByRole('combobox', { name: 'Day' }).selectOption('Mon');
  await panel.getByLabel('Time', { exact: true }).fill(time);
  await panel.getByRole('button', { name: 'Set time' }).click();
  await page.keyboard.press('KeyT');
};

test('people walk at different speeds, all of them believable', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await startNewGame(page);
  await expect(page.getByTestId('npc-status')).toHaveText('ready', {
    timeout: 60_000,
  });
  await setTime(page, '08:22');
  await teleport(page, 'gate:origin');
  const speeds = await page.evaluate(async () => {
    type Spot = { at: readonly [number, number, number]; t: number };
    const last = new Map<string, Spot>();
    const seen = new Map<string, number[]>();
    for (let i = 0; i < 60; i += 1) {
      await new Promise((done) => setTimeout(done, 400));
      const t = performance.now() / 1000;
      for (const { id, state, position } of window.__acts!.people()) {
        const before = last.get(id);
        if (state === 'walk' && before) {
          const way = Math.hypot(
            position[0] - before.at[0],
            position[2] - before.at[2],
          );
          seen.set(id, [...(seen.get(id) ?? []), way / (t - before.t)]);
        }
        last.set(id, { at: [...position], t });
      }
    }
    return [...seen.values()]
      .filter((all) => all.length > 7)
      .map((all) => all.sort((a, b) => a - b)[Math.floor(all.length / 2)]!);
  });
  expect(speeds.length).toBeGreaterThan(3);
  expect(Math.max(...speeds)).toBeGreaterThan(Math.min(...speeds) * 1.05);
  for (const speed of speeds) expect(speed).toBeLessThan(3.2);
  expect(errors).toEqual([]);
});
