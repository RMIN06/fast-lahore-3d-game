import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startCricket, startFutsal, startNewGame } from './helpers';

// Slow replays when one plays alone, and the goal of the day. The goals and the
// wickets are made in the running match, through its own kick and its own bowler.

const SHOTS = process.env.SHOTS_DIR ?? 'test-results';

/** The goal of the day of this test: the clock of the page is set to a day of it. */
const DAILY = 'over-20';

async function open(
  page: Page,
  game: 'futsal' | 'cricket',
  mode: string,
  before?: () => Promise<void>,
) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startNewGame(page);
  await page
    .getByLabel('Task target')
    .fill(game === 'futsal' ? 'area:futsal' : 'area:cricket-ground');
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await page.waitForTimeout(1500);
  await before?.();
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await phone.getByTestId(`play-${game}-${mode}`).click();
  await expect(page.getByTestId('set-go')).toBeVisible({ timeout: 30_000 });
  return errors;
}
const replay = (page: Page) => page.getByTestId('replay');
const shows = async (page: Page) => {
  await expect(replay(page)).toHaveAttribute('data-state', 'shows', {
    timeout: 40_000,
  });
  // A key in the first moment still belongs to the match (DEAF): nobody is that fast.
  await page.waitForTimeout(500);
};
const ended = (page: Page, timeout = 5000) =>
  expect(replay(page)).toHaveAttribute('data-state', 'off', { timeout });

/** You stand before the goal with the ball and shoot; the keeper is not there. */
async function goal(page: Page) {
  await page.waitForFunction(
    async () => {
      const path = '/src/state/minigame-store.ts';
      const { sessionRef } = await import(/* @vite-ignore */ path);
      const s = sessionRef.current;
      return s?.match?.phase === 'play' && !s.match.restart && !s.party;
    },
    undefined,
    { timeout: 60_000 },
  );
  await page.evaluate(async () => {
    const path = '/src/state/minigame-store.ts';
    const { sessionRef } = await import(/* @vite-ignore */ path);
    const s = sessionRef.current;
    const { stage, ball, you, pitch } = s;
    const d = s.dir(0);
    const at = stage.p((pitch.half - 6) * d, 1 * d, 0);
    const { x, z } = at;
    const foot = stage.p((pitch.half - 5.6) * d, 1 * d, 0.1);
    const to = stage.p(pitch.half * d, -1.1 * d, 1.2);
    you.who.place(x, stage.court.y, z, stage.yawTo(0, 0, d, 0));
    ball.place(foot.x, foot.y, foot.z);
    s.owner = you;
    s.swing(you, 'laces', 'shot', 0.25, to.x, to.y, to.z, 21);
  });
}

test('a goal comes back slowly, a key ends it, F keeps a picture, O switches it off', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors = await open(page, 'futsal', '3v3');
  await startFutsal(page);

  // Nobody touches anything: it ends by itself, and play begins anew.
  await goal(page);
  await shows(page);
  await expect(replay(page)).toContainText('Replay');
  await expect(page.locator('.tv-big')).toBeHidden();
  await page.keyboard.press('KeyF');
  await expect(replay(page)).toContainText('Saved in Photos', {
    timeout: 10_000,
  });
  await page.screenshot({ path: `${SHOTS}/replay-goal.png` });
  await ended(page, 40_000);

  // Any key: at once, and the match does not take it for a shot.
  await goal(page);
  await shows(page);
  await page.keyboard.press('Space');
  await ended(page, 2000);

  // Off: the next goal has none.
  await goal(page);
  await shows(page);
  await page.keyboard.press('KeyO');
  await ended(page, 2000);
  await goal(page);
  await page.waitForTimeout(6000);
  await expect(replay(page)).toHaveAttribute('data-state', 'off');

  // On again in the pause menu.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Replays: Off' }).click();
  await expect(page.getByRole('button', { name: 'Replays: On' })).toBeVisible();
  await page.getByRole('button', { name: 'Leave match' }).click();
  await expect(replay(page)).toHaveCount(0);

  // The picture is in the album.
  const kept = await page.evaluate(async () => {
    const path = '/src/state/camera-store.ts';
    const { useCameraStore } = await import(/* @vite-ignore */ path);
    return useCameraStore.getState().last?.kept as boolean | undefined;
  });
  expect(kept).toBe(true);
  expect(errors).toEqual([]);
});

test('a wicket comes back slowly; the goal of the day stands on the card and counts', async ({
  page,
}) => {
  test.setTimeout(300_000);
  // A day with a goal in cricket; time goes on as always.
  await page.addInitScript(() => {
    const real = Date.now;
    let ahead = 0;
    Date.now = () => real() + ahead;
    Object.assign(window, { dayOn: (days: number) => (ahead = days * 864e5) });
  });
  const text = '20 runs in one over';
  const errors = await open(page, 'cricket', 'batting', async () => {
    const found = await page.evaluate(async (id) => {
      const path = '/src/systems/daily.ts';
      const { dailyGoal } = await import(/* @vite-ignore */ path);
      const { dayOn } = window as unknown as { dayOn: (d: number) => void };
      for (let d = 0; d < 60; d += 1) {
        dayOn(d);
        if (dailyGoal().id === id) return dailyGoal().text as string;
      }
      return '';
    }, DAILY);
    expect(found).toBe(text);
    // The phone says it first.
    await page.keyboard.press('KeyP');
    const phone = page.getByRole('dialog', { name: 'Phone' });
    await expect(phone.getByTestId('daily-phone')).toContainText(text);
    await page.screenshot({ path: `${SHOTS}/daily-phone.png` });
    await page.keyboard.press('KeyP');
    await expect(phone).toBeHidden();
  });
  await expect(page.getByTestId('daily-goal')).toContainText(text);
  await page.screenshot({ path: `${SHOTS}/daily-card.png` });
  await startCricket(page);

  /** The next ball: hit for six, or left alone in front of the stumps. */
  const ball = (six: boolean) =>
    page.evaluate(async (six) => {
      const from = (path: string) => import(/* @vite-ignore */ path);
      const { sessionRef } = await from('/src/state/minigame-store.ts');
      const { delivery, batPlane } = await from(
        '/src/minigames/cricket/bowling.ts',
      );
      const { DEG, SIDES, wayFor } = await from(
        '/src/minigames/cricket/batting.ts',
      );
      const { Play } = await from('/src/minigames/cricket/play.ts');
      const s = sessionRef.current;
      const was = Object.getPrototypeOf(s).newPlay;
      const short = batPlane(s.ground) - 3;
      s.newPlay = () => {
        for (let z = -0.5; z < 0.5; z += 0.02) {
          s.next = delivery(s.ground, 'fast', short, z);
          if (six) break;
          // Past the pads and onto the stumps.
          const alone = new Play({ ...s.play.setup, delivery: s.next });
          alone.until(3);
          if (alone.done?.out === 'bowled') break;
        }
        const play = was.call(s);
        if (six) {
          // In the green and to the side that suits the ball: always a six.
          const [one, two] = SIDES[wayFor(play.plan)];
          play.swing(play.moment, ((one + two) / 2) * DEG, 'loft');
        }
        delete s.newPlay;
        return play;
      };
      s.nextBall();
    }, six);
  await ball(true);
  await expect(page.getByTestId('cricket-score')).toHaveText('6/0', {
    timeout: 30_000,
  });
  await shows(page);
  await page.keyboard.press('Space');
  await ended(page, 2000);
  await ball(false);
  await shows(page);
  await expect(replay(page)).toContainText(/bowled/i);
  await page.screenshot({ path: `${SHOTS}/replay-wicket.png` });
  await ended(page, 40_000);
  const best = await page.evaluate(async () => {
    const path = '/src/systems/daily.ts';
    const { daily } = await import(/* @vite-ignore */ path);
    return daily().value as number;
  });
  expect(best).toBe(6);
  expect(errors).toEqual([]);
});
