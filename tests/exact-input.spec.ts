import { expect, test } from '@playwright/test';
import { goToPlace, leaveByMenu, startCard, startNewGame } from './helpers';

// Keys and clicks reach a game that places the player: Space strikes in lane
// cricket, and a click keeps its own moment, however long a picture takes.

test.use({ viewport: { width: 800, height: 450 } });

test('Space strikes in lane cricket; clicks keep their moment', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startNewGame(page);
  await goToPlace(page, 'area:bike-parking');
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await page.waitForTimeout(300);
  await phone.getByTestId('play-streetcricket-three').click();
  await startCard(page);
  await expect(page.getByTestId('mg-question')).toContainText('Make 8', {
    timeout: 30_000,
  });

  // A tap of 40 ms that begins and ends while one long picture is drawn.
  const tap = await page.evaluate(async () => {
    const from = (path: string) => import(/* @vite-ignore */ path);
    const { gameInput } = await from('/src/state/minigame-store.ts');
    const canvas = document.querySelector('canvas')!;
    const wait = (ms: number) => {
      const end = performance.now() + ms;
      while (performance.now() < end);
    };
    const mouse = (type: string) =>
      canvas.dispatchEvent(new MouseEvent(type, { button: 0, bubbles: true }));
    await new Promise(requestAnimationFrame);
    mouse('mousedown');
    wait(40);
    mouse('mouseup');
    wait(60);
    const frame = gameInput.frames as number;
    while (gameInput.frames === frame) await new Promise(requestAnimationFrame);
    return gameInput.released('primary', 5) as { held: number; ago: number };
  });
  expect(tap.held).toBeGreaterThan(0.03);
  expect(tap.held).toBeLessThan(0.055);
  expect(tap.ago).toBeGreaterThan(0.05);

  await page.keyboard.press('Digit1');
  // In the page: the ball is in the air for less than a second.
  const strike = await page.evaluate(async () => {
    const from = (path: string) => import(/* @vite-ignore */ path);
    const { sessionRef } = await from('/src/state/minigame-store.ts');
    const picture = () => new Promise(requestAnimationFrame);
    const game = () => sessionRef.current.inner;
    const until = performance.now() + 25_000;
    while (game().phase !== 'flight' && performance.now() < until)
      await picture();
    const before = [game().phase, typeof game().swungAt];
    const key = { code: 'Space', key: ' ', bubbles: true, cancelable: true };
    document.body.dispatchEvent(new KeyboardEvent('keydown', key));
    document.body.dispatchEvent(new KeyboardEvent('keyup', key));
    await picture();
    await picture();
    return [...before, typeof game().swungAt];
  });
  expect(strike).toEqual(['flight', 'undefined', 'number']);

  // A Space the game did not need is no jump when the player walks again.
  await page.keyboard.press('Space');
  await leaveByMenu(page);
  await expect(page.getByTestId('mg-last')).toHaveText('streetcricket:exited');
  await page.waitForTimeout(400);
  await expect(page.getByTestId('player-grounded')).toHaveText('true');
  expect(errors).toEqual([]);
});
