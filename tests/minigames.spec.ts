import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { chooseMove } from '../src/minigames/chess/engine';
import {
  hasCard,
  hasPause,
  isRally,
  leaveByMenu,
  leaveCricket,
  startBasketball,
  startCard,
  startCricket,
  startFutsal,
  startNewGame,
  startRally,
  putAway,
} from './helpers';

// M11 acceptance: each mini-game starts, plays, ends and exits cleanly; Esc
// always exits; no leaked listeners, physics bodies or scene objects.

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
    const w = window as unknown as {
      __listeners: number;
      __shown: Set<WeakRef<Element>>;
    };
    w.__listeners = 0;
    /** Films and drawn pictures that React listens to. */
    w.__shown = new Set();
    const known = new WeakSet<object>();
    const add = EventTarget.prototype.addEventListener;
    const remove = EventTarget.prototype.removeEventListener;
    const seen = new WeakMap<object, Set<string>>();
    // What React adds to a picture ("load", "error", also in the drawn arch of a
    // card) or a film goes with the element; "ten games" below proves that it does.
    // On the body React listens once and for good, when the first sign with keys
    // or tutorial is drawn there; the game itself adds nothing to it.
    EventTarget.prototype.addEventListener = function (type, fn, opts) {
      if (
        (this instanceof HTMLVideoElement || this instanceof SVGImageElement) &&
        !known.has(this)
      ) {
        known.add(this);
        w.__shown.add(new WeakRef(this));
      }
      if (
        fn &&
        !(this instanceof HTMLImageElement) &&
        !(this instanceof SVGImageElement) &&
        !(this instanceof HTMLMediaElement) &&
        !(this instanceof HTMLBodyElement)
      ) {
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
  if (id === 'basketball') await startBasketball(page);
  if (hasCard(id)) await startCard(page);
  await expect(page.getByTestId('minigame-hud')).toBeVisible();
  if (id === 'cricket') await startCricket(page);
  if (id === 'futsal') await startFutsal(page);
  if (isRally(id)) await startRally(page);
  await expect(page.getByTestId('mg-status')).not.toHaveText('Starting…');
  return count;
}

async function expectClean(
  page: Page,
  id: string,
  how: 'finished' | 'exited',
  before: number,
  /** What the result card says. */
  says?: string,
) {
  await expect(page.getByTestId('mg-last')).toHaveText(`${id}:${how}`);
  await expect(page.getByTestId('mg-leaks')).toHaveText(
    'bodies 0 colliders 0 objects 0',
  );
  await expect(page.getByTestId('minigame-hud')).toBeHidden();
  // The open result card follows the mouse and the window; closed it leaves nothing.
  if (says) await expect(page.getByTestId('mg-result')).toContainText(says);
  if (how === 'finished') await putAway(page);
  await expect.poll(() => listeners(page)).toBe(before);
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
  chess: 'space:A-G-STUDENTCENTRE',
};

test.describe('each mini-game plays to the end and exits cleanly', () => {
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
    await expectClean(
      page,
      'bookhunt',
      'finished',
      before,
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
      await page.screenshot({ path: `test-results/m11-${id}-${mode}.png` });
      await expectClean(page, id, 'finished', before);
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

/** Chess says `phase|player's colour|moving or still|FEN`. */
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
  // Again if the view was still on its way to the board (slow computers).
  await expect(async () => {
    await page.mouse.click(357, 377);
    await page.waitForTimeout(200);
    await page.mouse.click(357, 342);
    await expect
      .poll(async () => (await board(page))[3], { timeout: 3000 })
      .toContain('/4P3/');
  }).toPass({ timeout: 20_000 });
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
  await expectClean(page, 'chess', 'finished', before, 'you won');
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
    ['bookhunt', 'timed'],
    ['chess', 'hard'],
  ] as const) {
    await goTo(page, VENUES[id]!);
    const before = await play(page, id, mode);
    await page.waitForTimeout(1500);
    if (hasCard(id)) await leaveByMenu(page);
    else await page.keyboard.press('Escape');
    if (hasPause(id)) await leaveCricket(page);
    await expectClean(page, id, 'exited', before);
    // Esc left the game only: no pause menu opened.
    await expect(page.getByRole('dialog', { name: 'Pause menu' })).toBeHidden();
    await putAway(page);
  }
  expect(errors).toEqual([]);
});

test('ten games one after the other: nothing at all grows', async ({
  page,
}) => {
  test.setTimeout(420_000);
  const errors = await setup(page);
  const browser = await page.context().newCDPSession(page);
  // Films and pictures too, on the page or not: what the browser itself still holds.
  const held = async () => {
    await page.waitForTimeout(500);
    for (let i = 0; i < 2; i += 1)
      await browser.send('HeapProfiler.collectGarbage');
    return page.evaluate(() => {
      const w = window as unknown as {
        __listeners: number;
        __shown: Set<WeakRef<Element>>;
      };
      const there = [...w.__shown].flatMap((r) => r.deref() ?? []);
      return {
        films: there.filter((e) => e instanceof HTMLVideoElement).length,
        pictures: there.filter((e) => e instanceof SVGImageElement).length,
        listeners: w.__listeners,
        /** All that ever were, so that a count of nothing proves nothing. */
        ever: w.__shown.size,
      };
    });
  };
  // An offer ("It's raining. Try Rain dash?") that comes meanwhile listens for its Y.
  await page.evaluate(async () => {
    const path = '/src/state/invite-store.ts';
    const { useInviteStore } = await import(/* @vite-ignore */ path);
    useInviteStore.getState().rest(3_600_000);
  });
  await goTo(page, VENUES.bookhunt!);
  const counts: Awaited<ReturnType<typeof held>>[] = [];
  for (let n = 0; n < 10; n += 1) {
    const before = await play(page, 'bookhunt', 'timed');
    await leaveByMenu(page);
    await expectClean(page, 'bookhunt', 'exited', before);
    await putAway(page);
    counts.push(await held());
  }
  // The first rounds may bring what stays for good.
  const [, , early] = counts,
    late = counts[9]!;
  expect(late.ever).toBeGreaterThan(early!.ever);
  expect(late.films).toBeLessThanOrEqual(early!.films);
  expect(late.pictures).toBeLessThanOrEqual(early!.pictures);
  expect(late.listeners).toBeLessThanOrEqual(early!.listeners);
  expect(errors).toEqual([]);
});
