import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { canvasOnly, startCricket, startNewGame } from './helpers';

// A match at night, on the dark ground and under all floodlights: the ground
// gets really bright, the sky stays black, and the campus is as before afterwards.

interface Shot {
  /** Mean luminance (0..1) of the lower part of the picture: the ground. */
  ground: number;
  /** The same at the upper edge: the sky. */
  sky: number;
  /** Small picture, to compare two moments. */
  small: number[];
}

/** What the canvas shows now. */
async function look(page: Page): Promise<Shot> {
  const png = (
    await page.locator('canvas').first().screenshot(canvasOnly)
  ).toString('base64');
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 18;
    const pen = c.getContext('2d')!;
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(image, 0, 0, 32, 18);
    const { data: px } = pen.getImageData(0, 0, 32, 18);
    const small: number[] = [];
    for (let i = 0; i < px.length; i += 4)
      small.push(
        (0.2126 * px[i]! + 0.7152 * px[i + 1]! + 0.0722 * px[i + 2]!) / 255,
      );
    const mean = (from: number, to: number) => {
      const part = small.slice(from * 32, to * 32);
      return part.reduce((a, b) => a + b, 0) / part.length;
    };
    return { ground: mean(11, 17), sky: mean(0, 2), small };
  }, png);
}

const count = async (page: Page, id: string) =>
  Number(
    ((await page.getByTestId(id).textContent()) ?? '').replace(/[^\d.]/g, ''),
  );

/** Chooses the light of the running match, or takes it away again. */
const light = (page: Page, to: 'dark' | 'lit' | 'off') =>
  page.evaluate(async (to) => {
    const w = window as unknown as { __light?: () => void };
    w.__light?.();
    if (to === 'off') return;
    const at = (path: string) => import(/* @vite-ignore */ path);
    const { lightUp } = await at('/src/minigames/cricket/night.ts');
    const { sessionRef } = await at('/src/state/minigame-store.ts');
    const match = sessionRef.current;
    // Everybody stands still, so that both pictures show the same moment.
    match.update = () => {};
    w.__light = lightUp(match.ground, to, match.stage.root) as () => void;
  }, to);

test('the floodlights make the ground bright and leave the campus as it was', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 800, height: 450 });
  await page.routeWebSocket(/.*/, () => {});
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startNewGame(page);
  await page.getByRole('checkbox', { name: 'Labels' }).uncheck();
  await page.evaluate(async () => {
    const path = '/src/state/clock-store.ts';
    const { gameClock } = await import(/* @vite-ignore */ path);
    gameClock.minutes = 21.5 * 60;
    gameClock.paused = true;
  });
  await page.getByLabel('Task target').fill('area:cricket-ground');
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await page.waitForTimeout(3000);
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
  });
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await phone.getByTestId('play-cricket-batting').click();
  await startCricket(page);
  await page.waitForTimeout(1500);

  const seen = {} as Record<'dark' | 'lit' | 'again', Shot>;
  const calls: number[] = [];
  for (const [name, to] of [
    ['dark', 'dark'],
    ['lit', 'lit'],
    ['again', 'off'],
  ] as const) {
    await light(page, to);
    await page.waitForTimeout(2500);
    seen[name] = await look(page);
    calls.push(await count(page, 'draw-calls'));
    console.log(
      `M23 night ${name}: ground ${seen[name].ground.toFixed(3)}, sky ${seen[name].sky.toFixed(3)}, ${calls.at(-1)} calls, ${await count(page, 'fps')} fps`,
    );
  }
  // 2.5 until the dark campus itself got lighter (30 December 2026).
  expect(seen.lit.ground / seen.dark.ground).toBeGreaterThan(2);
  expect(Math.abs(seen.lit.sky - seen.dark.sky)).toBeLessThan(0.12);
  expect(calls[1]! - calls[0]!).toBeLessThanOrEqual(3);
  // Nothing of the light stays behind.
  const change = seen.dark.small.map((v, i) =>
    Math.abs(v - seen.again.small[i]!),
  );
  expect(change.reduce((a, b) => a + b, 0) / change.length).toBeLessThan(0.01);
  expect(errors).toEqual([]);
});
