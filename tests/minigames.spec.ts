import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { chooseMove } from '../src/minigames/chess/engine';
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

/** Empty when it is gone: a game may end between two looks. */
const text = async (page: Page, id: string) =>
  (
    (await page
      .getByTestId(id)
      .textContent({ timeout: 5000 })
      .catch(() => '')) ?? ''
  ).trim();

async function setup(page: Page) {
  // Files saved while a test runs must not reload its page.
  await page.routeWebSocket(/.*/, () => {});
  await page.addInitScript(() => {
    localStorage.setItem(
      'fast-lahore.settings.v1',
      JSON.stringify({ graphics: 'low', volume: 0.8, clock: 'fast' }),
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
  // Counted before the phone opens: the open phone listens too.
  const count = await listeners(page);
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  const button = phone.getByTestId(`play-${id}-${mode}`);
  await expect(button).toBeEnabled();
  await page.waitForTimeout(300);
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
  chess: 'space:A-G-STUDENTCENTRE',
  ludo: 'space:A-G-STUDENTCENTRE',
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

/**
 * The dev readout lies over the board games' panel: let clicks through. Not
 * with addStyleTag, which brings listeners of its own into the count.
 */
const uncover = (page: Page) =>
  page.evaluate(() => {
    const style = document.createElement('style');
    style.textContent = '.dev-overlay { pointer-events: none; opacity: 0; }';
    document.head.append(style);
  });

/** Chess says `phase|player's colour|moving or still|FEN`, ludo `phase|whose turn|roll|tokens`. */
const board = async (page: Page) =>
  (
    (await page.getByTestId('minigame-hud').getAttribute('data-state')) ?? ''
  ).split('|');

test('chess: a whole game against the computer, with mouse and keyboard', async ({
  page,
}) => {
  test.setTimeout(420_000);
  const errors = await setup(page);
  await goTo(page, VENUES.chess!);
  const before = await play(page, 'chess', 'easy');
  await uncover(page);
  await page.getByTestId('mg-option-1').click(); // White
  const myTurn = async () => {
    await expect
      .poll(
        async () => {
          const [phase, , moving, fen] = await board(page);
          return phase !== 'play' || (moving === 'still' && / w /.test(fen!));
        },
        { timeout: 30_000, intervals: [60] },
      )
      .toBe(true);
    return board(page);
  };
  await myTurn();
  await expect(page.getByTestId('mg-status')).toHaveText('Move 1');
  // First move with the mouse: e2 to e4.
  await page.mouse.click(328, 279);
  await page.waitForTimeout(200);
  await page.mouse.click(337, 222);
  await expect
    .poll(async () => (await board(page))[3], { timeout: 10_000 })
    .toContain('/4P3/');
  await expect(page.getByTestId('mg-moves')).toContainText('1. e4');
  await page.screenshot({ path: 'test-results/m11-chess.png' });
  // The rest with the keyboard, as our own engine advises.
  await page.keyboard.press('Enter'); // shows the cursor, on e4
  let at: [file: number, rank: number] = [4, 3];
  const walk = async (square: string) => {
    const goal: [number, number] = [
      'abcdefgh'.indexOf(square[0]!),
      Number(square[1]) - 1,
    ];
    for (const [axis, plus, minus] of [
      [0, 'ArrowRight', 'ArrowLeft'],
      [1, 'ArrowUp', 'ArrowDown'],
    ] as const)
      for (
        ;
        at[axis] !== goal[axis];
        at[axis] += Math.sign(goal[axis] - at[axis])
      )
        await page.keyboard.press(goal[axis] > at[axis] ? plus : minus);
    at = goal;
    await page.keyboard.press('Enter');
  };
  for (let n = 0; n < 90; n += 1) {
    const [phase, , , fen] = await myTurn();
    if (phase !== 'play') break;
    const { move } = chooseMove(
      { fen: fen!, moves: [], level: 'hard', seed: n + 1 },
      { ms: 250 },
    )!;
    await walk(move.slice(0, 2));
    await walk(move.slice(2, 4));
    if (move.length > 4) await page.keyboard.press('Digit1');
    await expect
      .poll(async () => (await board(page))[3], { timeout: 10_000 })
      .not.toBe(fen);
  }
  await expect(page.getByTestId('mg-score')).toHaveText('Checkmate: you won');
  await page.screenshot({ path: 'test-results/m11-chess-mate.png' });
  await page.getByRole('button', { name: 'Leave the table' }).click();
  await expectClean(page, 'chess', 'finished', before);
  await expect(page.getByTestId('mg-result')).toContainText('you won');
  expect(errors).toEqual([]);
});

test('ludo: a whole quick game to its result', async ({ page }) => {
  test.setTimeout(420_000);
  const errors = await setup(page);
  await goTo(page, VENUES.ludo!);
  const before = await play(page, 'ludo', 'quick');
  await uncover(page);
  await page.keyboard.press('KeyF'); // faster
  await expect(page.getByTestId('mg-act-fast')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const started = Date.now();
  let rolls = 0;
  for (;;) {
    const [phase, colour] = await board(page);
    if (phase === 'over') break;
    expect(Date.now() - started, 'the game comes to an end').toBeLessThan(
      330_000,
    );
    if (phase === 'roll' && colour === 'red') {
      if (rolls === 0) await page.getByTestId('mg-act-roll').click();
      else await page.keyboard.press('Space');
      rolls += 1;
      if (rolls === 3)
        await page.screenshot({ path: 'test-results/m11-ludo.png' });
    } else if (phase === 'choose') await page.keyboard.press('Enter');
    await page.waitForTimeout(80);
  }
  expect(rolls).toBeGreaterThan(5);
  await expect(page.getByTestId('mg-question')).toHaveText('Another game?');
  await page.keyboard.press('Digit2');
  await expectClean(page, 'ludo', 'finished', before);
  await expect(page.getByTestId('mg-result')).toContainText('won');
  expect(errors).toEqual([]);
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
    ['chess', 'hard'],
    ['ludo', 'four'],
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
