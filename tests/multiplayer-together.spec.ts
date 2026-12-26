import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { solveDialogue } from '../src/systems/dialogue';
import type { DialogueTree } from '../src/systems/task-schema';
import { goToPlace } from './helpers';
import { openFriends, startRooms } from './multiplayer-helpers';

// Games that everybody plays for himself beside the others, and the ordinary
// day on the campus with a friend: cafe, class, phone, prayer, gates, photo.

type Vec3 = [number, number, number];
const SHOTS = '.superpowers/shots';
const json = <T>(path: string) =>
  JSON.parse(
    readFileSync(new URL(`../data/${path}`, import.meta.url), 'utf8'),
  ) as T;
const { quiz } = json<{
  quiz: { text: string; options: string[]; answer: number }[];
}>('minigames.json');
const ORDER = solveDialogue(json<DialogueTree>('dialogue/order.json'))!;

/** Moments in Lahore, as UTC. */
const FRIDAY_NOON = Date.UTC(2026, 2, 20, 8),
  SATURDAY_TEN = Date.UTC(2026, 2, 21, 5),
  SUNDAY_TEN = Date.UTC(2026, 2, 22, 5);

// Two whole games at once: small windows spare the graphics memory.
test.use({ viewport: { width: 960, height: 540 } });

let stop: (() => Promise<void>) | undefined;
test.beforeAll(async () => {
  test.setTimeout(120_000);
  stop = await startRooms();
});
test.afterAll(async () => stop?.());

const setClock = (page: Page, moment: number) =>
  page.evaluate(async (at) => {
    const path = '/src/state/clock-store.ts';
    const { gameClock } = await import(/* @vite-ignore */ path);
    const since = Date.now();
    gameClock.now = () => at + Date.now() - since;
  }, moment);

async function open(
  browser: Parameters<typeof openFriends>[0],
  when: number,
  second: 'Male' | 'Female' = 'Female',
) {
  const friends = await openFriends(browser, 2, {
    games: [{ body: 'Male' }, { body: second, roll: '23L-4321' }],
  });
  const errors: string[] = [];
  for (const page of friends.pages) {
    page.on('pageerror', (e) => errors.push(e.message));
    // Also what the graphics chip says, such as GL_OUT_OF_MEMORY.
    page.on('console', (m) => {
      if (
        m.type() === 'error' ||
        /GL_OUT_OF_MEMORY|CONTEXT_LOST/.test(m.text())
      )
        errors.push(m.text());
    });
    await setClock(page, when);
    await page.evaluate(async () => {
      const door = '/src/multiplayer/open.ts';
      const { useFriendsStore } = await import(/* @vite-ignore */ door);
      await useFriendsStore.getState().open();
      useFriendsStore.getState().close();
    });
  }
  return { ...friends, pages: friends.pages as [Page, Page], errors };
}

const own = (page: Page) =>
  page.evaluate(async () => {
    const at = (path: string) => import(/* @vite-ignore */ path);
    const { usePlayerStore } = await at('/src/state/player-store.ts');
    const { useTaskStore } = await at('/src/state/task-store.ts');
    const { useWorldStore } = await at('/src/state/world-store.ts');
    const { focus, seated } = useTaskStore.getState();
    return {
      position: usePlayerStore.getState().position as Vec3,
      room: useWorldStore.getState().location.spaceId as string | undefined,
      focus: focus?.id as string | undefined,
      seated: seated?.id as string | undefined,
    };
  });
const seen = async (page: Page) =>
  (await page.evaluate(() => window.__friends?.() ?? []))[0];
const apart = (a: readonly number[], b: readonly number[]) =>
  Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!);
const table = (page: Page) => page.getByTestId('shared-table');
const matchOf = (page: Page) =>
  page.evaluate(() => window.__room!.store.getState().match);

/** The leader offers, the friend says yes, both have the game and its table. */
async function begin([a, b]: [Page, Page], game: string, mode: string) {
  await a.evaluate(
    ([g, m]) => window.__room!.store.getState().offerGame(g!, m!, 'each', 8),
    [game, mode],
  );
  await b.waitForFunction(() => window.__room!.store.getState().offer);
  await b.evaluate(() => window.__room!.store.getState().answer(true));
  for (const page of [a, b]) {
    await expect(table(page)).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('mg-score')).not.toHaveText('One moment…', {
      timeout: 60_000,
    });
  }
}

test('quiz: the same questions, both scores on both screens, one final table', async ({
  browser,
}) => {
  test.setTimeout(480_000);
  const { pages, errors, close } = await open(browser, SUNDAY_TEN);
  const [a, b] = pages;
  await begin(pages, 'quiz', 'five');
  const [first, second] = await Promise.all(pages.map(own));
  expect(first!.room).toBeTruthy();
  await expect.poll(async () => (await own(b)).room).toBe((await own(a)).room);
  expect(
    apart((await own(a)).position, (await own(b)).position),
  ).toBeGreaterThan(0.6);
  expect(second).toBeDefined();

  const asked: string[][] = [[], []];
  const answer = async (i: 0 | 1, right: boolean) => {
    const page = pages[i];
    const text = await page.getByTestId('mg-question').innerText();
    asked[i]!.push(text);
    const q = quiz.find((x) => x.text === text)!;
    await page.keyboard.press(
      `Digit${1 + (right ? q.answer : (q.answer + 1) % 4)}`,
    );
    await expect(page.getByText(text, { exact: true })).toBeHidden();
  };
  for (let n = 0; n < 3; n += 1)
    await Promise.all([answer(0, true), answer(1, n === 0)]);
  for (const [page, mine, other] of [
    [a, 3, 1],
    [b, 1, 3],
  ] as const) {
    await expect(table(page).locator('tr', { hasText: 'You' })).toHaveText(
      `You${mine}`,
    );
    await expect(
      table(page).locator('tr', { hasText: 'Friend' }),
    ).toContainText(String(other));
  }
  // Table and teams stand beside the answers, also on a small screen.
  for (const [width, height] of [
    [1366, 768],
    [960, 540],
  ] as const) {
    await a.setViewportSize({ width, height });
    await a.waitForTimeout(1000);
    const side = (await a.getByTestId('friends-side').boundingBox())!;
    const sign = (await a.getByTestId('minigame-hud').boundingBox())!;
    expect(side.x + side.width).toBeLessThanOrEqual(sign.x);
    await a.screenshot({ path: `${SHOTS}/together-quiz-${width}.png` });
  }
  await b.screenshot({ path: `${SHOTS}/together-quiz-b.png` });
  for (let n = 0; n < 2; n += 1) await answer(0, true);
  await expect(a.getByTestId('mg-status')).toContainText(
    'You are done. Waiting for Friend 2',
  );
  await expect(a.getByTestId('mg-result')).toBeHidden();
  for (let n = 0; n < 2; n += 1) await answer(1, false);
  expect(asked[1]).toEqual(asked[0]);

  await expect(a.getByTestId('mg-result')).toContainText('1. You: 5');
  await expect(a.getByTestId('mg-result')).toContainText('2. Friend 2: 1');
  await expect(b.getByTestId('mg-result')).toContainText('1. Friend 1: 5');
  await expect(b.getByTestId('mg-result')).toContainText('2. You: 1');
  await expect(table(b)).toHaveCount(0);
  await a.screenshot({ path: `${SHOTS}/together-quiz-end.png` });
  // The host ends it for the room, and nothing of it is saved.
  for (const page of pages)
    await expect
      .poll(async () => (await matchOf(page)) === undefined, {
        timeout: 15_000,
      })
      .toBe(true);
  expect(errors).toEqual([]);
  await close();
});

test('basketball: ten throws each, side by side', async ({ browser }) => {
  test.setTimeout(480_000);
  const { pages, errors, close } = await open(browser, SUNDAY_TEN);
  await begin(pages, 'basketball', 'freethrows');
  for (const [i, page] of pages.entries())
    await page.evaluate(async (power) => {
      const path = '/src/state/minigame-store.ts';
      const { sessionRef } = await import(/* @vite-ignore */ path);
      const press = (type: string) =>
        window.dispatchEvent(new MouseEvent(type, { button: 0 }));
      let down = false;
      const tick = () => {
        const game = sessionRef.current?.inner?.inner;
        if (!game) return;
        requestAnimationFrame(tick);
        if (down && game.charger.value >= power) {
          press('mouseup');
          down = false;
        } else if (
          !down &&
          game.balls.some((x: { place: string }) => x.place === 'you')
        ) {
          press('mousedown');
          down = true;
        }
      };
      tick();
    }, [0.6, 0.2][i]!);
  // The friend stands on the same spot and is not drawn there.
  for (const page of pages) expect((await seen(page))!.visible).toBe(false);
  await pages[0].waitForTimeout(12_000);
  for (const [i, page] of pages.entries())
    await page.screenshot({ path: `${SHOTS}/together-basketball-${i}.png` });
  for (const page of pages)
    await expect(page.getByTestId('mg-result')).toBeVisible({
      timeout: 240_000,
    });
  const [x, y] = await Promise.all(
    pages.map((p) => p.getByTestId('mg-result').innerText()),
  );
  console.log(x, y);
  const points = (text: string, who: string) =>
    Number(new RegExp(`\\d\\. ${who}: (\\d+)$`, 'm').exec(text)![1]);
  expect(points(x!, 'You')).toBe(points(y!, 'Friend 1'));
  expect(points(y!, 'You')).toBe(points(x!, 'Friend 2'));
  // Afterwards they see each other again, not one in the other.
  await expect
    .poll(async () => (await seen(pages[0]))?.visible, { timeout: 15_000 })
    .toBe(true);
  await expect
    .poll(async () =>
      apart((await own(pages[0])).position, (await own(pages[1])).position),
    )
    .toBeGreaterThan(0.6);
  // Also where he is drawn, a moment later.
  await expect
    .poll(async () =>
      apart((await own(pages[0])).position, (await seen(pages[0]))!.position),
    )
    .toBeGreaterThan(1);
  await pages[0].waitForTimeout(1500);
  await pages[0].screenshot({ path: `${SHOTS}/together-basketball-end.png` });
  expect(errors).toEqual([]);
  await close();
});

// One place for each pair of pages: three places in a row fill the graphics memory.
for (const [game, mode] of [
  ['labdebug', 'four'],
  ['bookhunt', 'timed'],
  ['streetcricket', 'three'],
] as const)
  test(`${game}: starts for both and lets them go`, async ({ browser }) => {
    test.setTimeout(480_000);
    const { pages, errors, close } = await open(browser, SUNDAY_TEN);
    const [a, b] = pages;
    await begin(pages, game, mode);
    await a.waitForTimeout(3000);
    const [p, q] = [await own(a), await own(b)];
    if (game === 'streetcricket') {
      expect((await seen(a))!.visible).toBe(false);
      for (const page of pages) await page.keyboard.press('Digit1');
      await expect(a.getByTestId('mg-status')).toContainText('balls left');
    } else {
      expect(q.room).toBe(p.room);
      expect(apart(p.position, q.position)).toBeGreaterThan(0.6);
      expect(await b.getByTestId('mg-status').innerText()).toContain(
        game === 'labdebug' ? 'Question 1 of 4' : 'Find ',
      );
    }
    if (game === 'bookhunt') {
      const book = async (page: Page) =>
        /Find \S+/.exec(await page.getByTestId('mg-status').innerText())![0];
      expect(await book(b)).toBe(await book(a));
      // Out of the match without Esc, as after a long time in a hidden tab.
      await b.evaluate(() => window.__room!.store.getState().quitMatch());
      await expect(b.getByTestId('mg-result')).toContainText(
        'You left the game.',
      );
      await expect(table(a)).toContainText('(left)');
      await a.keyboard.press('Escape');
      await expect
        .poll(async () => (await matchOf(a)) === undefined)
        .toBe(true);
      expect(errors).toEqual([]);
      return close();
    }
    await a.screenshot({ path: `${SHOTS}/together-${game}.png` });
    await a.keyboard.press('Escape');
    await expect(a.getByTestId('mg-result')).toContainText(
      'You left the game.',
    );
    await expect(table(b)).toContainText('(left)');
    if (game === 'streetcricket') {
      // Who leaves does not stay on the spot where the other one plays on.
      await expect.poll(async () => (await seen(b))!.visible).toBe(true);
      await b.waitForTimeout(1000);
      expect(
        apart((await seen(b))!.position, (await own(b)).position),
      ).toBeGreaterThan(1);
      for (const [i, page] of pages.entries())
        await page.screenshot({ path: `${SHOTS}/together-esc-${i}.png` });
    }
    await b.keyboard.press('Escape');
    for (const page of pages) {
      await expect(table(page)).toHaveCount(0);
      await expect
        .poll(async () => (await matchOf(page)) === undefined)
        .toBe(true);
    }
    expect(errors).toEqual([]);
    await close();
  });

const put = (page: Page, to: { position: Vec3; yaw: number }) =>
  page.evaluate(async (at) => {
    const path = '/src/state/player-store.ts';
    const { usePlayerStore } = await import(/* @vite-ignore */ path);
    usePlayerStore.getState().requestTeleport(at);
  }, to);

/** Places where one sits or prays, two side by side, and where to stand for them. */
const pairs = (page: Page, kind: string, where: string) =>
  page.evaluate(
    async ([k, w]) => {
      const at = (path: string) => import(/* @vite-ignore */ path);
      const { taskData } = await at('/src/state/task-store.ts');
      const { approach } = await at('/src/systems/interaction.ts');
      const { matFor } = await at('/src/systems/npc-prayer.ts');
      interface Place {
        id: string;
        kind: string;
        label: string;
        spaceId?: string;
        position: Vec3;
        yaw: number;
      }
      const all = (taskData().fixtures as Place[]).filter(
        (f) =>
          f.kind === k &&
          (!w || f.spaceId === w) &&
          (k !== 'prayer' || matFor(f, taskData().layouts) === 'male'),
      );
      const stand = (f: Place) => ({
        id: f.id,
        ...(approach(f, 0.9) as { position: Vec3; yaw: number }),
      });
      return all
        .flatMap((f) => {
          const next = all.find((g) => {
            const d = Math.hypot(
              f.position[0] - g.position[0],
              f.position[2] - g.position[2],
            );
            return f !== g && d < 1.2;
          });
          return next ? [[stand(f), stand(next)] as const] : [];
        })
        .slice(0, 24);
    },
    [kind, where] as const,
  );

/** Both take places next to each other; the crowd may have some of them. */
async function takePlaces(pages: [Page, Page], kind: string, where = '') {
  for (const pair of await pairs(pages[0], kind, where)) {
    let free = true;
    for (const [i, page] of pages.entries()) {
      await put(page, pair[i as 0 | 1]);
      free &&= await expect
        .poll(async () => (await own(page)).focus, { timeout: 4000 })
        .toBe(pair[i as 0 | 1].id)
        .then(
          () => true,
          () => false,
        );
    }
    if (!free) continue;
    for (const page of pages) await page.keyboard.press('KeyE');
    await pages[0].waitForTimeout(700);
    const taken = await Promise.all(pages.map(own));
    if (taken.every((o, i) => o.seated === pair[i as 0 | 1].id)) return pair;
    // Somebody of the crowd was quicker.
    for (const [i, page] of pages.entries())
      if (taken[i]!.seated) await page.keyboard.press('KeyE');
  }
  throw new Error(`no two free places of the kind "${kind}"`);
}

const blur = (page: Page) =>
  page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

test('a day together: cafe, class, phone, camera, prayer, gates and the group photo', async ({
  browser,
}) => {
  test.setTimeout(600_000);
  // Two men: women and men pray at places of their own.
  const { pages, errors, close } = await open(browser, FRIDAY_NOON, 'Male');
  const [a, b] = pages;

  // The gates have the same hours for both.
  const gates = (page: Page) =>
    page.evaluate(async () => {
      const path = '/src/state/clock-store.ts';
      const { useClockStore } = await import(/* @vite-ignore */ path);
      return useClockStore.getState().gatesOpen as Record<string, boolean>;
    });
  await expect.poll(async () => (await gates(a))['G-MASJID']).toBe(true);
  await expect.poll(() => gates(b)).toEqual(await gates(a));

  // Both order at the counter of the cafe: the task from the phone.
  for (const page of pages) {
    await page.keyboard.press('KeyP');
    const phone = page.getByRole('dialog', { name: 'Phone' });
    await phone.getByRole('tab', { name: 'Tasks' }).click();
    await phone.getByTestId('start-eat').click();
    await expect(phone).toBeHidden();
    const counter = await page.evaluate(async () => {
      const at = (path: string) => import(/* @vite-ignore */ path);
      const { taskData } = await at('/src/state/task-store.ts');
      const { approach } = await at('/src/systems/interaction.ts');
      const f = taskData().fixtures.find(
        (x: { kind: string; spaceId?: string }) =>
          x.kind === 'counter' && x.spaceId === 'F-G-CAFE',
      );
      return { id: f.id as string, ...approach(f, 1) } as {
        id: string;
        position: Vec3;
        yaw: number;
      };
    });
    await put(page, counter);
    await expect
      .poll(async () => (await own(page)).focus, { timeout: 15_000 })
      .toBe(counter.id);
    await page.keyboard.press('KeyE');
    const talk = page.getByTestId('dialogue');
    await expect(talk).toBeVisible();
    for (const i of ORDER) {
      await page.keyboard.press(`Digit${i + 1}`);
      await page.waitForTimeout(200);
    }
    await expect(talk).toBeHidden();
    await expect(page.getByTestId('task-step-kind')).toHaveText('sit');
  }
  const chairs = await takePlaces(pages, 'seat', 'F-G-CAFE');
  for (const [i, page] of pages.entries()) {
    await expect
      .poll(async () => (await own(page)).seated)
      .toBe(chairs[i as 0 | 1].id);
    await expect
      .poll(async () => (await seen(page))?.state, { timeout: 15_000 })
      .toBe('sit');
  }
  // They talk with a phrase from the keys.
  await blur(a);
  await a.keyboard.press('KeyC');
  await a.keyboard.press('Digit1');
  await expect(b.getByTestId('friends-said')).toContainText(
    'Assalam o Alaikum',
  );
  await b.keyboard.press('KeyV');
  await b.waitForTimeout(1500);
  await b.screenshot({ path: `${SHOTS}/together-cafe.png` });
  await b.keyboard.press('KeyV');
  // The meal of each is a task of his own and ends by itself.
  await setClock(a, FRIDAY_NOON + 15 * 60_000);
  await expect(a.getByTestId('task-last')).toHaveText('eat:completed', {
    timeout: 30_000,
  });
  for (const page of pages) await page.keyboard.press('KeyE');

  // Chairs next to each other in one class.
  const room = await a.evaluate(async () => {
    const path = '/src/state/guide-store.ts';
    const { useGuideStore } = await import(/* @vite-ignore */ path);
    return useGuideStore.getState().goNow('quiz') as boolean;
  });
  expect(room).toBe(true);
  await expect
    .poll(
      async () => {
        const { room } = await own(a);
        return room && room !== 'F-G-CAFE';
      },
      { timeout: 15_000 },
    )
    .toBeTruthy();
  const seats = await takePlaces(pages, 'seat', (await own(a)).room);
  await expect.poll(async () => (await own(b)).seated).toBe(seats[1].id);
  await expect
    .poll(async () => (await seen(b))?.state, { timeout: 15_000 })
    .toBe('sit');
  await b.keyboard.press('KeyV');
  await b.waitForTimeout(1500);
  await b.screenshot({ path: `${SHOTS}/together-class.png` });
  await b.keyboard.press('KeyV');
  // A quiz from here: who already sits in the class keeps the chair.
  await begin(pages, 'quiz', 'five');
  expect((await own(a)).seated).toBe(seats[0].id);
  expect((await own(b)).seated).toBe(seats[1].id);
  await b.screenshot({ path: `${SHOTS}/together-class-quiz.png` });
  for (const page of pages) await page.keyboard.press('Escape');
  for (const page of pages)
    await expect
      .poll(async () => (await matchOf(page)) === undefined)
      .toBe(true);

  // Phone with the map, and the camera; the room stays open behind them.
  await b.keyboard.press('KeyP');
  const phone = b.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Map' }).click();
  await expect(phone.getByTestId('map-player')).toBeVisible();
  await phone.getByTestId('phone-home').click();
  await phone.getByTestId('open-camera').click();
  await phone.getByTestId('camera-open').click();
  await expect(b.getByTestId('camera-view')).toBeVisible();
  await expect(b.getByTestId('friends-side')).toBeHidden();
  await b.keyboard.press('Enter');
  await b.waitForTimeout(1200);
  await b.keyboard.press('KeyP');
  await expect(b.getByTestId('camera-view')).toBeHidden();
  await expect(phone.getByTestId('album-photo')).toHaveCount(1);
  await b.keyboard.press('KeyP');
  await expect(phone).toBeHidden();

  // Side by side in prayer.
  await blur(b);
  await takePlaces(pages, 'prayer');
  await expect
    .poll(async () => (await seen(a))?.state, { timeout: 15_000 })
    .toBe('pray');
  await b.waitForTimeout(1500);
  for (const page of pages) await page.keyboard.press('KeyE');

  // The friends in the garden still want their picture.
  await setClock(a, SATURDAY_TEN);
  await goToPlace(a, 'area:fountain-1');
  await a.waitForFunction(
    () => window.__groupPhoto?.report().every((p) => p.ready),
    undefined,
    { timeout: 60_000 },
  );
  await a.evaluate(() => window.__groupPhoto!.visit());
  await expect(a.locator('.interact-prompt')).toContainText(
    'Take their photo',
    { timeout: 15_000 },
  );
  await a.keyboard.press('KeyE');
  await expect(a.getByTestId('group-photo')).toHaveAttribute(
    'data-phase',
    'ready',
    { timeout: 40_000 },
  );
  await a.screenshot({ path: `${SHOTS}/together-group-photo.png` });
  await a.keyboard.press('Enter');
  await expect(a.getByTestId('group-photo')).toHaveAttribute(
    'data-phase',
    'after',
    { timeout: 25_000 },
  );
  // All this time they were in one room.
  for (const page of pages)
    expect(
      await page.evaluate(() => {
        const { status, peers } = window.__room!.store.getState();
        return [status, peers.length];
      }),
    ).toEqual(['in', 1]);
  expect(errors).toEqual([]);
  await close();
});
