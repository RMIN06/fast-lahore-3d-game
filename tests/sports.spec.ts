import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  hasPause,
  isRally,
  leaveCricket,
  startBasketball,
  startCricket,
  startFutsal,
  startNewGame,
  startRally,
} from './helpers';

// The five sports in the real game: each is played from start to finish with
// mouse and keyboard, shows its score, and leaves nothing behind.
//
//   npx playwright test tests/sports.spec.ts
//   SHOTS=high npx playwright test tests/sports.spec.ts   also saves pictures
//     in high quality to reference/shots/sports/ (that folder is never shipped)

const SHOTS = process.env.SHOTS as 'medium' | 'high' | undefined;
test.use({
  viewport: SHOTS ? { width: 1280, height: 720 } : { width: 800, height: 450 },
});

/** Empty when it is gone: a game may end between two looks. */
const text = async (page: Page, id: string) =>
  (
    (await page
      .getByTestId(id)
      .textContent({ timeout: 1500 })
      .catch(() => '')) ?? ''
  ).trim();

interface Sport {
  id: string;
  mode: string;
  area: string;
  /** Longest time a game may take (ms). */
  limit: number;
  score: RegExp;
  result: RegExp;
  /** One turn of play. */
  turn(page: Page, n: number): Promise<void>;
}

const press = async (page: Page, ms: number) => {
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
};

const SPORTS: Sport[] = [
  {
    id: 'cricket',
    mode: 'batting',
    area: 'area:cricket-ground',
    limit: 200_000,
    score: /^\d+\/\d/,
    result: /\d+/,
    turn: async (page) => {
      await press(page, 60);
      await page.waitForTimeout(560);
    },
  },
  {
    id: 'basketball',
    mode: 'freethrows',
    area: 'area:basketball',
    limit: 200_000,
    score: /^\d+ \/ \d+$/,
    result: /of 10 free throws/,
    turn: async (page) => {
      await press(page, 600);
      await page.waitForTimeout(300);
    },
  },
  {
    id: 'basketball',
    mode: 'shootout',
    area: 'area:basketball',
    limit: 120_000,
    score: /^\d+ pts$/,
    result: /points \(\d+ of \d+\) in 60 seconds/,
    turn: async (page) => {
      await press(page, 675);
      await page.waitForTimeout(300);
    },
  },
  {
    id: 'badminton',
    mode: 'quick',
    area: 'area:badminton',
    limit: 300_000,
    score: /\d+ – \d+/,
    result: /\d+/,
    turn: async (page) => {
      await press(page, 60);
      await page.waitForTimeout(260);
    },
  },
  {
    id: 'tabletennis',
    mode: 'quick',
    area: 'space:C-B1-TABLETENNIS',
    limit: 300_000,
    score: /\d+ – \d+/,
    result: /\d+/,
    turn: async (page) => {
      await press(page, 60);
      await page.waitForTimeout(200);
    },
  },
  {
    id: 'futsal',
    mode: 'penalties',
    area: 'area:futsal',
    limit: 240_000,
    score: /^You \d+ – \d+ Them$/,
    result: /shootout \d+–\d+/,
    turn: async (page, n) => {
      const key = n % 2 ? 'KeyA' : 'KeyD';
      if (/press A or D/.test(await text(page, 'mg-status'))) {
        await page.keyboard.down(key);
        await page.waitForTimeout(500);
        await page.keyboard.up(key);
      } else {
        // Aim off the middle, a little further each time.
        await page.mouse.move(640 + (n % 2 ? 60 : -60), 300);
        await press(page, 650);
        await page.waitForTimeout(400);
      }
    },
  },
  {
    id: 'futsal',
    mode: 'quick',
    area: 'area:futsal',
    limit: 420_000,
    score: /^You \d+ – \d+ Them$/,
    result: /\d+–\d+/,
    turn: async (page, n) => {
      // Up and down the middle, where the ball is most of the time.
      const key = ['KeyW', 'KeyD', 'KeyW', 'KeyA', 'KeyS'][n % 5]!;
      await page.keyboard.down(key);
      if (n % 3 === 2) await page.mouse.click(400, 260, { button: 'right' });
      await press(page, 500);
      await page.waitForTimeout(400);
      await page.keyboard.up(key);
    },
  },
];

/** A new game, standing in the dev view; returns the errors of the page. */
async function begin(page: Page): Promise<string[]> {
  // Files saved while a test runs must not reload its page.
  await page.routeWebSocket(/.*/, () => {});
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startNewGame(page, SHOTS ? { graphics: SHOTS } : {});
  await page.getByRole('checkbox', { name: 'Labels' }).uncheck();
  return errors;
}

/** Goes to the place and starts the sport from the phone, as a player does. */
async function open(page: Page, area: string, id: string, mode: string) {
  await page.getByLabel('Task target').fill(area);
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await page.waitForTimeout(700);
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  const button = phone.getByTestId(`play-${id}-${mode}`);
  await expect(button).toBeEnabled();
  await button.click();
  await expect(phone).toBeHidden();
  await expect(page.getByTestId('mg-id')).toHaveText(`${id}:${mode}`);
  if (id === 'cricket') await startCricket(page);
  if (id === 'futsal') await startFutsal(page);
  if (id === 'basketball') await startBasketball(page);
  if (isRally(id)) await startRally(page);
  await expect(page.getByTestId('mg-status')).not.toHaveText('Starting…');
}

for (const s of SPORTS)
  test(`${s.id} (${s.mode}) from start to finish`, async ({ page }) => {
    test.setTimeout(s.limit + 90_000);
    const errors = await begin(page);
    await open(page, s.area, s.id, s.mode);
    await expect(page.getByTestId('mg-score')).toHaveText(s.score);
    if (SHOTS)
      await page.addStyleTag({
        content: '.dev-overlay { pointer-events: none; opacity: 0; }',
      });

    const hud = page.getByTestId('minigame-hud');
    const seen = new Set<string>();
    const began = Date.now();
    let slowest = Infinity;
    for (let n = 0; Date.now() - began < s.limit; n += 1) {
      if (!(await hud.isVisible())) break;
      seen.add(await text(page, 'mg-status'));
      await s.turn(page, n);
      if (n > 4) slowest = Math.min(slowest, Number(await text(page, 'fps')));
      if (n === 3 || (SHOTS && n % 7 === 0 && n < 60))
        await page.screenshot({
          path: SHOTS
            ? `reference/shots/sports/game-${s.id}-${s.mode}-${String(n).padStart(2, '0')}.png`
            : `test-results/sports-${s.id}-${s.mode}.png`,
        });
    }
    test.info().annotations.push({
      type: 'played',
      description: `${Math.round((Date.now() - began) / 1000)} s, lowest ${slowest} frames per second`,
    });
    expect(seen.size, 'the game reacted to play').toBeGreaterThan(1);
    await expect(page.getByTestId('mg-last')).toHaveText(`${s.id}:finished`);
    await expect(page.getByTestId('mg-result')).toContainText(s.result);
    await expect(page.getByTestId('mg-leaks')).toHaveText(
      'bodies 0 colliders 0 objects 0',
    );
    expect(errors).toEqual([]);
  });

test('the long modes start, and Esc leaves nothing behind', async ({
  page,
}) => {
  test.setTimeout(200_000);
  const errors = await begin(page);
  for (const [id, mode, area] of [
    ['futsal', '3v3', 'area:futsal'],
    ['futsal', '5v5', 'area:futsal'],
    ['badminton', 'game', 'area:badminton'],
    ['tabletennis', 'game', 'space:C-B1-TABLETENNIS'],
  ] as const) {
    // Frame rate at the court without the sport, to compare with.
    await page.getByLabel('Task target').fill(area);
    await page.getByRole('button', { name: 'Go', exact: true }).click();
    await page.waitForTimeout(3500);
    const empty = await text(page, 'fps');
    await open(page, area, id, mode);
    for (let n = 0; n < 4; n += 1) {
      await press(page, 400);
      await page.waitForTimeout(600);
    }
    test.info().annotations.push({
      type: `${id} ${mode}`,
      description: `${empty} frames per second before, ${await text(page, 'fps')} while playing`,
    });
    if (SHOTS) {
      // Unseen, but its buttons are needed for the next sport.
      await page.addStyleTag({ content: '.dev-overlay { opacity: 0; }' });
      await page.screenshot({
        path: `reference/shots/sports/long-${id}-${mode}.png`,
      });
    }
    await page.keyboard.press('Escape');
    if (hasPause(id)) await leaveCricket(page);
    await expect(page.getByTestId('mg-last')).toHaveText(`${id}:exited`);
    await expect(page.getByTestId('mg-leaks')).toHaveText(
      'bodies 0 colliders 0 objects 0',
    );
    // The panel is back in its place for other games.
    await expect(page.locator('html')).not.toHaveClass(/playing-/);
    await page
      .getByTestId('mg-result')
      .getByRole('button', { name: 'Close' })
      .click();
  }
  expect(errors).toEqual([]);
});

test('basketball 1 v 1: setup, dribble, shot, pause and leave', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors = await begin(page);
  await open(page, 'area:basketball', 'basketball', 'duel');
  await expect(page.getByTestId('mg-score')).toHaveText(/0\D+0/);
  // A click skips the way in; then the ball is ours at the top.
  await page.waitForTimeout(900);
  await press(page, 60);
  await page.waitForTimeout(2500);
  const seen = new Set<string>();
  for (let n = 0; n < 6; n += 1) {
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(700);
    await page.keyboard.press('Space');
    await page.waitForTimeout(500);
    await page.keyboard.up('KeyW');
    await press(page, 560);
    await page.waitForTimeout(900);
    seen.add(await text(page, 'mg-status'));
  }
  await page.screenshot({ path: 'test-results/sports-basketball-duel.png' });
  expect(seen.size, 'the game reacted to play').toBeGreaterThan(1);
  await page.keyboard.press('Escape');
  await leaveCricket(page);
  await expect(page.getByTestId('mg-last')).toHaveText('basketball:exited');
  await expect(page.getByTestId('mg-leaks')).toHaveText(
    'bodies 0 colliders 0 objects 0',
  );
  expect(errors).toEqual([]);
});
