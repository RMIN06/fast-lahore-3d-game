import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  goToPlace,
  leaveCricket,
  startBasketball,
  startNewGame,
} from './helpers';

// The best result of a sport is kept in this browser and shown on its card.

const kept = (page: Page) =>
  page.evaluate(() => localStorage.getItem('fast-lahore.keep.sport-best.v1'));

async function openFreeThrows(page: Page) {
  await goToPlace(page, 'area:basketball');
  await page.waitForTimeout(700);
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await phone.getByTestId('play-basketball-freethrows').click();
  await page.getByTestId('set-level-0').click();
  await page.getByTestId('set-shots-0').click();
  await startBasketball(page);
}

/** Throws all balls in the page itself, so that every one is held as long. */
const throwAll = (page: Page, seconds: number) =>
  page.evaluate(async (seconds) => {
    const path = '/src/state/minigame-store.ts';
    const { sessionRef } = await import(/* @vite-ignore */ path);
    const canvas = document.querySelector('canvas')!;
    const mouse = (type: string) =>
      canvas.dispatchEvent(new MouseEvent(type, { button: 0, bubbles: true }));
    const wait = (s: number) => new Promise((r) => setTimeout(r, s * 1000));
    const end = performance.now() + 100_000;
    while (sessionRef.current && performance.now() < end) {
      if (sessionRef.current.seen?.ready) {
        await wait(0.5);
        mouse('mousedown');
        await wait(seconds);
        mouse('mouseup');
      }
      await wait(0.1);
    }
  }, seconds);

/** Long enough for the ring, and far too short for it. */
const GOOD = 0.78,
  SHORT = 0.1;

test('free throws: the best is kept, a worse round and a left one change nothing', async ({
  page,
}) => {
  test.setTimeout(400_000);
  await page.routeWebSocket(/.*/, () => {});
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.setViewportSize({ width: 1366, height: 768 });
  await startNewGame(page);
  const card = page.getByTestId('mg-result'),
    best = page.getByTestId('mg-best');

  await openFreeThrows(page);
  await throwAll(page, GOOD);
  await expect(card).toContainText(/[1-5] of 5 free throws/);
  const made = /(\d) of 5/.exec(await card.innerText())![0];
  await expect(best).toHaveText(`New best! ${made}`);
  await expect(card).not.toContainText('kept');
  await page.screenshot({ path: 'test-results/best-scores-new.png' });
  const first = await kept(page);
  expect(first).toContain(made);

  await openFreeThrows(page);
  await throwAll(page, SHORT);
  await expect(card).toContainText('0 of 5 free throws');
  await expect(best).toHaveText(`Your best so far: ${made}`);
  await page.screenshot({ path: 'test-results/best-scores-kept.png' });

  await openFreeThrows(page);
  await page.keyboard.press('Escape');
  await leaveCricket(page);
  await expect(card).toContainText('You left the game.');
  await expect(best).toBeHidden();
  expect(await kept(page)).toBe(first);

  // Another visit.
  await page.reload();
  await startNewGame(page);
  await openFreeThrows(page);
  await throwAll(page, SHORT);
  await expect(best).toHaveText(`Your best so far: ${made}`);
  expect(await kept(page)).toBe(first);
  expect(errors).toEqual([]);
});
