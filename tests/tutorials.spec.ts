import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { goToPlace, leaveCricket, startNewGame } from './helpers';

// "Watch tutorial": opens with T from the start card, goes on and back with the
// arrows, keeps every key from the game under it, and ends in the game.

test.use({ viewport: { width: 1280, height: 720 } });

async function setup(page: Page) {
  await page.routeWebSocket(/.*/, () => {});
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startNewGame(page);
  await page.addStyleTag({ content: '.dev-overlay { opacity: 0; }' });
  return errors;
}
const start = (page: Page, id: string, mode: string) =>
  page.evaluate(
    async ([game, how]) => {
      const path = '/src/state/minigame-store.ts';
      const { useMiniGameStore } = await import(/* @vite-ignore */ path);
      return useMiniGameStore.getState().start(game, how) as string | undefined;
    },
    [id, mode] as const,
  );
/** Time of the film in this step (s). */
const film = async (page: Page) =>
  Number(await page.getByTestId('tutorial-film').getAttribute('data-t'));

test('from the start card through the film into the game', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = await setup(page);
  expect(await start(page, 'bombfblock', 'boom')).toBeUndefined();
  await expect(page.getByTestId('start-card')).toBeVisible();
  await expect(page.getByTestId('watch-tutorial')).toBeVisible();

  await page.keyboard.press('KeyT');
  const dialog = page.getByRole('dialog', { name: /tutorial/ });
  await expect(dialog).toHaveAttribute('data-step', '1');
  await expect(page.getByTestId('tutorial-film')).toBeVisible();
  await expect.poll(() => film(page)).toBeGreaterThan(0.5);
  // The key of the step is pressed in the film.
  await expect(dialog.locator('.cap[data-down]').first()).toBeAttached();

  // Space holds the picture.
  await page.keyboard.press('Space');
  await expect(dialog).toHaveAttribute('data-paused', 'true');
  await page.waitForTimeout(200);
  const held = await film(page);
  await page.waitForTimeout(500);
  expect(await film(page)).toBe(held);
  await page.keyboard.press('Space');
  await expect(dialog).toHaveAttribute('data-paused', 'false');

  await page.keyboard.press('ArrowRight');
  await expect(dialog).toHaveAttribute('data-step', '2');
  await page.keyboard.press('ArrowLeft');
  await expect(dialog).toHaveAttribute('data-step', '1');
  // Keys of the game and its card do nothing here.
  for (const key of ['KeyE', 'KeyP', 'KeyM', 'Digit1'])
    await page.keyboard.press(key);
  await page.waitForTimeout(300);
  await expect(page.getByTestId('start-card')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Phone' })).toBeHidden();

  // Esc goes back to the card, not out of the game.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('start-card')).toBeVisible();

  await page.keyboard.press('KeyT');
  // Its steps are fetched again: a key before the film runs does nothing.
  await expect(dialog).toHaveAttribute('data-step', '1');
  await expect.poll(() => film(page)).toBeGreaterThan(0.1);
  for (let step = 2; step <= 5; step += 1) {
    await page.keyboard.press('ArrowRight');
    await expect(dialog).toHaveAttribute('data-step', String(step));
    await page.waitForTimeout(350);
  }
  await page.keyboard.press('ArrowRight');
  await expect(dialog).toHaveAttribute('data-step', '5');
  await expect(page.getByTestId('tutorial-done')).toContainText('play');
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('start-card')).toBeHidden();
  await expect(page.getByTestId('goal-line')).toContainText('Find', {
    timeout: 20_000,
  });

  // The Esc menu of the game has it too.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('game-esc')).toBeVisible();
  await page.keyboard.press('KeyT');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('game-esc')).toBeVisible();
  expect(errors).toEqual([]);
});

for (const [what, own, games] of [
  [
    'sports',
    true,
    [
      ['area:cricket-ground', 'cricket', 'match'],
      ['area:futsal', 'futsal', '3v3'],
      ['area:basketball', 'basketball', 'duel'],
      ['area:badminton', 'badminton', 'quick'],
      ['space:C-B1-TABLETENNIS', 'tabletennis', 'quick'],
    ],
  ],
  [
    'table games and the library',
    false,
    [
      ['space:A-G-STUDENTCENTRE', 'chess', 'easy'],
      ['space:A-G-STUDENTCENTRE', 'carrom', 'ask'],
      ['space:F-G-CAFE', 'chairush', 'ask'],
      ['space:E-G-LIBRARY', 'bookhunt', 'timed'],
      ['area:bike-parking', 'streetcricket', 'ask'],
    ],
  ],
] as const)
  test(`${what} show their keys before they start`, async ({ page }) => {
    test.setTimeout(300_000);
    const errors = await setup(page);
    for (const [place, id, mode] of games)
      await test.step(`${id} ${mode}`, async () => {
        await goToPlace(page, place);
        expect(await start(page, id, mode)).toBeUndefined();
        const keys = page.locator(own ? '.ground__keys' : '.start-card__keys');
        // Slow when other programs keep the computer busy.
        await expect(keys).toBeVisible({ timeout: 60_000 });
        await page.waitForTimeout(own ? 700 : 1200);
        await page.screenshot({ path: `test-results/keys-before-${id}.png` });
        const box = (await keys.boundingBox())!;
        // Every line can be read without scrolling.
        expect(
          await keys.evaluate((el) => el.scrollHeight - el.clientHeight),
        ).toBeLessThanOrEqual(1);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(720);
        if (own) {
          // Nothing lies on the names of the others below.
          const foes = (await page.locator('.ground__foes h3').boundingBox())!;
          expect(box.y + box.height).toBeLessThanOrEqual(foes.y);
        }
        await page.keyboard.press('Escape');
        // Some sports pause first, others are left at once.
        const out = page.getByTestId('mg-last').getByText(`${id}:exited`);
        const asked = page.getByRole('button', { name: 'Leave match' });
        await expect(asked.or(out).first()).toBeAttached({ timeout: 20_000 });
        if (await asked.isVisible()) await leaveCricket(page);
        await expect(page.getByTestId('mg-last')).toHaveText(`${id}:exited`);
        await page
          .getByTestId('mg-result')
          .getByRole('button', { name: 'Close' })
          .click();
      });
    expect(errors).toEqual([]);
  });
