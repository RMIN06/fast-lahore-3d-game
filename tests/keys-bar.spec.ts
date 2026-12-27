import { expect, test } from '@playwright/test';
import { startNewGame } from './helpers';

// The controls of a small game (src/ui/KeysBar.tsx): a sign with keycaps that
// light up with the real keys, and folds. One game stands for all of them.

test.use({ viewport: { width: 1280, height: 720 } });

test('the keys of a game: they light up, fold and come back', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startNewGame(page);
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await phone.getByTestId('play-ghostrace-gate5-f').click();
  const card = page
    .getByTestId('start-card')
    .or(page.getByTestId('world-brief'));
  await expect(card).toBeVisible({ timeout: 30_000 });
  const bar = page.getByTestId('keys-bar');
  // The card says the keys itself.
  await expect(bar).toHaveCount(0);
  await page.keyboard.press('KeyE');
  await expect(card).toBeHidden();
  await expect(bar).toBeVisible();
  // At the right edge, in the lower half; the sentence stays for screen readers.
  const box = (await bar.boundingBox())!;
  expect(box.y).toBeGreaterThan(360);
  expect(box.x).toBeGreaterThan(900);
  await expect(page.getByTestId('minigame-hud')).toContainText('Shift: run');

  const shift = bar.locator('[data-codes~="ShiftLeft"]');
  await page.keyboard.down('ShiftLeft');
  await expect(shift).toHaveAttribute('data-down', '');
  await page.keyboard.up('ShiftLeft');
  await expect(shift).not.toHaveAttribute('data-down', '');

  // The arrows walk too.
  const w = bar.locator('[data-codes~="KeyW"]').first();
  await page.keyboard.down('ArrowUp');
  await expect(w).toHaveAttribute('data-down', '');
  await page.keyboard.up('ArrowUp');
  await expect(w).not.toHaveAttribute('data-down', '');

  await page.keyboard.press('Slash');
  await expect(bar).toHaveClass(/is-slim/);
  await page.keyboard.press('Slash');
  await expect(bar).not.toHaveClass(/is-slim/);
  // Used three times: small. After a while the words go by themselves.
  await expect(bar.locator('[data-codes~="Space"]')).toBeVisible({
    timeout: 15_000,
  });
  for (let i = 0; i < 3; i += 1) await page.keyboard.press('Space');
  await expect(bar.locator('li.is-known')).toHaveCount(1);
  await expect(bar).toHaveClass(/is-slim/, { timeout: 20_000 });

  // Esc: the card or the way out has the keys, the bar goes.
  await page.keyboard.press('Escape');
  await expect(bar).toHaveCount(0);
  // It has no start card, but its menu tells the keys.
  await expect(
    page.getByTestId('game-esc').locator('.start-card__keys'),
  ).toContainText('Shift');
  expect(errors).toEqual([]);
});
