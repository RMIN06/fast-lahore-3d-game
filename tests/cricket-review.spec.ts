import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startNewGame } from './helpers';

// The review in the real game: three balls on the pads that the umpire gives
// out. One is overturned, one stays because the ball only clips the wickets,
// one is not asked about. The score is read after each.

const text = (page: Page, id: string) => page.getByTestId(id).textContent();

async function batting(page: Page) {
  await page.routeWebSocket(/.*/, () => {});
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startNewGame(page);
  await page.getByRole('checkbox', { name: 'Labels' }).uncheck();
  await page.getByLabel('Task target').fill('area:cricket-ground');
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await page.waitForTimeout(1500);
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await phone.getByTestId('play-cricket-batting').click();
  await page.getByTestId('set-level-0').click();
  await page.getByTestId('set-overs-0').click();
  await page.getByTestId('set-go').click();
  await page.waitForTimeout(600);
  await page.mouse.click(400, 300);
  return errors;
}

/**
 * The next ball is one on the pads that the pictures call `reason`, and the
 * umpire lifts his finger. Only the ball is chosen: what is shown and what
 * counts comes out of the game. Resolves when he has decided.
 */
const givenOut = (page: Page, reason: string) =>
  page.evaluate(async (reason) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { sessionRef } = await load('/src/state/minigame-store.ts');
    const { batPlane, delivery } = await load(
      '/src/minigames/cricket/bowling.ts',
    );
    const { Play } = await load('/src/minigames/cricket/play.ts');
    const { judge } = await load('/src/minigames/cricket/review.ts');
    const g = sessionRef.current;
    const find = () => {
      for (const kind of ['fast', 'offspin', 'legspin', 'swing'])
        for (let back = 2; back < 7; back += 0.5)
          for (let z = -0.6; z < 0.6; z += 0.02) {
            const ball = delivery(g.ground, kind, batPlane(g.ground) - back, z);
            const play = new Play({ ...g.play.setup, delivery: ball });
            play.until(3);
            const a = play.done?.appeal;
            if (a?.pad && judge(a, play.plan, true).reason === reason)
              return ball;
          }
      throw new Error(`no ball: ${reason}`);
    };
    const ball = find();
    await new Promise<void>((resolve) => {
      let set = false;
      const watch = () => {
        if (g.phase === 'runup' && !set) {
          set = true;
          g.next = ball;
          g.play = g.newPlay();
        }
        if (g.asking.step === 'think') g.asking.onField = true;
        if (g.asking.step === 'ask') return resolve();
        requestAnimationFrame(watch);
      };
      watch();
    });
  }, reason);

test('review: overturned, umpire’s call, and one let go', async ({ page }) => {
  test.setTimeout(400_000);
  const errors = await batting(page);
  const review = page.getByTestId('cricket-review');
  for (const [reason, word, score] of [
    ['missing', 'NOT OUT', '0/0'],
    ["umpire's call", "UMPIRE'S CALL", '0/1'],
  ] as const) {
    await givenOut(page, reason);
    await expect(page.getByTestId('cricket-ask')).toBeVisible();
    await page.keyboard.press('KeyE');
    await expect(review).toHaveAttribute('data-part', 'path', {
      timeout: 60_000,
    });
    expect(Number(await text(page, 'draw-calls'))).toBeLessThan(400);
    await expect(page.getByTestId('review-verdict-word')).toHaveText(word);
    await page.screenshot({
      path: `reference/out/review-${reason.replace(/\W/g, '-')}.png`,
    });
    await expect(review).toBeHidden({ timeout: 60_000 });
    await expect(page.getByTestId('cricket-score')).toHaveText(score);
  }
  // Both reviews were kept, so there is still one to ask for.
  await givenOut(page, 'missing');
  await expect(page.getByTestId('review-ask-left')).toContainText('1 left');
  await page.mouse.click(400, 300);
  await expect(page.getByTestId('cricket-ask')).toBeHidden();
  await expect(review).toBeHidden();
  await expect(page.getByTestId('cricket-score')).toHaveText('0/2');
  expect(errors).toEqual([]);
});
