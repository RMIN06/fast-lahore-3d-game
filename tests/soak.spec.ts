import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startNewGame } from './helpers';

// M14 acceptance: no console errors in a 30-minute soak. Runs only with
// `npm run test:soak` (SOAK=1). The game runs at ×4 through a full day while
// the player walks, travels between places, uses a task, plays and leaves
// mini-games, and opens menus. JS heap stays under the 800 MB budget.

const MINUTES = Number(process.env.SOAK_MINUTES ?? 30);
test.use({ viewport: { width: 800, height: 450 } });

const PLACES = [
  'gate:G5',
  'area:lawns-central',
  'space:F-G-CAFE',
  'space:E-G-LIBRARY',
  'space:C-1-CS1',
  'area:futsal',
  'area:highway',
  'space:A-G-CSLAB1',
  'area:basketball',
];

async function goTo(page: Page, target: string) {
  await page.getByLabel('Task target').fill(target);
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
}

test(`soak: ${MINUTES} minutes of play without console errors`, async ({
  page,
}) => {
  test.setTimeout((MINUTES + 10) * 60_000);
  await page.addInitScript(() =>
    localStorage.setItem(
      'fast-lahore.settings.v1',
      JSON.stringify({ graphics: 'low', volume: 0.8, clock: 'fast' }),
    ),
  );
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startNewGame(page);
  await page.mouse.click(400, 260);
  await page.keyboard.press('KeyT');
  await page
    .getByRole('dialog', { name: 'Time panel' })
    .getByRole('button', { name: '×4' })
    .click();
  await page.keyboard.press('KeyT');

  const end = Date.now() + MINUTES * 60_000;
  let round = 0,
    maxHeap = 0;
  while (Date.now() < end) {
    const place = PLACES[round % PLACES.length]!;
    await goTo(page, place);
    // Walk and look around.
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(3000);
    await page.keyboard.up('KeyW');
    await page.keyboard.press('KeyE');
    // At a venue with several games or modes E asks which one.
    if (await page.getByTestId('game-chooser').isVisible())
      await page.keyboard.press('Escape');
    // Every few rounds: a mini-game started and left, the phone and the map.
    if (place === 'area:futsal' || place === 'area:basketball') {
      await page.keyboard.press('KeyP');
      const phone = page.getByRole('dialog', { name: 'Phone' });
      await phone.getByRole('tab', { name: 'Games' }).click();
      const play = phone.getByTestId(
        place === 'area:futsal'
          ? 'play-futsal-quick'
          : 'play-basketball-shootout',
      );
      // The button is only there while the player stands at the venue.
      if (await play.isVisible()) {
        await play.click();
        await page.waitForTimeout(8000);
        await page.keyboard.press('Escape');
        await expect(page.getByTestId('mg-leaks')).toHaveText(
          'bodies 0 colliders 0 objects 0',
        );
      } else await page.keyboard.press('KeyP');
    }
    if (round % 3 === 0) {
      await page.keyboard.press('KeyM');
      await page.waitForTimeout(500);
      await page.keyboard.press('KeyM');
    }
    const heap = await page.evaluate(
      () =>
        (performance as unknown as { memory?: { usedJSHeapSize: number } })
          .memory?.usedJSHeapSize ?? 0,
    );
    maxHeap = Math.max(maxHeap, heap);
    round += 1;
  }
  console.log('M14 soak', {
    minutes: MINUTES,
    rounds: round,
    maxHeapMB: Math.round(maxHeap / 1024 / 1024),
  });
  expect(maxHeap).toBeLessThan(800 * 1024 * 1024);
  expect(errors).toEqual([]);
});
