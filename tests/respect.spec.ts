import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { goToPlace, startNewGame } from './helpers';

// Prayer places: men and women each pray on their own mats. At a mat of the
// others a short note names the right place, and nobody is seated there.

test.use({ viewport: { width: 800, height: 450 } });

/** Ids of the first mats of a room, as the game has them. */
const mats = (page: Page, spaceId: string) =>
  page.evaluate(async (id) => {
    const path = '/src/state/task-store.ts';
    const { taskData } = (await import(/* @vite-ignore */ path)) as {
      taskData: () => {
        fixtures: { id: string; kind: string; spaceId?: string }[];
      };
    };
    return taskData()
      .fixtures.filter((f) => f.kind === 'prayer' && f.spaceId === id)
      .map((f) => f.id);
  }, spaceId);

/** Stands before a free mat of the room and presses E. */
async function use(page: Page, spaceId: string) {
  const ids = await mats(page, spaceId);
  expect(ids.length).toBeGreaterThan(0);
  await expect(async () => {
    for (const id of ids) {
      await goToPlace(page, `fixture:${id}`);
      const focus = await page.getByTestId('focus-id').textContent();
      if (focus?.startsWith('prayer:') || ids.includes(focus ?? '')) return;
    }
    throw new Error('No free mat in front of the player');
  }).toPass({ timeout: 30_000 });
  await page.keyboard.press('KeyE');
}

for (const [body, own, other, note] of [
  ['Male', 'F-2-BOYSPRAYER', 'F-2-GIRLSPRAYER', /for the girls.*Boys Prayer/],
  ['Female', 'F-2-GIRLSPRAYER', 'F-2-BOYSPRAYER', /men’s rows.*Girls Prayer/],
] as const)
  test(`${body}: the own prayer place is used, the other one is pointed away from`, async ({
    page,
  }) => {
    test.setTimeout(150_000);
    await startNewGame(page, { body });
    await use(page, other);
    await expect(page.getByTestId('task-notice')).toContainText(note);
    await expect(page.getByTestId('seated-id')).toBeHidden();
    await page.screenshot({ path: `reference/out/respect-${body}.png` });
    await use(page, own);
    await expect(page.getByTestId('seated-id')).toBeVisible();
    await page.keyboard.press('KeyE');
    await expect(page.getByTestId('seated-id')).toBeHidden();
  });
