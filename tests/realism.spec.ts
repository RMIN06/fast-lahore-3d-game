import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startNewGame, teleport } from './helpers';

// M13: the realism pass (generated facade and ground materials, entrance
// signs, notice boards, lawn trees) keeps the budget, and placeholders still
// show in the debug view.

test.use({ viewport: { width: 960, height: 540 } });

const count = async (page: Page, id: string) =>
  Number(await page.getByTestId(id).textContent());

test('realism pass: textured blocks and ground, signs, trees; budget holds', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startNewGame(page);
  await page.getByRole('checkbox', { name: 'Labels' }).uncheck();
  const hide = {
    style: '.dev-overlay, header, .hud-clock { visibility: hidden; }',
  };
  const canvas = page.locator('canvas');

  // Department spawn (outside C block) in third person, at noon.
  await page.keyboard.press('KeyV');
  await page.waitForTimeout(2500);
  const flagged = await canvas.screenshot(hide);
  // Release look: real materials instead of confidence colours.
  await page.getByRole('checkbox', { name: 'Confidence colors' }).uncheck();
  await expect
    .poll(async () => (await canvas.screenshot(hide)).equals(flagged), {
      timeout: 20_000,
    })
    .toBe(false);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/m13-department.png' });
  expect(await count(page, 'draw-calls')).toBeLessThanOrEqual(400);
  expect(await count(page, 'triangles')).toBeLessThanOrEqual(1_500_000);

  // Overview from above (free camera): every block, the lawns and trees.
  await page.getByRole('checkbox', { name: 'Free camera (orbit)' }).check();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'test-results/m13-overview.png' });
  const calls = await count(page, 'draw-calls');
  const triangles = await count(page, 'triangles');
  expect(calls).toBeLessThanOrEqual(400);
  expect(triangles).toBeLessThanOrEqual(1_500_000);
  await page.getByRole('checkbox', { name: 'Free camera (orbit)' }).uncheck();

  // Gate-5 view across the courtyard.
  await teleport(page, 'gate:origin');
  await page.waitForTimeout(2000);
  await page.screenshot({ path: 'test-results/m13-gate5.png' });
  expect(await count(page, 'draw-calls')).toBeLessThanOrEqual(400);
  console.log('M13 overview budget', { calls, triangles });
  expect(errors).toEqual([]);
});
