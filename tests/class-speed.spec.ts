import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startNewGame } from './helpers';

// The class comes in behind the start card, piece by piece. Times depend on the
// computer, so they are only written down here; the counts have to be right.

test.use({ viewport: { width: 1280, height: 720 } });

const start = (page: Page, id: string, mode: string) =>
  page.evaluate(
    async ([id, mode]) => {
      const path = '/src/state/minigame-store.ts';
      const { useMiniGameStore } = (await import(path)) as {
        useMiniGameStore: {
          getState: () => { start: (id: string, mode: string) => void };
        };
      };
      useMiniGameStore.getState().start(id, mode);
    },
    [id, mode] as const,
  );

interface Seen {
  mates: number;
  shown: number;
  shades: number;
  here: boolean;
}
/** The class of the running game; undefined while it is still loading. */
const seen = (page: Page) =>
  page.evaluate(async (): Promise<Seen | undefined> => {
    const path = '/src/state/minigame-store.ts';
    interface Part {
      name: string;
      castShadow: boolean;
    }
    interface Game {
      stage?: {
        here: boolean;
        mates: {
          rig: {
            group: {
              visible: boolean;
              traverse: (f: (o: Part) => void) => void;
            };
          };
        }[];
      };
    }
    const { sessionRef } = (await import(path)) as {
      sessionRef: {
        // Attendance rush comes with another loader than the seated games.
        current?: { real?: Game; inner?: Game };
      };
    };
    const { current } = sessionRef;
    const stage = (current?.real ?? current?.inner)?.stage;
    if (!stage) return undefined;
    let shades = 0;
    for (const m of stage.mates)
      m.rig.group.traverse((o) => {
        if (o.name.startsWith('person:') && o.castShadow) shades += 1;
      });
    return {
      mates: stage.mates.length,
      shown: stage.mates.filter((m) => m.rig.group.visible).length,
      shades,
      here: stage.here,
    };
  });

for (const [id, mode, shades] of [
  ['paperthrow', 'round', 3],
  ['quiz', 'surprise', 6],
  ['attendance', 'arrows', undefined],
] as const)
  test(`${id}: the card is there first, then the whole class`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.routeWebSocket(/.*/, () => {});
    await startNewGame(page);
    await page.getByLabel('Task target').fill('space:C-1-CS1');
    await page.getByRole('button', { name: 'Go', exact: true }).click();
    await page.waitForTimeout(700);
    await page.evaluate(() => {
      const w = window as unknown as { __longest: number };
      w.__longest = 0;
      let last = performance.now();
      const tick = (now: number) => {
        w.__longest = Math.max(w.__longest, now - last);
        last = now;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await start(page, id, mode);
    await expect(page.getByTestId('start-card')).toBeVisible();
    await expect
      .poll(async () => (await seen(page))?.here, { timeout: 60_000 })
      .toBe(true);
    const now = (await seen(page))!;
    expect(now.mates).toBeGreaterThan(8);
    expect(now.shown).toBe(now.mates);
    if (shades)
      await expect.poll(async () => (await seen(page))?.shades).toBe(shades);
    console.log(
      id,
      now,
      'longest frame (ms)',
      await page.evaluate(() =>
        Math.round((window as unknown as { __longest: number }).__longest),
      ),
    );
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('mg-leaks')).toHaveText(
      'bodies 0 colliders 0 objects 0',
    );
    expect(errors).toEqual([]);
  });
