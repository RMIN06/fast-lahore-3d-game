import { expect, test } from '@playwright/test';
import { toMenu, waitForGame } from './helpers';

test('any colour, a print and an own picture: kept here, seen on the phone, sent nowhere', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const sent: string[] = [];
  page.on('request', (r) => {
    if (r.method() !== 'GET') sent.push(r.url());
  });
  await page.goto('/');
  await toMenu(page);
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByLabel('Roll number *').fill('00L-0000');
  await page.getByLabel('Department *').selectOption('cs');
  await page.getByRole('radio', { name: 'Female', exact: true }).check();
  await page.getByRole('radio', { name: 'Block print' }).check();
  await page.getByRole('button', { name: 'Outfit colour: any colour' }).click();
  const wheel = page.getByRole('slider', {
    name: 'Outfit colour: colour wheel',
  });
  const before = await wheel.getAttribute('aria-valuetext');
  await wheel.focus();
  await page.keyboard.press('ArrowRight');
  await expect(wheel).not.toHaveAttribute('aria-valuetext', before!);
  const colour = await wheel.getAttribute('aria-valuetext');
  await page.getByRole('tab', { name: 'Scarf' }).click();
  await page.getByRole('radio', { name: 'Dots' }).check();
  await page.getByRole('checkbox', { name: 'Sunglasses' }).check();

  const file = page.locator('input[type="file"]');
  await file.setInputFiles('package.json');
  await expect(page.getByRole('alert')).toContainText('JPG, PNG or WebP');
  await file.setInputFiles('public/games/cards/attendance.webp');
  const own = page.getByAltText('Your own picture');
  await expect(own).toBeVisible();
  const size = await own.evaluate((i: HTMLImageElement) => [
    i.naturalWidth,
    i.naturalHeight,
  ]);
  expect(size).toEqual([206, 256]);
  await page.screenshot({ path: 'test-results/wardrobe-card.png' });

  await page.getByRole('button', { name: 'Start' }).click();
  await waitForGame(page);
  const kept = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  expect(kept).toContain(colour!);
  await page.keyboard.press('KeyP');
  await expect(page.getByAltText('You', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/wardrobe-phone.png' });
  expect(sent).toEqual([]);

  // Taken away again: nothing of it stays.
  await page.evaluate(() => location.reload());
  await toMenu(page);
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByAltText('Your own picture')).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      localStorage.getItem('fast-lahore.own-picture.v1'),
    ),
  ).toBeNull();
  expect(errors).toEqual([]);
});
