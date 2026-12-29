import { expect, test } from '@playwright/test';
import minigames from '../data/minigames.json' with { type: 'json' };
import {
  goToPlace,
  leaveByMenu,
  startNewGame,
  toMenu,
  waitForGame,
} from './helpers';

// Ludo is gone (owner's decision, 24 December 2026): the list of games, the
// table where it was played, and what older versions left in the browser.

test.use({ viewport: { width: 1000, height: 600 } });

const RECORDS = {
  'fast-lahore.keep.mystery.v1': {
    told: true,
    won: {},
    items: [],
    caseId: 'drone',
    cases: { drone: { notes: ['ludo', 'fahad-1'], tries: 1 } },
    diary: [],
  },
  'fast-lahore.keep.world-best.v1': { ludo: 3 },
};

test('no ludo in the list, carrom at its table, old records still load', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.addInitScript((records) => {
    for (const [key, value] of Object.entries(records))
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify(value));
  }, RECORDS);
  await startNewGame(page);
  await goToPlace(page, 'space:A-G-STUDENTCENTRE');

  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await expect(phone.getByTestId('game-carrom')).toBeVisible();
  await expect(phone.locator('[data-testid^="game-"]')).toHaveCount(
    minigames.games.length,
  );
  await expect(phone).not.toContainText(/ludo/i);
  await phone.getByTestId('game-carrom').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/no-ludo-list.png' });

  await phone.getByTestId('phone-home').click();
  await page.getByTestId('open-mystery').click();
  await page.getByTestId('mystery-tab-cases').click();
  const drone = page.getByTestId('case-drone');
  await expect(drone.getByTestId('note-fahad-1')).toContainText('chess');
  await expect(drone.locator('[data-testid^="note-"]')).toHaveCount(1);
  await page.keyboard.press('KeyP');
  await expect(phone).toBeHidden();

  // The second carrom table is where ludo was.
  const focus = page.getByTestId('focus-id');
  let table = [0, 0, 0];
  for (let side = 0; side < 8; side += 1) {
    table = await page.evaluate(async (k) => {
      const from = (path: string) => import(/* @vite-ignore */ path);
      const { gameSpotsHere, physicsRef } = await from(
        '/src/state/minigame-store.ts',
      );
      const { taskData } = await from('/src/state/task-store.ts');
      const spot = gameSpotsHere(taskData().fixtures).filter(
        (s: { id: string }) => s.id === 'carrom',
      )[1];
      const [x, y, z] = spot.position,
        a = spot.yaw + ((k + 0.5) * Math.PI) / 4;
      const { player } = physicsRef.current;
      player.teleport([x + Math.sin(a) * 1.3, y + 0.1, z + Math.cos(a) * 1.3]);
      player.setYaw(a);
      return [x, y, z];
    }, side);
    await page.waitForTimeout(500);
    if ((await focus.textContent()) === 'game:carrom') break;
  }
  await expect(focus).toHaveText('game:carrom');
  await page.screenshot({ path: 'test-results/no-ludo-table.png' });
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('mg-question')).toBeVisible();
  await page.keyboard.press('Digit4');
  await expect(page.getByTestId('minigame-hud')).toHaveAttribute(
    'data-state',
    /^aim/,
    { timeout: 60_000 },
  );
  // The board lies on this table, not on the other one.
  const seat = await page.evaluate(async () => {
    const path = '/src/state/minigame-store.ts';
    const { sessionRef } = await import(/* @vite-ignore */ path);
    return sessionRef.current.inner.chair.root.position.toArray() as number[];
  });
  expect(Math.hypot(seat[0]! - table[0]!, seat[2]! - table[2]!)).toBeLessThan(
    0.1,
  );
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'test-results/no-ludo-carrom.png' });
  await leaveByMenu(page);
  await expect(page.getByTestId('mg-last')).toHaveText('carrom:exited');
  await expect(page.getByTestId('mg-leaks')).toHaveText(
    'bodies 0 colliders 0 objects 0',
  );

  // The save of that visit goes on.
  await page.reload();
  await toMenu(page);
  await page.getByTestId('continue').click();
  await waitForGame(page);
  expect(errors).toEqual([]);
});
