import { expect, test } from '@playwright/test';
import { startNewGame } from './helpers';

test.use({ viewport: { width: 800, height: 450 } });

test('the campus still loads when the answer for a file never comes', async ({
  page,
}) => {
  test.setTimeout(240_000);
  let asked = 0;
  await page.route(/\/world\/north\.glb/, async (route) => {
    asked += 1;
    // The first request hangs without an error, as on a bad connection.
    if (asked > 1) await route.continue();
  });
  await startNewGame(page);
  await expect(page.locator('.loading-screen')).toHaveCount(0, {
    timeout: 90_000,
  });
  await expect.poll(() => asked, { timeout: 60_000 }).toBeGreaterThan(1);
});
