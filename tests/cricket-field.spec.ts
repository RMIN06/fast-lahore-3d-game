import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startCricket, startNewGame } from './helpers';

// The own field in the real match: set it once with the keys and once with the
// mouse, a forbidden man is red with the reason, and a new visit still has it.

interface Match {
  phase: string;
  balls: number;
  field: string;
  ground: unknown;
  play: { setup: { field: [number, number][] } };
}
/** The running match, as far as this test looks at it. */
const match = (page: Page) =>
  page.evaluate(async () => {
    const at = (path: string) => import(/* @vite-ignore */ path);
    const { sessionRef } = await at('/src/state/minigame-store.ts');
    const { loadOwn } = await at('/src/minigames/cricket/fields.ts');
    const m = sessionRef.current as Match;
    return {
      phase: m.phase,
      balls: m.balls,
      field: m.field,
      men: m.play.setup.field,
      own: loadOwn(m.ground) as [number, number][] | undefined,
    };
  });

async function bowl(page: Page) {
  await startNewGame(page);
  await page.getByRole('checkbox', { name: 'Labels' }).uncheck();
  await page.evaluate(async () => {
    const path = '/src/minigames/cricket/joined.ts';
    const { JOINED } = await import(/* @vite-ignore */ path);
    JOINED.field = true;
  });
  await page.getByLabel('Task target').fill('area:cricket-ground');
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
  });
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await phone.getByTestId('play-cricket-bowling').click();
  await startCricket(page);
  await expect
    .poll(async () => (await match(page)).phase, { timeout: 60_000 })
    .toBe('ready');
}
/** The plan opens as soon as the match can use the key. */
async function open(page: Page) {
  await expect(async () => {
    await page.keyboard.press('KeyF', { delay: 120 });
    await expect(page.getByTestId('cricket-field')).toBeVisible({
      timeout: 1000,
    });
  }).toPass({ timeout: 30_000 });
  expect(await page.evaluate(() => document.pointerLockElement)).toBeNull();
}
const middle = async (page: Page, man: number) => {
  const box = (await page.getByTestId(`field-dot-${man}`).boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height / 2] as const;
};

test('the own field: by keys, by mouse, and it is still there next time', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 800, height: 450 });
  await page.routeWebSocket(/.*/, () => {});
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await bowl(page);
  // The panel for development lies over the buttons on a small window.
  await page.addStyleTag({
    content: '.dev-overlay { pointer-events: none; opacity: 0; }',
  });

  // ---- keys only
  await open(page);
  const verdict = page.getByTestId('field-verdict');
  await expect(verdict).toHaveText('This field is allowed');
  await page.keyboard.press('Digit2', { delay: 120 });
  await expect(page.getByTestId('field-man-2')).toHaveClass(/is-on/);
  const before = await middle(page, 2);
  await page.keyboard.press('KeyS', { delay: 500 });
  await expect
    .poll(async () => (await middle(page, 2))[1])
    .toBeGreaterThan(before[1] + 4);
  await expect(verdict).toHaveText('This field is allowed');
  await page.keyboard.press('Space', { delay: 120 });
  await expect(page.getByTestId('cricket-field')).toBeHidden();
  const keys = await match(page);
  expect(keys.field).toBe('own');
  expect(keys.own).toHaveLength(5);

  // ---- mouse only: onto the pitch, which is forbidden, and away again
  await page.waitForTimeout(1200);
  await open(page);
  const drag = async (to: readonly [number, number]) => {
    await page.mouse.move(...(await middle(page, 2)));
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 5 });
    await page.mouse.up();
  };
  const [x, y] = await middle(page, 2);
  const [bx, by] = await page
    .locator('.field-plan .is-pitch')
    .boundingBox()
    .then((b) => [b!.x + b!.width / 2, b!.y + b!.height / 2] as const);
  await drag([bx, by]);
  await expect(verdict).toHaveText('Nobody may stand on the pitch');
  await expect(page.getByTestId('field-man-2')).toHaveClass(/is-bad/);
  if (process.env.SHOTS)
    await page.screenshot({ path: 'reference/out/cricket-field-red.png' });
  // Marked as disabled; a click on it all the same saves nothing.
  await page.getByTestId('field-save').click({ force: true });
  await page.waitForTimeout(500);
  await expect(page.getByTestId('cricket-field')).toBeVisible();
  await drag([x + 12, y + 12]);
  await expect(verdict).toHaveText('This field is allowed');
  await page.getByTestId('field-save').click();
  await expect(page.getByTestId('cricket-field')).toBeHidden();
  const mouse = await match(page);
  expect(mouse.own).not.toEqual(keys.own);

  // ---- the men on the grass stand where they were drawn; a ball is bowled
  expect(mouse.men).toHaveLength(5);
  expect(mouse.men).not.toEqual(keys.men);
  await page.waitForTimeout(1500);
  await page.mouse.move(400, 260);
  await page.mouse.down();
  await expect
    .poll(async () => (await match(page)).phase, { timeout: 30_000 })
    .not.toBe('ready');
  await page.waitForTimeout(1900);
  await page.mouse.up();
  await expect
    .poll(async () => (await match(page)).balls, { timeout: 60_000 })
    .toBe(mouse.balls + 1);
  expect((await match(page)).field).toBe('own');

  // ---- the next visit
  await page.reload();
  const kept = await page.evaluate(() =>
    localStorage.getItem('fast-lahore.keep.cricket-field.v1'),
  );
  expect(JSON.parse(kept!)).toEqual(mouse.own);
  expect(errors).toEqual([]);
});
