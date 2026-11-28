import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { startNewGame } from './helpers';

// M11 acceptance: each mini-game starts, plays, ends and exits cleanly; Esc
// always exits; no leaked listeners, physics bodies or scene objects.

interface Q {
  text: string;
  options: string[];
  answer: number;
}
const bank = JSON.parse(
  readFileSync(new URL('../data/minigames.json', import.meta.url), 'utf8'),
) as { quiz: Q[]; labdebug: Q[] };

test.use({ viewport: { width: 800, height: 450 } });

const text = async (page: Page, id: string) =>
  ((await page.getByTestId(id).textContent()) ?? '').trim();

async function setup(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'fast-lahore.settings.v1',
      JSON.stringify({ graphics: 'low', volume: 0.8 }),
    );
    // Count every DOM listener on the page (net adds minus removes).
    const w = window as unknown as { __listeners: number };
    w.__listeners = 0;
    const add = EventTarget.prototype.addEventListener;
    const remove = EventTarget.prototype.removeEventListener;
    const seen = new WeakMap<object, Set<string>>();
    EventTarget.prototype.addEventListener = function (type, fn, opts) {
      if (fn) {
        const set = seen.get(fn) ?? new Set<string>();
        const key = `${type}`;
        if (!set.has(key)) {
          set.add(key);
          seen.set(fn, set);
          w.__listeners += 1;
        }
      }
      return add.call(this, type, fn, opts);
    };
    EventTarget.prototype.removeEventListener = function (type, fn, opts) {
      const set = fn ? seen.get(fn) : undefined;
      if (set?.delete(`${type}`)) w.__listeners -= 1;
      return remove.call(this, type, fn, opts);
    };
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startNewGame(page);
  await page.getByRole('checkbox', { name: 'Labels' }).uncheck();
  await page.mouse.move(400, 260);
  return errors;
}

async function goTo(page: Page, target: string) {
  await page.getByLabel('Task target').fill(target);
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await page.waitForTimeout(700);
}

const listeners = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __listeners: number }).__listeners,
  );

async function play(page: Page, id: string, mode: string) {
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  const button = phone.getByTestId(`play-${id}-${mode}`);
  await expect(button).toBeEnabled();
  await page.waitForTimeout(300);
  const count = await listeners(page);
  await button.click();
  await expect(phone).toBeHidden();
  await expect(page.getByTestId('mg-id')).toHaveText(`${id}:${mode}`);
  await expect(page.getByTestId('minigame-hud')).toBeVisible();
  await expect(page.getByTestId('mg-status')).not.toHaveText('Starting…');
  return count;
}

async function expectClean(
  page: Page,
  id: string,
  how: 'finished' | 'exited',
  before: number,
) {
  await expect(page.getByTestId('mg-last')).toHaveText(`${id}:${how}`);
  await expect(page.getByTestId('mg-leaks')).toHaveText(
    'bodies 0 colliders 0 objects 0',
  );
  await expect(page.getByTestId('minigame-hud')).toBeHidden();
  expect(await listeners(page)).toBe(before);
}

/** Press (and hold) the left mouse button, as the games expect. */
async function click(page: Page, holdMs = 120) {
  await page.mouse.down();
  await page.waitForTimeout(holdMs);
  await page.mouse.up();
}

const VENUES: Record<string, string> = {
  futsal: 'area:futsal',
  cricket: 'area:cricket-ground',
  basketball: 'area:basketball',
  badminton: 'area:badminton',
  tabletennis: 'space:C-B1-TABLETENNIS',
  bookhunt: 'space:E-G-LIBRARY',
  labdebug: 'space:A-G-CSLAB1',
  quiz: 'space:C-1-CS1',
};

test.describe('each mini-game plays to the end and exits cleanly', () => {
  test('class quiz and CS lab debugging puzzle (answers from the data)', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const errors = await setup(page);
    for (const [id, mode, questions] of [
      ['quiz', 'five', bank.quiz],
      ['labdebug', 'four', bank.labdebug],
    ] as const) {
      await goTo(page, VENUES[id]!);
      const before = await play(page, id, mode);
      for (
        let i = 0;
        i < 10 && (await page.getByTestId('mg-question').isVisible());
        i += 1
      ) {
        const shown = await text(page, 'mg-question');
        const q = questions.find((x) => shown.endsWith(x.text))!;
        expect(q, shown).toBeDefined();
        await page.keyboard.press(`Digit${q.answer + 1}`);
        await page.waitForTimeout(400);
      }
      await expectClean(page, id, 'finished', before);
      await expect(page.getByTestId('mg-result')).toContainText(
        id === 'quiz' ? '5 of 5' : '4 of 4',
      );
      await page.screenshot({ path: `test-results/m11-${id}.png` });
      await page
        .getByTestId('mg-result')
        .getByRole('button', { name: 'Close' })
        .click();
    }
    expect(errors).toEqual([]);
  });

  test('library book hunt: find the books by call number', async ({ page }) => {
    test.setTimeout(240_000);
    const errors = await setup(page);
    await goTo(page, VENUES.bookhunt!);
    const before = await play(page, 'bookhunt', 'timed');
    for (
      let i = 0;
      i < 6 && (await page.getByTestId('minigame-hud').isVisible());
      i += 1
    ) {
      const shelf = /shelf (\w+)\)/.exec(await text(page, 'mg-status'))?.[1];
      if (!shelf) break;
      await goTo(page, `shelf:${shelf}`);
      await page.keyboard.press('KeyE');
      await page.waitForTimeout(500);
    }
    await expectClean(page, 'bookhunt', 'finished', before);
    await expect(page.getByTestId('mg-result')).toContainText(
      'Found all 3 books',
    );
    expect(errors).toEqual([]);
  });

  for (const [id, mode, holdMs, limit] of [
    ['cricket', 'batting', 100, 200_000],
    ['basketball', 'freethrows', 700, 200_000],
    ['futsal', 'penalties', 600, 240_000],
    ['badminton', 'quick', 100, 300_000],
    ['tabletennis', 'quick', 100, 300_000],
    ['futsal', 'quick', 600, 420_000],
  ] as const)
    test(`${id} (${mode})`, async ({ page }) => {
      test.setTimeout(limit + 60_000);
      const errors = await setup(page);
      await goTo(page, VENUES[id]!);
      const before = await play(page, id, mode);
      const first = await text(page, 'mg-status');
      // Play: keep pressing (hold for power where the game charges).
      const started = Date.now();
      const statuses = new Set([first]);
      while (
        Date.now() - started < limit &&
        (await page.getByTestId('minigame-hud').isVisible())
      ) {
        if (id === 'futsal' && mode === 'quick') {
          await page.keyboard.down('KeyW');
          await click(page, holdMs);
          await page.keyboard.up('KeyW');
        } else await click(page, holdMs);
        if (await page.getByTestId('mg-status').isVisible())
          statuses.add(await text(page, 'mg-status'));
        await page.waitForTimeout(250);
      }
      expect(statuses.size, 'the game reacted to play').toBeGreaterThan(1);
      await expectClean(page, id, 'finished', before);
      await page.screenshot({ path: `test-results/m11-${id}-${mode}.png` });
      expect(errors).toEqual([]);
    });
});

test('Esc always exits, from every game and mode, leaving nothing behind', async ({
  page,
}) => {
  test.setTimeout(420_000);
  const errors = await setup(page);
  for (const [id, mode] of [
    ['futsal', '3v3'],
    ['futsal', '5v5'],
    ['basketball', 'shootout'],
    ['badminton', 'game'],
    ['tabletennis', 'game'],
    ['cricket', 'batting'],
    ['quiz', 'five'],
    ['labdebug', 'four'],
    ['bookhunt', 'timed'],
  ] as const) {
    await goTo(page, VENUES[id]!);
    const before = await play(page, id, mode);
    await page.waitForTimeout(1500);
    await page.keyboard.press('Escape');
    await expectClean(page, id, 'exited', before);
    // Esc left the game only: no pause menu opened.
    await expect(page.getByRole('dialog', { name: 'Pause menu' })).toBeHidden();
    await page
      .getByTestId('mg-result')
      .getByRole('button', { name: 'Close' })
      .click();
  }
  expect(errors).toEqual([]);
});
