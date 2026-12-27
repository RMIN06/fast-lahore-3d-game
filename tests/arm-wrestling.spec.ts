import { expect, test } from '@playwright/test';
import { goToPlace, startCard, startNewGame } from './helpers';

// Arm wrestling at the table beside the gym: E at the table asks for the
// opponent, a robot clicks when the ring closes and holds when the other one
// pushes, and nothing stays behind.
//
//   SHOTS=1 npx playwright test tests/arm-wrestling.spec.ts   also saves
//     pictures to reference/out (that folder is never shipped)

test.use({ viewport: { width: 1000, height: 600 } });

test('a match against the easy opponent', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const shot = async (name: string) => {
    if (process.env.SHOTS)
      await page.screenshot({
        path: `reference/out/arm-${name}.png`,
        style: '.dev-overlay { opacity: 0 }',
      });
  };
  await startNewGame(page);
  await goToPlace(page, 'area:gym-yard');
  const focus = page.getByTestId('focus-id');
  for (let side = 0; side < 8; side += 1) {
    await page.evaluate(async (k) => {
      const from = (path: string) => import(/* @vite-ignore */ path);
      const { gameSpotsHere, physicsRef } = await from(
        '/src/state/minigame-store.ts',
      );
      const { taskData } = await from('/src/state/task-store.ts');
      const spot = gameSpotsHere(taskData().fixtures).find(
        (s: { id: string }) => s.id === 'armwrestling',
      );
      const [x, y, z] = spot.position,
        a = spot.yaw + ((k + 0.5) * Math.PI) / 4,
        r = 1.5;
      const { player } = physicsRef.current;
      player.teleport([x + Math.sin(a) * r, y + 0.1, z + Math.cos(a) * r]);
      player.setYaw(a);
    }, side);
    await page.waitForTimeout(500);
    if ((await focus.textContent()) === 'game:armwrestling') break;
  }
  await expect(focus).toHaveText('game:armwrestling');
  await shot('place');
  await page.keyboard.press('KeyE');
  // For a moment the card and the line of the game are both there; one of them asks.
  await expect(
    page.getByTestId('mg-question').filter({ hasText: /\S/ }).first(),
  ).toBeVisible();
  await page.keyboard.press('Digit1');
  const hud = page.getByTestId('minigame-hud');
  await expect(hud).toHaveAttribute('data-state', /^(ready|play)\|easy/, {
    timeout: 30_000,
  });
  await page.waitForTimeout(1200);
  await shot('ready');
  // One line at the top; everything else stands at the hands.
  const line = (await hud.boundingBox())!;
  expect(line.height).toBeLessThan(60);
  expect(Math.abs(line.x + line.width / 2 - 500)).toBeLessThan(20);
  await expect(hud).toContainText(/You 0 : 0 \w+/);
  // Every real press lights its cap: keys and mouse, five times each.
  const bar = page.getByTestId('keys-bar');
  await expect(bar).toBeVisible({ timeout: 20_000 });
  await page.mouse.move(420, 330);
  for (let i = 0; i < 20; i += 1) {
    const [code, down, up] = (
      [
        [
          'Space',
          () => page.keyboard.down('Space'),
          () => page.keyboard.up('Space'),
        ],
        [
          'KeyF',
          () => page.keyboard.down('KeyF'),
          () => page.keyboard.up('KeyF'),
        ],
        ['Mouse0', () => page.mouse.down(), () => page.mouse.up()],
        [
          'Mouse2',
          () => page.mouse.down({ button: 'right' }),
          () => page.mouse.up({ button: 'right' }),
        ],
      ] as const
    )[i % 4]!;
    const cap = bar.locator(`[data-codes~="${code}"]`);
    await down();
    await expect(cap, `${code}, press ${i}`).toHaveAttribute('data-down', '');
    await up();
    await expect(cap).not.toHaveAttribute('data-down', '');
  }
  // This robot invents mouse events: the game hears them, the caps do not.
  await page.evaluate(() => {
    const canvas = document.querySelector('canvas')!;
    const send = (type: string, button: number) =>
      canvas.dispatchEvent(
        new MouseEvent(type, { button, bubbles: true, clientX: 9, clientY: 9 }),
      );
    let holds = false,
      done = '';
    const look = () => {
      const state =
        document
          .querySelector('[data-testid="minigame-hud"]')
          ?.getAttribute('data-state')
          ?.split('|') ?? [];
      const [phase, , , kind, left] = state;
      if (phase === 'ask' || phase === undefined) return;
      const hold = phase === 'play' && kind === 'hold';
      if (hold !== holds) {
        holds = hold;
        send(hold ? 'mousedown' : 'mouseup', 2);
      }
      if (kind !== 'push') done = '';
      if (phase === 'play' && kind === 'push' && !done && Number(left) < 0.05) {
        done = 'yes';
        send('mousedown', 0);
        send('mouseup', 0);
      }
      requestAnimationFrame(look);
    };
    look();
  });
  for (let i = 0; i < 6; i += 1) {
    await page.waitForTimeout(1300);
    await shot(`play-${i}`);
  }
  await expect(hud).toHaveAttribute('data-state', /^down\|/, {
    timeout: 120_000,
  });
  await shot('slam');
  // The twenty blind presses may have cost a round; two are needed all the same.
  await expect(hud).toHaveAttribute('data-state', /^ask\|easy\|2-/, {
    timeout: 120_000,
  });
  await shot('shake');
  await expect(page.getByTestId('mg-option-3')).toBeVisible();
  await page.keyboard.press('Digit3');
  await expect(page.getByTestId('mg-result')).toContainText('1 of 1 match won');
  await expect(page.getByTestId('mg-leaks')).toHaveText(
    'bodies 0 colliders 0 objects 0',
  );
  expect(errors).toEqual([]);
});

test('on a slow line the match waits for the other one', async ({ page }) => {
  test.setTimeout(180_000);
  // No student arrives before the line works again.
  let works = () => {};
  const line = new Promise<void>((done) => (works = done));
  await page.route(/people\/student_/, async (route) => {
    await line;
    await route.continue();
  });
  await startNewGame(page);
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await phone.getByTestId('go-armwrestling').click();
  await phone.getByTestId('now-armwrestling').click();
  await page.waitForTimeout(3000);
  await page.keyboard.press('KeyP');
  await phone.getByRole('tab', { name: 'Games' }).click();
  await phone.getByTestId('play-armwrestling-medium').click();
  await startCard(page);
  const hud = page.getByTestId('minigame-hud');
  await expect(hud).toContainText('is coming…', { timeout: 30_000 });
  await page.waitForTimeout(3000);
  await expect(hud).toHaveAttribute('data-state', /^ready\|medium\|0-0/);
  works();
  await expect(hud).not.toContainText('is coming…', { timeout: 30_000 });
  await expect(hud).toHaveAttribute('data-state', /^play\|medium/);
  if (process.env.SHOTS) {
    await page.waitForTimeout(5000);
    await page.screenshot({ path: 'reference/out/arm-late.png' });
  }
});
