import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { solveDialogue } from '../src/systems/dialogue';
import type { DialogueTree } from '../src/systems/task-schema';
import { goToPlace } from './helpers';
import {
  openFriends,
  ROOMS,
  startRooms,
  startTeams,
} from './multiplayer-helpers';

// Games that everybody plays for himself beside the others, and the ordinary
// day on the campus with a friend: cafe, class, phone, prayer, gates, photo.

type Vec3 = [number, number, number];
const SHOTS = '.superpowers/shots';
const json = <T>(path: string) =>
  JSON.parse(
    readFileSync(new URL(`../data/${path}`, import.meta.url), 'utf8'),
  ) as T;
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
      // After 8 silent seconds the page asks whether the server is still there
      // (net/line.ts); its 404 is the answer yes.
      if (m.location().url === `${ROOMS.replace(/^ws/, 'http')}/`) return;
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

/** The leader offers, the friend says yes, both are in the game. */
async function begin(
  [a, b]: [Page, Page],
  game: string,
  mode: string,
  sides: 'each' | 'two',
) {
  await a.evaluate(
    ([g, m, s]) => window.__room!.store.getState().offerGame(g, m, s, 8),
    [game, mode, sides] as const,
  );
  await b.waitForFunction(() => window.__room!.store.getState().offer);
  await b.evaluate(() => window.__room!.store.getState().answer(true));
  // Two teams wait for the word of the leader.
  if (sides === 'two') await startTeams(a, 2);
  for (const page of [a, b]) {
    if (sides === 'each')
      await expect(table(page)).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('mg-score')).toHaveText(/\d/, {
      timeout: 60_000,
    });
    await expect(page.getByTestId('mg-status')).not.toContainText('Waiting', {
      timeout: 60_000,
    });
  }
}

/** Looks into the game that runs, below everything that wraps it. */
const inGame = <T>(page: Page, look: string) =>
  page.evaluate(async (what) => {
    const path = '/src/state/minigame-store.ts';
    const { sessionRef } = await import(/* @vite-ignore */ path);
    let game = sessionRef.current;
    while (game?.inner) game = game.inner;
    if (!game) return undefined;
    return new Function('game', `return ${what}`)(game) as unknown;
  }, look) as Promise<T | undefined>;

/** The friend is drawn again, and nobody stands in the other one. */
async function apartAgain([a, b]: [Page, Page]) {
  for (const page of [a, b])
    await expect
      .poll(async () => (await seen(page))?.visible, { timeout: 15_000 })
      .toBe(true);
  await expect
    .poll(async () => apart((await own(a)).position, (await own(b)).position))
    .toBeGreaterThan(0.6);
  // Also where he is drawn, a moment later.
  for (const page of [a, b])
    await expect
      .poll(async () =>
        apart((await own(page)).position, (await seen(page))!.position),
      )
      .toBeGreaterThan(0.6);
}

const inClass = (page: Page) =>
  page.evaluate(() =>
    (
      document
        .querySelector('[data-testid=minigame-hud]')
        ?.getAttribute('data-state') ?? ''
    ).split('|'),
  );
const rowOf = (page: Page, who: string) =>
  table(page).locator('tr', { hasText: who });

/** Writes the paper: the first `right` answers are right. Stops after `until` ticks, else hands it in. */
async function writePaper(page: Page, right: number, until = Infinity) {
  let began = false;
  await expect
    .poll(
      async () => {
        const [phase, , at, done, answer, , here] = await inClass(page);
        if (!phase) return began;
        began = true;
        if (Number(done) >= until) return true;
        if (phase === 'write' && done !== '10') {
          const good = Number(done) < right;
          await page.keyboard.press(
            `Digit${1 + ((Number(answer) + Number(!good)) % 4)}`,
          );
          // The pen writes, then goes to the next question.
          await expect
            .poll(async () => {
              const s = await inClass(page);
              return s[0] !== 'write' || s[2] !== at || s[3] === '10';
            })
            .toBe(true);
        } else if (phase !== 'deal' || here === 'here')
          await page.keyboard.press('KeyE');
        return false;
      },
      { timeout: 240_000, intervals: [250] },
    )
    .toBe(true);
}

test('quiz: one paper for both, both scores on both screens, one final table', async ({
  browser,
}) => {
  test.setTimeout(600_000);
  const { pages, errors, close } = await open(browser, SUNDAY_TEN);
  const [a, b] = pages;
  await begin(pages, 'quiz', 'surprise', 'each');
  expect((await own(a)).room).toBeTruthy();
  await expect.poll(async () => (await own(b)).room).toBe((await own(a)).room);
  expect(
    apart((await own(a)).position, (await own(b)).position),
  ).toBeGreaterThan(0.6);
  // The same ten questions, with the same boxes in the same order.
  const paper = (page: Page) =>
    inGame<{ text: string; options: string[] }[]>(
      page,
      'game.answers.questions.map(({ text, options }) => ({ text, options }))',
    );
  expect(await paper(a)).toHaveLength(10);
  expect(await paper(b)).toEqual(await paper(a));

  // One hands in while the other one has only begun.
  await Promise.all([writePaper(b, 4, 3), writePaper(a, 10, 3)]);
  // The table stands beside the slip and the keys, also on a small screen.
  for (const [width, height] of [
    [1366, 768],
    [960, 540],
  ] as const) {
    await a.setViewportSize({ width, height });
    await a.waitForTimeout(1000);
    const side = (await table(a).boundingBox())!;
    expect(side.x).toBeGreaterThanOrEqual(0);
    expect(side.y + side.height).toBeLessThanOrEqual(height);
    for (const part of ['.class-hud__slip', '.keys-bar']) {
      const box = await a.locator(part).first().boundingBox();
      if (!box) continue;
      const beside =
        side.x + side.width <= box.x ||
        box.x + box.width <= side.x ||
        side.y + side.height <= box.y ||
        box.y + box.height <= side.y;
      expect(beside, `the table lies over ${part} at ${width}`).toBe(true);
    }
    await a.screenshot({ path: `${SHOTS}/together-quiz-${width}.png` });
  }
  await writePaper(a, 10);
  await expect(a.getByTestId('mg-status')).toContainText(
    'You are done. Waiting for Friend 2',
  );
  await expect(a.getByTestId('mg-result')).toBeHidden();
  // Both see both, and the same.
  await expect(rowOf(a, 'You')).toContainText('10');
  await expect(rowOf(b, 'Friend 1')).toContainText('10');
  const number = async (page: Page, who: string) =>
    /(\d+|…)$/.exec(await rowOf(page, who).innerText())![0];
  await expect
    .poll(
      async () => (await number(a, 'Friend 2')) === (await number(b, 'You')),
    )
    .toBe(true);
  await b.screenshot({ path: `${SHOTS}/together-quiz-b.png` });
  await writePaper(b, 4);

  // One paper: the ticks of the first are on that of the other one too.
  await expect(a.getByTestId('mg-result')).toContainText('10 of 10 right');
  await expect(b.getByTestId('mg-result')).toContainText('10 of 10 right');
  await expect(a.getByTestId('mg-result')).toContainText('1. You: 10 points');
  await expect(a.getByTestId('mg-result')).toContainText(
    '1. Friend 2: 10 points',
  );
  await expect(b.getByTestId('mg-result')).toContainText(
    '1. Friend 1: 10 points',
  );
  await expect(b.getByTestId('mg-result')).toContainText('1. You: 10 points');
  for (const page of pages) await expect(table(page)).toHaveCount(0);
  await a.screenshot({ path: `${SHOTS}/together-quiz-end.png` });
  // The host ends it for the room, and nothing of it is saved.
  for (const page of pages)
    await expect
      .poll(async () => (await matchOf(page)) === undefined, {
        timeout: 15_000,
      })
      .toBe(true);
  await apartAgain(pages);
  expect(errors).toEqual([]);
  await close();
});

test('basketball: two teams at one hoop, the same score after every throw', async ({
  browser,
}) => {
  test.setTimeout(600_000);
  const { pages, errors, close } = await open(browser, SUNDAY_TEN);
  await begin(pages, 'basketball', 'freethrows', 'two');
  for (const [i, page] of pages.entries())
    await page.evaluate(async (power) => {
      const path = '/src/state/minigame-store.ts';
      const { sessionRef } = await import(/* @vite-ignore */ path);
      const press = (type: string) =>
        window.dispatchEvent(new MouseEvent(type, { button: 0 }));
      const scores: Record<number, string> = {};
      Object.assign(window, { __throws: scores });
      let down = false;
      const tick = () => {
        const game = sessionRef.current?.inner;
        if (!game?.turns) return;
        requestAnimationFrame(tick);
        // Before a throw the sign shows all that were made before it.
        if (game.turn === game.turns.log.length)
          scores[game.turn] ??= game.score().join('-');
        const yours =
          game.turns.isYou(game.memberAt(game.turn)) &&
          game.turns.log.length === game.turn;
        if (down && (!yours || game.charger.value >= power)) {
          press('mouseup');
          down = false;
        } else if (
          yours &&
          !down &&
          game.balls.some((x: { place: string }) => x.place === 'you')
        ) {
          press('mousedown');
          down = true;
        }
      };
      tick();
    }, [0.6, 0.2][i]!);
  // Everybody stands at one hoop: the walking friend is not drawn there.
  for (const page of pages) expect((await seen(page))!.visible).toBe(false);
  await pages[0].waitForTimeout(12_000);
  for (const [i, page] of pages.entries())
    await page.screenshot({ path: `${SHOTS}/together-basketball-${i}.png` });
  for (const page of pages)
    await expect(page.getByTestId('mg-result')).toBeVisible({
      timeout: 400_000,
    });
  const throws = await Promise.all(
    pages.map((p) =>
      p.evaluate(
        () =>
          (window as unknown as { __throws: Record<number, string> }).__throws,
      ),
    ),
  );
  console.log(throws);
  expect(Object.keys(throws[0]!)).toHaveLength(20);
  expect(throws[1]).toEqual(throws[0]);
  // One result for both, told from both sides.
  const ends = await Promise.all(
    pages.map((p) => p.getByTestId('mg-result').innerText()),
  );
  const teams = (text: string) =>
    ['A', 'B'].map((t) =>
      Number(new RegExp(`^Team ${t}: (\\d+) · `, 'm').exec(text)![1]),
    );
  expect(teams(ends[1]!)).toEqual(teams(ends[0]!));
  const [us, them] = teams(ends[0]!) as [number, number];
  const word = (n: number) => (n === 0 ? 'a draw' : n > 0 ? 'won' : 'lost');
  // The leader is in team A or B, as his own line says.
  const first = /^Team A: \d+ · You/m.test(ends[0]!) ? 1 : -1;
  expect(ends[0]).toContain(word((us - them) * first));
  expect(ends[1]).toContain(word((them - us) * first));
  // Afterwards they see each other again, not one in the other.
  await apartAgain(pages);
  await pages[0].screenshot({ path: `${SHOTS}/together-basketball-end.png` });
  expect(errors).toEqual([]);
  await close();
});

// One place for each pair of pages: three places in a row fill the graphics memory.
for (const [game, mode, sides] of [
  ['labdebug', 'lab', 'each'],
  ['bookhunt', 'timed', 'each'],
  ['streetcricket', 'three', 'two'],
] as const)
  test(`${game}: starts for both and lets them go`, async ({ browser }) => {
    test.setTimeout(480_000);
    const { pages, errors, close } = await open(browser, SUNDAY_TEN);
    const [a, b] = pages;
    await begin(pages, game, mode, sides);
    await a.waitForTimeout(3000);
    const [p, q] = [await own(a), await own(b)];
    if (game === 'streetcricket') {
      expect((await seen(a))!.visible).toBe(false);
      // The one who bowls chooses the ball; both see the same call.
      const calls = (page: Page) => inGame<string>(page, 'game.turns.log');
      await expect
        .poll(
          async () => {
            for (const page of pages) await page.keyboard.press('Digit1');
            return (await calls(a))?.length && (await calls(b))?.length;
          },
          { timeout: 90_000 },
        )
        .toBeGreaterThan(0);
      const [x, y] = [(await calls(a))!, (await calls(b))!];
      const both = Math.min(x.length, y.length);
      expect(y.slice(0, both)).toBe(x.slice(0, both));
    } else {
      expect(q.room).toBe(p.room);
      expect(apart(p.position, q.position)).toBeGreaterThan(0.6);
    }
    if (game === 'labdebug') {
      const programs = (page: Page) =>
        inGame<unknown[]>(page, 'game.puzzles.map((p) => p.program)');
      expect(await programs(a)).toHaveLength(5);
      expect(await programs(b)).toEqual(await programs(a));
      // They begin at different ones.
      await expect(a.getByTestId('mg-status')).toContainText('Program 1 of 5');
      await expect(b.getByTestId('mg-status')).toContainText('Program 2 of 5');
      // The first one repairs a program: it runs for both.
      await expect
        .poll(
          async () => {
            const [phase, , line, right, fixed] = await inClass(a);
            if (phase === 'find' && fixed === '0')
              await a.keyboard.press(`Digit${line}`);
            else if (phase === 'fix') {
              await a.keyboard.press(`Digit${right}`);
              await a.waitForTimeout(1600);
              await a.keyboard.press('KeyR');
            }
            return fixed;
          },
          { timeout: 90_000 },
        )
        .toBe('1');
      await expect(rowOf(a, 'You')).toHaveText('You1');
      await expect(rowOf(b, 'Friend 1')).toHaveText('Friend 11');
      await expect(rowOf(a, 'Friend 2')).toHaveText('Friend 21');
      await expect(rowOf(b, 'You')).toHaveText('You1');
    }
    if (game === 'bookhunt') {
      expect(await b.getByTestId('mg-status').innerText()).toContain('Find ');
      const book = async (page: Page) =>
        /Find \S+/.exec(await page.getByTestId('mg-status').innerText())![0];
      // One list for all, and everybody begins at another book.
      expect(await book(b)).not.toBe(await book(a));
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
    if (sides === 'each') await expect(table(b)).toContainText('(left)');
    else {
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
    await apartAgain(pages);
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
  await begin(pages, 'quiz', 'surprise', 'each');
  expect((await own(b)).room).toBe((await own(a)).room);
  await b.screenshot({ path: `${SHOTS}/together-class-quiz.png` });
  for (const page of pages) await page.keyboard.press('Escape');
  for (const page of pages)
    await expect
      .poll(async () => (await matchOf(page)) === undefined)
      .toBe(true);
  // The game has the bodies while it runs; afterwards each has his chair again.
  await expect.poll(async () => (await own(a)).seated).toBe(seats[0].id);
  await expect.poll(async () => (await own(b)).seated).toBe(seats[1].id);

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
