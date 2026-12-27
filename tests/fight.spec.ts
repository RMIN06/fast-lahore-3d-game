import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { Fight } from '../src/fight/fight';
import type { Person } from '../src/fight/rules';
import { startNewGame } from './helpers';

// M23: R, C and Z on the campus: one man is hit, a guard comes, one notice, and
// everybody walks on. Beside the Masjid nothing happens.

test.use({ viewport: { width: 960, height: 540 } });

/** What the development build shows of the fight (`window.__fight`). */
interface Shown {
  fight: Fight;
  men(): Person[];
  why(at: [number, number, number]): string | undefined;
}
type Handle = Window & { __fight?: Shown };

const notices = (page: Page) =>
  page.evaluate(async () => {
    const path = '/src/state/conduct-store.ts';
    const m = (await import(/* @vite-ignore */ path)) as {
      useConductStore: typeof import('../src/state/conduct-store').useConductStore;
    };
    return m.useConductStore.getState().notices;
  });
const on = (page: Page) =>
  page.evaluate(() => (window as Handle).__fight!.fight.on);

/** Comes up to a man where one may fight and hits him; most of them walk, so in one go. */
const hitAMan = (page: Page) =>
  page.evaluate(async () => {
    const path = '/src/state/player-store.ts';
    const m = (await import(/* @vite-ignore */ path)) as {
      usePlayerStore: typeof import('../src/state/player-store').usePlayerStore;
    };
    const frames = async (n: number) => {
      for (let i = 0; i < n; i += 1)
        await new Promise((r) => requestAnimationFrame(r));
    };
    const f = (window as Handle).__fight!;
    const until = performance.now() + 90_000;
    while (!f.fight.on && performance.now() < until) {
      const man = f.men().find((p) => f.why([...p.at]) === undefined);
      if (!man) {
        await frames(5);
        continue;
      }
      const [x, y, z] = man.at;
      // On the side he looks to.
      m.usePlayerStore.getState().requestTeleport({
        position: [
          x - Math.sin(man.yaw) * 0.85,
          y,
          z - Math.cos(man.yaw) * 0.85,
        ],
        yaw: man.yaw + Math.PI,
      });
      await frames(2);
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' }));
      const next = performance.now() + 700;
      while (!f.fight.on && performance.now() < next) await frames(1);
    }
    return f.fight.on;
  });

test('one man is hit, one blow is dodged, a guard comes, one notice, all walk on', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startNewGame(page, { body: 'Male' });
  await page.waitForFunction(() => Boolean((window as Handle).__fight));
  expect(await hitAMan(page)).toBe(true);
  await expect(page.getByTestId('fight-hud')).toContainText('dodge');
  await expect(page.getByTestId('fight-bar')).toBeVisible();

  // Z once the own blow is over (the game forgets a key that comes earlier);
  // the jump is short, so every picture is looked at.
  const jumped = await page.evaluate(async () => {
    const { fight } = (window as Handle).__fight!;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const until = performance.now() + 5000;
    while (!fight.free && performance.now() < until) await frame();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ' }));
    while (performance.now() < until) {
      if (fight.own?.act.startsWith('fight.dodge')) return true;
      await frame();
    }
    return false;
  });
  expect(jumped).toBe(true);

  await expect.poll(() => notices(page), { timeout: 90_000 }).toBe(1);
  expect(await on(page)).toBe(false);
  await expect(page.getByTestId('fight-hud')).toHaveCount(0);
  // Nobody stays on the ground or beside his plan, and it stays at one notice.
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const { fight, men } = (window as Handle).__fight!;
          return men().filter((p) => fight.person(p.id, p.at)).length;
        }),
      { timeout: 90_000 },
    )
    .toBe(0);
  expect(await notices(page)).toBe(1);
  expect(errors).toEqual([]);
});

test('beside the Masjid no fist starts', async ({ page }) => {
  test.setTimeout(120_000);
  await startNewGame(page, { body: 'Male' });
  await page.waitForFunction(() => Boolean((window as Handle).__fight));
  const why = await page.evaluate(async () => {
    const path = '/src/world/campus.ts';
    const m = (await import(/* @vite-ignore */ path)) as {
      loadedCampus: typeof import('../src/world/campus').loadedCampus;
    };
    const masjid = m.loadedCampus.campus.areas.find(
      (a) => a.kind === 'masjid',
    )!.polygon!;
    const n = masjid.length;
    const x = masjid.reduce((s, p) => s + p[0], 0) / n,
      z = masjid.reduce((s, p) => s + p[1], 0) / n;
    const store = '/src/state/player-store.ts';
    const { usePlayerStore } = (await import(/* @vite-ignore */ store)) as {
      usePlayerStore: typeof import('../src/state/player-store').usePlayerStore;
    };
    usePlayerStore.getState().requestTeleport({ position: [x, 0, z], yaw: 0 });
    return (window as Handle).__fight!.why([x, 0, z]);
  });
  expect(why).toBeTruthy();
  await page.waitForTimeout(500);
  await page.keyboard.press('r');
  await page.waitForTimeout(400);
  expect(
    await page.evaluate(() => (window as Handle).__fight!.fight.swings),
  ).toBe(false);
  expect(await notices(page)).toBe(0);
});

test('a woman as the own figure: the keys do nothing', async ({ page }) => {
  test.setTimeout(120_000);
  await startNewGame(page, { body: 'Female' });
  await page.waitForFunction(() => Boolean((window as Handle).__fight));
  for (const key of ['r', 'c', 'z']) await page.keyboard.press(key);
  await page.waitForTimeout(300);
  expect(
    await page.evaluate(() => (window as Handle).__fight!.fight.busy),
  ).toBe(false);
});
