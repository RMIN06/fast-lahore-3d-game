import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  hasPause,
  isRally,
  leaveCricket,
  startBasketball,
  startNewGame,
  startRally,
} from './helpers';

// The small games answer to the moment and the place that was meant: one short
// turn of each in the real page, with real events.

test.use({ viewport: { width: 960, height: 540 } });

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
  await phone.getByTestId(`play-${id}-${mode}`).click();
  await expect(page.getByTestId('mg-id')).toHaveText(`${id}:${mode}`);
  if (id === 'futsal') await page.getByTestId('set-go').click();
  if (id === 'basketball') await startBasketball(page);
  if (isRally(id)) await startRally(page);
  if (id === 'paperthrow')
    await page.getByTestId('card-start').dispatchEvent('click');
  await expect(page.getByTestId('mg-status')).not.toHaveText('Starting…');
}

/** Runs in the page: waits for a moment of the game and acts in that picture. */
const act = (page: Page, id: string) =>
  page.evaluate(async (id) => {
    const path = '/src/state/minigame-store.ts';
    const { sessionRef } = await import(/* @vite-ignore */ path);
    const game = () => {
      const s = sessionRef.current;
      // Some games are there at once, others behind one that waits for them.
      return s?.inner ?? s?.real ?? (s?.stage && s);
    };
    const picture = () => new Promise(requestAnimationFrame);
    const canvas = document.querySelector('canvas')!;
    const mouse = (type: string) =>
      canvas.dispatchEvent(new MouseEvent(type, { button: 0, bubbles: true }));
    const key = (type: string, code: string) =>
      document.body.dispatchEvent(
        new KeyboardEvent(type, { code, bubbles: true, cancelable: true }),
      );
    const until = async (ok: () => unknown, seconds = 40) => {
      const end = performance.now() + seconds * 1000;
      while (!ok()) {
        if (performance.now() > end) throw new Error(`${id}: nothing happened`);
        await picture();
      }
    };
    const hold = async (seconds: number) => {
      mouse('mousedown');
      await new Promise((r) => setTimeout(r, seconds * 1000));
      mouse('mouseup');
    };
    // The downloaded game itself, not what waits for it.
    await until(() => game()?.stage);
    if (id === 'penalties') {
      await until(() => game().phase === 'aim');
      const { player } = game().ctx;
      player.setYaw(game().stage.yaw - 0.3);
      await picture();
      await hold(0.6);
      await until(() => game().state.pending);
      return { mark: game().state.mark, said: game().state.pending.label };
    }
    if (id === 'basketball') {
      await until(() => game().seen.ready);
      await new Promise((r) => setTimeout(r, 500));
      await hold(0.78);
      await until(() => game().seen.attempts === 1);
      return { said: game().seen.message };
    }
    if (id === 'rally') {
      await until(() => game().phase === 'serve-you' && !game().state.busy);
      await new Promise((r) => setTimeout(r, 900));
      await hold(0.05);
      let hits = 0;
      const end = performance.now() + 25_000;
      while (hits < 1 && performance.now() < end) {
        const { left, held, busy } = game().state;
        if (left !== undefined && left < 0.02 && !busy) {
          mouse('mousedown');
          mouse('mouseup');
          await until(() => game().phase !== 'to-you' || game().state.fallen);
          if (!game().state.fallen) hits += 1;
        } else if (game().phase === 'serve-you' && held && !busy)
          await hold(0.05);
        await picture();
      }
      return { hits };
    }
    if (id === 'lane') {
      key('keydown', 'Digit1');
      key('keyup', 'Digit1');
      await until(() => {
        const { phase, t, contact, swing } = game().state;
        return phase === 'flight' && t > contact - swing - 0.01;
      });
      key('keydown', 'Space');
      key('keyup', 'Space');
      await until(() => game().state.phase === 'called');
      return { error: game().state.error, said: game().state.call.label };
    }
    // Paper throw.
    const state = () => game().hud().classroom.state.split('|');
    await new Promise((r) => setTimeout(r, 900));
    key('keydown', 'Space');
    key('keyup', 'Space');
    // The teacher may turn round in between: then once more.
    for (let i = 0; i < 6 && !game().flying.length; i += 1) {
      await until(() => state()[0] === 'play' && state()[2] === 'write');
      await new Promise((r) => setTimeout(r, 300));
      key('keydown', 'Space');
      await new Promise((r) => setTimeout(r, 400));
      key('keyup', 'Space');
      await new Promise((r) => setTimeout(r, 300));
    }
    await until(() => game().flying.length > 0);
    return {
      speed: Math.hypot(
        ...(Object.values(game().flying[0].flight.first).slice(
          3,
          6,
        ) as number[]),
      ),
    };
  }, id) as Promise<unknown>;

const GAMES = [
  ['area:futsal', 'futsal', 'penalties', 'penalties'],
  ['area:basketball', 'basketball', 'freethrows', 'basketball'],
  ['area:badminton', 'badminton', 'quick', 'rally'],
  ['space:C-B1-TABLETENNIS', 'tabletennis', 'quick', 'rally'],
  ['area:bike-parking', 'streetcricket', 'three', 'lane'],
  ['space:C-1-CS1', 'paperthrow', 'round', 'paper'],
] as const;

test('six games answer to the moment and the aim', async ({ page }) => {
  test.setTimeout(420_000);
  await page.routeWebSocket(/.*/, () => {});
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startNewGame(page);
  await page.getByRole('checkbox', { name: 'Labels' }).uncheck();
  for (const [area, id, mode, how] of GAMES)
    await test.step(id, async () => {
      await open(page, area, id, mode);
      await page.waitForTimeout(600);
      await page.screenshot({ path: `test-results/controls-${id}.png` });
      const done = (await act(page, how)) as Record<string, unknown>;
      const fps = await page.getByTestId('fps').textContent();
      console.log(id, JSON.stringify(done), fps);
      if (how === 'penalties') {
        expect((done.mark as { b: number }).b).toBeGreaterThan(0.8);
        expect(done.said).toMatch(/GOAL|Saved/);
      } else if (how === 'basketball')
        expect(done.said).toMatch(/Swish|Good shot/);
      else if (how === 'rally') expect(done.hits).toBe(1);
      else if (how === 'lane')
        expect(Math.abs(done.error as number)).toBeLessThan(0.09);
      else expect(done.speed).toBeGreaterThan(4);
      await page.keyboard.press('Escape');
      if (hasPause(id)) await leaveCricket(page);
      if (id === 'paperthrow')
        await page.getByTestId('esc-leave').dispatchEvent('click');
      await expect(page.getByTestId('mg-last')).toHaveText(`${id}:exited`);
      await expect(page.getByTestId('mg-leaks')).toHaveText(
        'bodies 0 colliders 0 objects 0',
      );
      await page
        .getByTestId('mg-result')
        .getByRole('button', { name: 'Close' })
        .click();
    });
  expect(errors).toEqual([]);
});
