import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startFutsal, startNewGame } from './helpers';

// A whole futsal match in the real game, seen from the side: a robot with the
// keys only runs, shoots and passes, the ball goes out and comes back, and the
// final whistle ends it.

const SHOTS = process.env.SHOTS_DIR ?? 'test-results';
// On a laptop that others use: each half ends soon after the kick-off.
const SHORT = process.env.FUTSAL_SHORT === '1';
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
    const look = { yaw: 0, pitch: 0 };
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
    let shootAt = 0,
      last = 0;
    const tap = (code: string, now: number) => {
      if (now - last < 700) return;
      last = now;
      key(code, true);
      setTimeout(() => key(code, false), 60);
    };
    const phases = new Set<string>();
    Object.assign(window, { futsalPhases: phases });
    const frame = (now: number) => {
      const s = sessionRef.current;
      if (!s) return;
      requestAnimationFrame(frame);
      if (s.match)
        phases.add(
          `${s.match.phase}-${s.match.restart?.kind ?? ''}-${s.match.half}`,
        );
      if (!s.match || s.inner || !physicsRef.current) return;
      const { ball, match, stage, owner, you } = s;
      // As on the screen: right is towards the goal you attack.
      const seen = (o: { x: number; z: number }) => [
        stage.a(o.x, o.z) * match.ends,
        -stage.b(o.x, o.z) * match.ends,
      ];
      const [mx, my] = seen(you.who.at) as [number, number];
      let [x, y] = seen(ball) as [number, number];
      const mine = owner === you;
      const theirs = owner?.team === 1;
      const r = match.restart;
      if (r && r.team === 0) {
        x = mx + 1;
        y = my;
        if (r.ready) tap('KeyJ', now);
      } else if (mine) {
        x = s.pitch.half;
        y = 0;
        if (x - mx < 9 && !shootAt) {
          shootAt = now + 520;
          key('KeyK', true);
        }
      }
      if (!r) key('KeyJ', theirs);
      if (shootAt && now > shootAt) {
        shootAt = 0;
        key('KeyK', false);
      }
      key('KeyD', x - mx > 0.4);
      key('KeyA', x - mx < -0.4);
      key('KeyW', y - my > 0.5);
      key('KeyS', y - my < -0.5);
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
    // The screen may go between two looks: do not wait for it for ever.
    const state = await screen
      .getAttribute('data-state', { timeout: 1500 })
      .catch(() => '');
    if (!state) {
      // Penalties after a draw: one shot after the other, dive to one side.
      await page.keyboard.down('KeyD');
      await page.keyboard.down('KeyK');
      await page.waitForTimeout(500);
      await page.keyboard.up('KeyK');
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
    if (
      !cornered &&
      half === '1' &&
      phase === 'play' &&
      Number(clock) < (SHORT ? 55 : 28)
    ) {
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
    if (SHORT && cornered && n === 12 && phase === 'play')
      await page.evaluate(async () => {
        const path = '/src/state/minigame-store.ts';
        const { sessionRef } = await import(/* @vite-ignore */ path);
        const { match } = sessionRef.current;
        match.clock = Math.min(match.clock, 6);
      });
    await page.waitForTimeout(150);
  }
  fps.sort((a, b) => a - b);
  test.info().annotations.push({
    type: 'played',
    description: `${[...seen.keys()].join(' ')}; frames per second: middle ${fps[fps.length >> 1]}, lowest ${fps[2]}`,
  });
  console.log(test.info().annotations.at(-1)!.description);
  // Noted in every frame: a look from here can take longer than the half-time.
  const kinds = await page.evaluate(() =>
    [...(window as unknown as { futsalPhases: Set<string> }).futsalPhases].join(
      ' ',
    ),
  );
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
