import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startCricket, startNewGame } from './helpers';

// Three balls made by hand in the real match: a thin edge that the keeper
// holds, a flick off the legs and a punch from the back foot. The bodies must
// follow, and the match must count what the ball did.

interface Wanted {
  /** Share of the way before the bat where it lands, and its line there. */
  before: number;
  line: number;
  aim: number;
  /** Seconds after the right moment, as shares of the good part. */
  late: number;
}
/** Puts this ball in the bowler's hand and the click into the match. */
const next = (page: Page, w: Wanted) =>
  page.evaluate(async (want) => {
    const at = (path: string) => import(/* @vite-ignore */ path);
    const { sessionRef } = await at('/src/state/minigame-store.ts');
    const b = await at('/src/minigames/cricket/bowling.ts');
    const { markFor } = await at('/src/minigames/cricket/ai.ts');
    const { windows } = await at('/src/minigames/cricket/batting.ts');
    const g = sessionRef.current;
    const picture = () => new Promise((done) => requestAnimationFrame(done));
    const until = async (ok: () => boolean) => {
      const end = performance.now() + 60_000;
      while (!ok()) {
        if (performance.now() > end) throw new Error(`still ${g.phase}`);
        await picture();
      }
    };
    await until(() => g.phase === 'ready' && !g.taking);
    const { ground } = g;
    const bat = b.batPlane(ground);
    const x = bat - want.before * (bat - b.release(ground)[0]);
    const z = markFor(ground, 'fast', x, want.line);
    g.next = b.delivery(ground, 'fast', x, z);
    g.play = g.newPlay();
    const { play } = g;
    const { good, edge } = windows(play.setup.aid);
    // On Easy the bar ends behind the stumps: late is still before them.
    const last = Math.min(edge, play.plan.stumps - play.moment);
    const late = want.late <= 1 ? want.late * good : good + (last - good) * 0.8;
    play.swing(play.moment + late, want.aim, 'ground');
    await until(() => play.phase === 'dead' && g.phase !== 'play');
    // A soft edge he may miss, by chance: here he hears it.
    if (g.asking.step === 'think') g.asking.onField = true;
    const { shot, grade, foot, angle } = play.stroke;
    const { runs, out, by } = play.done;
    return { shot, grade, foot, angle, runs, out, by };
  }, w);

test('a catch of the keeper, a flick and a punch in the real match', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 800, height: 450 });
  await page.routeWebSocket(/.*/, () => {});
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startNewGame(page);
  await page.getByRole('checkbox', { name: 'Labels' }).uncheck();
  await page.getByLabel('Task target').fill('area:cricket-ground');
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
  });
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await phone.getByTestId('play-cricket-batting').click();
  await startCricket(page);
  const picture = async (name: string) => {
    if (process.env.SHOTS)
      await page.screenshot({ path: `reference/out/cricket-${name}.png` });
  };

  const flick = await next(page, {
    before: 0.12,
    line: 0.25,
    aim: -0.5,
    late: 0,
  });
  await picture('flick');
  expect(flick).toMatchObject({
    shot: 'flick',
    grade: 'perfect',
    foot: 'front',
    runs: 4,
  });
  expect(flick.angle).toBeLessThan(-0.15);

  const punch = await next(page, { before: 0.36, line: 0, aim: 0, late: 0 });
  await picture('punch');
  expect(punch).toMatchObject({
    shot: 'back-foot punch',
    grade: 'perfect',
    foot: 'back',
    runs: 4,
  });

  const edge = await next(page, { before: 0.25, line: 0, aim: 0, late: 2 });
  await picture('keeper');
  expect(edge).toMatchObject({ grade: 'edge', out: 'caught', by: 'keeper' });
  // The umpire gives it out, and the batter may ask for the pictures. The match
  // counts the wicket and says the word only after he has let it go.
  await expect(page.getByTestId('review-said')).toHaveText('OUT');
  await expect(page.getByTestId('review-ask-left')).toContainText('1 left');
  await expect(page.getByTestId('cricket-score')).toHaveText('8/0');
  await page.mouse.click(400, 300);
  await expect(page.getByTestId('cricket-big-word')).toContainText('CAUGHT');
  await expect(page.getByTestId('cricket-ask')).toBeHidden();
  await expect(page.getByTestId('cricket-score')).toHaveText('8/1');
  expect(errors).toEqual([]);
});
