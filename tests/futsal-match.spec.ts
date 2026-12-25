import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startFutsal, startNewGame } from './helpers';

// A whole futsal match in the real game: a robot at the keyboard runs, shoots
// and passes, the ball goes out and comes back, and the final whistle ends it.

const SHOTS = process.env.SHOTS_DIR ?? 'test-results';
const text = async (page: Page, id: string) =>
  (await page.getByTestId(id).textContent()) ?? '';

/** Plays in the page, once per picture, through the game's own input. */
const robot = async (page: Page) =>
  page.evaluate(async () => {
    const from = (path: string) =>
      import(/* @vite-ignore */ path) as Promise<Record<string, unknown>>;
    const store = await from('/src/state/minigame-store.ts');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the running game, looked at from outside
    const { gameInput: input, physicsRef, sessionRef } = store as any;
    const held = new Set<string>();
    const key = (code: string, down: boolean) => {
      if (down === held.has(code)) return;
      if (down) {
        held.add(code);
        input.down(code, performance.now(), look);
      } else {
        held.delete(code);
        input.up(code, performance.now(), look);
      }
    };
    const look = { yaw: 0, pitch: 0 };
    let shootAt = 0,
      last = 0;
    const tap = (code: string, now: number) => {
      if (now - last < 700) return;
      last = now;
      key(code, true);
      setTimeout(() => key(code, false), 60);
    };
    const frame = (now: number) => {
      const s = sessionRef.current;
      if (!s) return;
      requestAnimationFrame(frame);
      if (!s.match || s.inner || !physicsRef.current) return;
      const me = s.you.who.at,
        { ball, match, stage } = s;
      const r = match.restart;
      let x = ball.x,
        z = ball.z;
      const mine = s.feet === s.you;
      const goal = stage.p(match.ends * s.pitch.half, 0, 0);
      if (r && r.team === 0 && r.kind !== 'clearance') {
        const spot = stage.p(r.a, r.b * 1.06, 0);
        x = spot.x;
        z = spot.z;
        if (r.ready && Math.hypot(x - me.x, z - me.z) < 1.4) tap('Mouse2', now);
      } else if (mine) {
        x = goal.x;
        z = goal.z;
        const far = Math.hypot(x - me.x, z - me.z);
        if (far < 10 && !shootAt) {
          shootAt = now + 420;
          key('Mouse0', true);
        }
      } else if (Math.hypot(ball.x - me.x, ball.z - me.z) < 1.25)
        tap('KeyF', now);
      if (shootAt && now > shootAt) {
        shootAt = 0;
        key('Mouse0', false);
      }
      const d = Math.hypot(x - me.x, z - me.z);
      if (d > 0.3) look.yaw = Math.atan2(-(x - me.x), -(z - me.z));
      physicsRef.current.player.setYaw(look.yaw);
      key('KeyW', d > 0.5);
    };
    requestAnimationFrame(frame);
  });

test('a whole quick match with kick-in, corner and final whistle', async ({
  page,
}) => {
  test.setTimeout(720_000);
  await page.routeWebSocket(/.*/, () => {});
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startNewGame(page);
  await page.getByRole('checkbox', { name: 'Labels' }).uncheck();
  await page.getByLabel('Task target').fill('area:futsal');
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await page.waitForTimeout(700);
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  const button = phone.getByTestId('play-futsal-quick');
  await expect(button).toBeEnabled();
  await button.click();
  await page.addStyleTag({
    content: '.dev-overlay { pointer-events: none; opacity: 0; }',
  });
  await page.screenshot({ path: `${SHOTS}/futsal-setup.png` });
  await startFutsal(page);
  await robot(page);

  const seen = new Map<string, number>();
  const fps: number[] = [];
  const screen = page.getByTestId('futsal-screen');
  const began = Date.now();
  let cornered = false;
  while (Date.now() - began < 600_000) {
    if (await page.getByTestId('mg-result').isVisible()) break;
    const state = await screen.getAttribute('data-state').catch(() => '');
    if (!state) {
      // Penalties after a draw: one shot after the other, dive to one side.
      await page.keyboard.down('KeyD');
      await page.mouse.move(700, 300);
      await page.mouse.down();
      await page.waitForTimeout(500);
      await page.mouse.up();
      await page.keyboard.up('KeyD');
      await page.waitForTimeout(300);
      continue;
    }
    const [phase, kind, half, clock] = state.split('|');
    fps.push(Number(await text(page, 'fps')));
    const what = `${phase}-${kind}-${half}`;
    const n = (seen.get(what) ?? 0) + 1;
    seen.set(what, n);
    if (n === 2 || n === 9 || (phase === 'play' && n % 25 === 0))
      await page.screenshot({
        path: `${SHOTS}/futsal-${what}-${String(n).padStart(3, '0')}.png`,
      });
    // Chance does not give a corner in every short match: ask for one.
    if (!cornered && half === '1' && phase === 'play' && Number(clock) < 28) {
      cornered = true;
      await page.evaluate(async () => {
        const path = '/src/state/minigame-store.ts';
        const { sessionRef } = await import(/* @vite-ignore */ path);
        const s = sessionRef.current;
        s.award(
          'corner',
          0,
          s.match.ends * s.pitch.lines.end,
          s.pitch.lines.side,
        );
      });
    }
    await page.waitForTimeout(150);
  }
  fps.sort((a, b) => a - b);
  test.info().annotations.push({
    type: 'played',
    description: `${[...seen.keys()].join(' ')}; frames per second: middle ${fps[fps.length >> 1]}, lowest ${fps[2]}`,
  });
  console.log(test.info().annotations.at(-1)!.description);
  const kinds = [...seen.keys()].join(' ');
  expect(kinds).toContain('kickoff');
  expect(kinds).toContain('restart-corner');
  expect(kinds).toContain('halftime');
  await expect(page.getByTestId('mg-last')).toHaveText('futsal:finished');
  await expect(page.getByTestId('mg-result')).toContainText(/\d+–\d+/);
  await expect(page.getByTestId('mg-leaks')).toHaveText(
    'bodies 0 colliders 0 objects 0',
  );
  expect(errors).toEqual([]);
});
