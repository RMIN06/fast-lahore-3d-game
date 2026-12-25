import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { leaveCricket, startFutsal, startNewGame } from './helpers';

// M14 acceptance: no console errors in a 30-minute soak. Runs only with
// `npm run test:soak` (SOAK=1). The game runs at ×4 through a full day while
// the player walks, travels between places, uses a task, plays and leaves
// mini-games, and opens menus. JS heap stays under the 800 MB budget.

const MINUTES = Number(process.env.SOAK_MINUTES ?? 30);
// A step that hangs says so at once, not when the half hour is over.
test.use({ viewport: { width: 800, height: 450 }, actionTimeout: 30_000 });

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

/** Out of a game with Esc; nothing of it may stay behind. */
async function leave(page: Page) {
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('mg-id')).toHaveText('none');
  await expect(page.getByTestId('mg-leaks')).toHaveText(
    'bodies 0 colliders 0 objects 0',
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
    games = 0,
    maxHeap = 0;
  while (Date.now() < end) {
    const place = PLACES[round % PLACES.length]!;
    await goTo(page, place);
    // Walk and look around.
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(3000);
    await page.keyboard.up('KeyW');
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(1000); // a game may have to load first
    // At a venue with several games or modes E asks which one.
    const chooser = page.getByTestId('game-chooser');
    if (await chooser.isVisible()) {
      await page.keyboard.press('Escape');
      await expect(chooser).toBeHidden(); // a key in the same frame is dropped
    }
    // In the lab E starts the puzzle at once.
    if ((await page.getByTestId('mg-id').textContent()) !== 'none') {
      await page.waitForTimeout(3000);
      await leave(page);
      games += 1;
    }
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
        if (place === 'area:futsal') {
          await startFutsal(page);
          await page.waitForTimeout(8000);
          await page.keyboard.press('Escape');
          await leaveCricket(page);
        } else {
          await page.waitForTimeout(8000);
          await leave(page);
        }
        games += 1;
      } else await page.keyboard.press('KeyP');
    }
    if (round % 3 === 0) {
      const map = page.getByRole('dialog', { name: 'Campus map overlay' });
      await page.keyboard.press('KeyM');
      await expect(map).toBeVisible();
      await page.waitForTimeout(500);
      await page.keyboard.press('KeyM');
      await expect(map).toBeHidden();
    }
    const heap = await page.evaluate(
      () =>
        (performance as unknown as { memory?: { usedJSHeapSize: number } })
          .memory?.usedJSHeapSize ?? 0,
    );
    maxHeap = Math.max(maxHeap, heap);
    round += 1;
    // Known after two tours of the campus, not only at the end.
    if (round === PLACES.length * 2) expect(games).toBeGreaterThan(0);
  }
  console.log('M14 soak', {
    minutes: MINUTES,
    rounds: round,
    games,
    maxHeapMB: Math.round(maxHeap / 1024 / 1024),
  });
  expect(games).toBeGreaterThan(0);
  expect(maxHeap).toBeLessThan(800 * 1024 * 1024);
  expect(errors).toEqual([]);
});
