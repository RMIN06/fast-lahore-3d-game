import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startNewGame } from './helpers';

// The cricket match in the real game: questions, bowling with the bar, batting
// with aim and calls, and nothing left on the page afterwards.

const SHOTS = Boolean(process.env.SHOTS);
test.use({
  viewport: SHOTS ? { width: 1920, height: 1080 } : { width: 800, height: 450 },
});

const text = async (page: Page, id: string) =>
  (
    (await page
      .getByTestId(id)
      .textContent({ timeout: 1500 })
      .catch(() => '')) ?? ''
  ).trim();

async function begin(page: Page, mode: string) {
  await page.routeWebSocket(/.*/, () => {});
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startNewGame(page, SHOTS ? { graphics: 'medium' } : {});
  await page.getByRole('checkbox', { name: 'Labels' }).uncheck();
  await page.getByLabel('Task target').fill('area:cricket-ground');
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await page.waitForTimeout(1500);
  const before = await numbers(page);
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await phone.getByTestId(`play-cricket-${mode}`).click();
  await expect(page.getByTestId('mg-id')).toHaveText(`cricket:${mode}`);
  if (SHOTS)
    await page.addStyleTag({
      content: '.dev-overlay { pointer-events: none; opacity: 0; }',
    });
  return { errors, before };
}
/** The numbers of the panel in development. */
const numbers = async (page: Page) =>
  `${await text(page, 'fps')} fps, ${await text(page, 'draw-calls')} calls, ${await text(page, 'triangles')} triangles`;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `reference/out/game-${name}.png` });
};

/**
 * One ball as a person bowls it: hold, watch the needle, let go in the green.
 * The page lets go itself, because a command from outside comes too late.
 * Returns how long the button was held, where the needle stopped and the
 * longest picture meanwhile (s).
 */
async function bowl(page: Page, n: number) {
  await page.keyboard.press(`Digit${1 + (n % 4)}`);
  return page.evaluate(
    () =>
      new Promise<{
        held: number;
        slip: number;
        said: string;
        longest: number;
      }>((resolve) => {
        const canvas = document.querySelector('canvas')!;
        const send = (type: string) => {
          const e = new MouseEvent(type, { button: 0, bubbles: true });
          canvas.dispatchEvent(e);
          return e.timeStamp;
        };
        const at = () => {
          const needle = document.querySelector<HTMLElement>('.is-needle')!;
          return (parseFloat(needle.style.left) / 100) * 1.2 - 0.9;
        };
        const from = send('mousedown');
        let longest = 0;
        let last = performance.now();
        const watch = () => {
          const now = performance.now();
          longest = Math.max(longest, (now - last) / 1000);
          last = now;
          if (performance.now() - from < 1000 || at() < -0.012)
            return requestAnimationFrame(watch);
          const held = (send('mouseup') - from) / 1000;
          const said = () =>
            document.querySelector('[data-testid="cricket-word"]')!
              .textContent ?? '';
          setTimeout(
            () => resolve({ held, slip: at(), said: said(), longest }),
            150,
          );
        };
        requestAnimationFrame(watch);
      }),
  );
}

test('bowling: two overs with the bar, to the end', async ({ page }) => {
  test.setTimeout(420_000);
  const { errors, before } = await begin(page, 'bowling');
  await page.getByTestId('mg-option-1').click();
  const word = page.getByTestId('cricket-word');
  await expect(page.getByTestId('cricket-title')).toContainText('target');
  await expect(page.getByTestId('cricket-keys')).toContainText('Leg spin');
  const words = new Set<string>();
  let n = 0;
  let exact = 0;
  let during = '';
  const stop = Date.now() + 300_000;
  while (Date.now() < stop && !(await page.getByTestId('mg-result').count())) {
    const now = await word.textContent({ timeout: 800 }).catch(() => '');
    if (now?.startsWith('Set the mark')) {
      await shot(page, `bowl-${n}-a`);
      const { held, slip, said, longest } = await bowl(page, n);
      // The needle shows the real time the button was held. (The game goes
      // slower than the clock while a picture takes longer than 0.1 s.)
      if (longest < 0.09) {
        expect(Math.abs(held - 1.9 - slip)).toBeLessThan(0.02);
        exact += 1;
      }
      expect(said).toMatch(/Perfect|Good ball|Too early|Too late/);
      words.add(said);
      if (n < 4) await page.waitForTimeout(500);
      if (n < 4) await shot(page, `bowl-${n}-b`);
      if (n > 1 && n < 9) during += `${await numbers(page)}; `;
      n += 1;
    } else if (/Replay/.test(await text(page, 'cricket-big-word')))
      await page.mouse.click(400, 260);
    await page.waitForTimeout(60);
  }
  test.info().annotations.push({
    type: 'played',
    description: `${n} balls: ${[...words].join(' | ')}\nbefore ${before}\nwhile playing ${during}`,
  });
  console.info(test.info().annotations.at(-1)!.description);
  expect(exact).toBeGreaterThan(0);
  expect([...words].join()).toMatch(/Perfect|Good ball/);
  await expect(page.getByTestId('mg-last')).toHaveText('cricket:finished');
  await expect(page.getByTestId('mg-result')).toContainText(/win|tie/);
  await expect(page.getByTestId('cricket-screen')).toHaveCount(0);
  await expect(page.getByTestId('mg-leaks')).toHaveText(
    'bodies 0 colliders 0 objects 0',
  );
  expect(errors).toEqual([]);
});

test('a match starts with questions; batting has aim, plan and calls', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { errors } = await begin(page, 'match');
  await expect(page.getByTestId('mg-question')).toContainText('How long');
  await page.getByTestId('mg-option-1').click();
  await expect(page.getByTestId('mg-question')).toContainText('How good');
  await page.getByTestId('mg-option-1').click();
  await expect(page.getByTestId('mg-question')).toContainText('toss');
  await page.getByTestId('mg-option-1').click();
  await expect(page.getByTestId('mg-question')).toContainText(/won the toss/);
  await page.getByTestId('mg-option-1').click();
  await expect(page.getByTestId('cricket-title')).toContainText('of 2');
  await expect(page.getByTestId('cricket-plan')).toBeVisible();
  await shot(page, 'match-first');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('mg-last')).toHaveText('cricket:exited');
  await expect(page.getByTestId('cricket-screen')).toHaveCount(0);

  // Batting: turn the aim with D, click with the closing ring.
  await page
    .getByTestId('mg-result')
    .getByRole('button', { name: 'Close' })
    .click();
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await phone.getByTestId('play-cricket-batting').click();
  await expect(page.getByTestId('cricket-title')).toContainText('You 0/0');
  const { met, called } = await page.evaluate(
    () =>
      new Promise<{ met: string; called: string }>((resolve) => {
        const canvas = document.querySelector('canvas')!;
        const say = (id: string) =>
          document.querySelector(`[data-testid="cricket-${id}"]`)
            ?.textContent ?? '';
        const mouse = (type: string) =>
          canvas.dispatchEvent(
            new MouseEvent(type, { button: 0, bubbles: true }),
          );
        const key = (type: string, code: string) =>
          window.dispatchEvent(new KeyboardEvent(type, { code }));
        const from = performance.now();
        let met = '',
          called = '',
          last = 0;
        const watch = () => {
          const screen = document.querySelector<HTMLElement>('.cricket-screen');
          const now = performance.now();
          if (!screen || now - from > 90_000 || (met && called))
            return resolve({ met, called });
          const due = screen.dataset.due;
          if (due && Number(due) < 0.012) {
            mouse('mousedown');
            mouse('mouseup');
          }
          if (/Perfect|A little/.test(say('word'))) met = say('word');
          const call = say('call');
          if (call) called = call;
          if (/YES/.test(call) && now - last > 400) {
            last = now;
            key('keydown', 'KeyW');
            key('keyup', 'KeyW');
          }
          requestAnimationFrame(watch);
        };
        requestAnimationFrame(watch);
      }),
  );
  await shot(page, 'bat-call');
  console.info(`met: ${met}; partner: ${called}`);
  expect(met).toMatch(/Perfect|A little/);
  expect(called).not.toBe('');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('mg-leaks')).toHaveText(
    'bodies 0 colliders 0 objects 0',
  );
  expect(errors).toEqual([]);
});
