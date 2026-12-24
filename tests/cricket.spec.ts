import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startNewGame } from './helpers';

// The cricket match in the real game: questions, bowling with the bar, batting
// with aim and calls, and nothing left on the page afterwards.

const SHOTS = Boolean(process.env.SHOTS);
test.use({
  viewport: SHOTS ? { width: 1600, height: 900 } : { width: 800, height: 450 },
});

const text = async (page: Page, id: string) =>
  (
    (await page
      .getByTestId(id)
      .textContent({ timeout: 1500 })
      .catch(() => '')) ?? ''
  ).trim();

async function begin(page: Page, mode: string) {
  await page.routeWebSocket(/.*/, () => {});
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startNewGame(page);
  await page.getByRole('checkbox', { name: 'Labels' }).uncheck();
  await page.getByLabel('Task target').fill('area:cricket-ground');
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await page.waitForTimeout(1500);
  const before = await numbers(page);
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await phone.getByTestId(`play-cricket-${mode}`).click();
  await expect(page.getByTestId('mg-id')).toHaveText(`cricket:${mode}`);
  if (SHOTS)
    await page.addStyleTag({
      content: '.dev-overlay { pointer-events: none; opacity: 0; }',
    });
  return { errors, before };
}
/** The numbers of the panel in development. */
const numbers = async (page: Page) =>
  (await page.locator('.dev-overlay').first().innerText())
    .replace(/\s+/g, ' ')
    .slice(0, 260);
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `reference/out/game-${name}.png` });
};

/** One ball: the run-up, held until the needle is in the green. */
async function bowl(page: Page, n: number) {
  await page.keyboard.press(`Digit${1 + (n % 4)}`);
  await page.mouse.down();
  await page.waitForTimeout(1890);
  await page.mouse.up();
}

test('bowling: two overs with the bar, to the end', async ({ page }) => {
  test.setTimeout(420_000);
  const { errors, before } = await begin(page, 'bowling');
  await page.getByTestId('mg-option-1').click();
  const word = page.getByTestId('cricket-word');
  await expect(page.getByTestId('cricket-title')).toContainText('target');
  await expect(page.getByTestId('cricket-keys')).toContainText('Leg spin');
  const words = new Set<string>();
  let n = 0;
  let during = '';
  const stop = Date.now() + 300_000;
  while (Date.now() < stop && !(await page.getByTestId('mg-result').count())) {
    const now = await word.textContent({ timeout: 800 }).catch(() => '');
    if (now?.startsWith('Set the mark')) {
      await shot(page, `bowl-${n}-a`);
      await bowl(page, n);
      await page.waitForTimeout(200);
      words.add(
        (await word.textContent({ timeout: 800 }).catch(() => '')) ?? '',
      );
      if (n < 4) await page.waitForTimeout(500);
      if (n < 4) await shot(page, `bowl-${n}-b`);
      if (n === 2) during = await numbers(page);
      n += 1;
    } else if (/Replay/.test(await text(page, 'cricket-big-word')))
      await page.mouse.click(400, 260);
    await page.waitForTimeout(60);
  }
  test.info().annotations.push({
    type: 'played',
    description: `${n} balls: ${[...words].join(' | ')}\nbefore ${before}\nwhile playing ${during}`,
  });
  console.info(test.info().annotations.at(-1)!.description);
  expect([...words].join()).toMatch(/Perfect|Good ball/);
  await expect(page.getByTestId('mg-last')).toHaveText('cricket:finished');
  await expect(page.getByTestId('mg-result')).toContainText(/win|tie/);
  await expect(page.getByTestId('cricket-screen')).toHaveCount(0);
  await expect(page.getByTestId('mg-leaks')).toHaveText(
    'bodies 0 colliders 0 objects 0',
  );
  expect(errors).toEqual([]);
});

test('a match starts with questions; batting has aim, plan and calls', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { errors } = await begin(page, 'match');
  await expect(page.getByTestId('mg-question')).toContainText('How long');
  await page.getByTestId('mg-option-1').click();
  await expect(page.getByTestId('mg-question')).toContainText('How good');
  await page.getByTestId('mg-option-1').click();
  await expect(page.getByTestId('mg-question')).toContainText('toss');
  await page.getByTestId('mg-option-1').click();
  await expect(page.getByTestId('mg-question')).toContainText(/won the toss/);
  await page.getByTestId('mg-option-1').click();
  await expect(page.getByTestId('cricket-title')).toContainText('of 2');
  await expect(page.getByTestId('cricket-plan')).toBeVisible();
  await shot(page, 'match-first');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('mg-last')).toHaveText('cricket:exited');
  await expect(page.getByTestId('cricket-screen')).toHaveCount(0);

  // Batting: turn the aim with D, click with the closing ring.
  await page
    .getByTestId('mg-result')
    .getByRole('button', { name: 'Close' })
    .click();
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await phone.getByTestId('play-cricket-batting').click();
  await expect(page.getByTestId('cricket-title')).toContainText('You 0/0');
  let met = '';
  let called = '';
  for (let n = 0; n < 60 && !(met && called); n += 1) {
    if (n % 8 === 0) {
      const key = n % 16 ? 'KeyA' : 'KeyD';
      await page.keyboard.down(key);
      await page.waitForTimeout(200);
      await page.keyboard.up(key);
    }
    await page.mouse.click(400, 260);
    for (let k = 0; k < 5; k += 1) {
      const c = await text(page, 'cricket-call');
      if (c) {
        if (!called) await shot(page, 'bat-call');
        called = c;
        await page.keyboard.press('KeyW');
      }
      await page.waitForTimeout(80);
    }
    const w = await text(page, 'cricket-word');
    if (/Perfect|A little|edge/.test(w)) met = w;
  }
  console.info(`met: ${met}; partner: ${called}`);
  expect(met).not.toBe('');
  expect(called).not.toBe('');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('mg-leaks')).toHaveText(
    'bodies 0 colliders 0 objects 0',
  );
  expect(errors).toEqual([]);
});
