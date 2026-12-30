import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startNewGame, putAway } from './helpers';

// Classroom games: each one starts from a chair or the phone, plays to a
// result, and leaves nothing behind, whether it is finished or left with Esc.

test.use({ viewport: { width: 800, height: 450 } });
const ROOM = 'C-1-CS1';

async function setup(page: Page) {
  // Files saved while a test runs must not reload its page.
  await page.routeWebSocket(/.*/, () => {});
  await page.addInitScript(() => {
    // Every listener on the page, added minus removed.
    const w = window as unknown as { __listeners: number };
    w.__listeners = 0;
    const { addEventListener: add, removeEventListener: remove } =
      EventTarget.prototype;
    const seen = new WeakMap<object, Set<string>>();
    // What React adds to a picture or film (also in the drawn arch of a start card)
    // goes with the element: "ten games" in minigames.spec.ts proves it.
    EventTarget.prototype.addEventListener = function (type, fn, opts) {
      if (
        fn &&
        !(this instanceof HTMLImageElement) &&
        !(this instanceof SVGImageElement) &&
        !(this instanceof HTMLMediaElement)
      ) {
        const set = seen.get(fn) ?? new Set<string>();
        if (!set.has(type)) w.__listeners += 1;
        seen.set(fn, set.add(type));
      }
      return add.call(this, type, fn, opts);
    };
    EventTarget.prototype.removeEventListener = function (type, fn, opts) {
      if (fn && seen.get(fn)?.delete(type)) w.__listeners -= 1;
      return remove.call(this, type, fn, opts);
    };
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startNewGame(page);
  await page.getByRole('checkbox', { name: 'Labels' }).uncheck();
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

/** What stands in the game's own state line; empty when no game runs. */
const state = (page: Page) =>
  page.evaluate(() =>
    (
      document
        .querySelector('[data-testid=minigame-hud]')
        ?.getAttribute('data-state') ?? ''
    ).split('|'),
  );
/** Everything a game borrows: listeners, page marks, place of the player. */
const world = (page: Page) =>
  page.evaluate(() => ({
    listeners: (window as unknown as { __listeners: number }).__listeners,
    marks: document.documentElement.classList.contains('playing-class'),
  }));

/** Games with a start card of the host: picture, keys, Start. */
const CARDS = [
  'sneakphone',
  'paperthrow',
  'quiz',
  'presentation',
  'attendance',
];

/** Such a game ends by itself; the card then offers another round. */
async function over(
  page: Page,
  act: (s: string[]) => Promise<void>,
  id: string,
) {
  const last = page.getByTestId('mg-last');
  const end = Date.now() + 240_000;
  while (Date.now() < end) {
    if ((await last.textContent()) === `${id}:finished`) return;
    const s = await state(page);
    if (s[0]) await act(s);
    await page.waitForTimeout(40);
  }
  throw new Error(`${id} did not end`);
}

/** Closes the result (the card offers another round), out of the game. */
async function leave(page: Page, before: Awaited<ReturnType<typeof world>>) {
  await putAway(page);
  await expect(page.getByTestId('minigame-hud')).toBeHidden();
  await expect.poll(() => world(page)).toEqual(before);
}

async function play(page: Page, id: string, mode: string) {
  const before = await world(page);
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await page.waitForTimeout(300);
  await phone.getByTestId(`play-${id}-${mode}`).click();
  await expect(phone).toBeHidden();
  if (CARDS.includes(id)) await begin(page);
  else await expect.poll(async () => (await state(page))[0]).toBe('intro');
  return before;
}

/** No clock runs behind the card; Start does it. */
async function begin(page: Page) {
  await expect(page.getByTestId('start-card')).toBeVisible();
  // In this low window the button is below the edge: the key, like a player.
  // A press while the card is still coming down is lost: then once more.
  await expect(async () => {
    if (await page.getByTestId('start-card').isVisible())
      await page.keyboard.press('KeyE');
    await expect(page.getByTestId('start-card')).toBeHidden({ timeout: 3000 });
  }).toPass({ timeout: 20_000 });
  // Nobody reads the card here, so the first pictures are still being made.
  await expect
    .poll(async () => (await state(page))[0], { timeout: 30_000 })
    .toMatch(/\w/);
}

async function expectClean(
  page: Page,
  id: string,
  how: 'finished' | 'exited',
  before: Awaited<ReturnType<typeof world>>,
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
  await expect.poll(() => world(page)).toEqual(before);
}

/** Plays with `act` until the last card shows, then leaves with it. */
async function finish(
  page: Page,
  act: (s: string[]) => Promise<void>,
  go = 'Space',
) {
  const end = Date.now() + 200_000;
  while (Date.now() < end) {
    const s = await state(page);
    if (s[0] === 'end') break;
    if (!s[0]) {
      // Between two scenes nothing may be there for a moment.
      await page.waitForTimeout(500);
      if (!(await state(page))[0]) break;
      continue;
    }
    if (s[0] === 'intro' || s[0] === 'report') await page.keyboard.press(go);
    else await act(s);
    await page.waitForTimeout(30);
  }
  await expect.poll(async () => (await state(page))[0]).toBe('end');
  await expect(page.getByTestId('mg-act-again')).toBeVisible();
  await page.getByTestId('mg-act-leave').click();
}

test('sit down, choose a game with a number, Esc leaves every one cleanly', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors = await setup(page);
  await goTo(page, `fixture:seat:${ROOM}:20`);
  await page.keyboard.press('KeyE');
  const menu = page.getByTestId('seat-menu');
  await expect(menu).toBeVisible();
  const before = await world(page);
  for (const [i, id] of [
    'sneakphone',
    'paperthrow',
    'quiz',
    'presentation',
    'attendance',
  ].entries()) {
    await page.keyboard.press(`Digit${i + 1}`);
    await expect(page.getByTestId('mg-id')).toContainText(id);
    if (CARDS.includes(id)) {
      await expect(menu).toBeHidden();
      await begin(page);
      await page.waitForTimeout(1200);
      await page.keyboard.press('Escape');
      await page.getByTestId('esc-leave').click();
      // The late one has stood up and is on the way.
      if (id === 'attendance') {
        // So the card of the chair is gone, and with it the one key it hears.
        await expectClean(page, id, 'exited', {
          ...before,
          listeners: before.listeners - 1,
        });
        break;
      }
    } else {
      await expect.poll(async () => (await state(page))[0]).toBe('intro');
      await expect(menu).toBeHidden();
      // Into the game, not only its first card.
      await page.waitForTimeout(700);
      await page.keyboard.press('Space');
      await expect.poll(async () => (await state(page))[0]).not.toBe('intro');
      await page.waitForTimeout(1200);
      await page.keyboard.press('Escape');
    }
    // The player sits in the same chair again.
    await expect(menu).toBeVisible();
    await expectClean(page, id, 'exited', before);
  }
  await expect(menu).toBeHidden();
  expect(errors).toEqual([]);
});

test("don't get caught: twice is the end of the class, and the way to the office", async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors = await setup(page);
  await goTo(page, `space:${ROOM}`);
  const before = await play(page, 'sneakphone', 'achanak');
  // A small eye is the only sign, and it says nothing in words.
  const eye = page.getByTestId('mg-meter-suspicion');
  await expect(eye).toHaveAttribute('data-step', '0');
  await expect(eye).toHaveText('');
  // The phone is never hidden: seen once, then sent to the office.
  await page.keyboard.down('Space');
  const seen = new Set<string>(),
    goals = new Set<string>();
  await over(
    page,
    async ([phase, , , , , , caught, , scene]) => {
      seen.add(`${phase}${caught}`);
      if (scene) seen.add(scene);
      if (phase !== 'class') return;
      const goal = (await page.getByTestId('goal-line').textContent()) ?? '';
      // The catch may come between the two readings.
      if ((await state(page))[0] === 'class') goals.add(goal);
    },
    'sneakphone',
  );
  await page.keyboard.up('Space');
  expect([...seen]).toEqual(
    expect.arrayContaining([
      'class0',
      'caught1',
      'class1',
      'caught2',
      'third',
      'office',
    ]),
  );
  expect(seen.has('caught3')).toBe(false);
  // Whatever the teacher did, the line said the same (a call has its own).
  expect([...goals].filter((g) => !g.includes('Press E'))).toEqual([
    'Save the courses: hold Space. Listen.',
  ]);
  await expect(page.getByTestId('confidence')).toHaveAttribute(
    'data-notices',
    '1',
  );
  await expect(page.getByTestId('mg-result')).toContainText('DC office');
  await expect(page.getByTestId('mg-leaks')).toHaveText(
    'bodies 0 colliders 0 objects 0',
  );
  await leave(page, before);
  expect(errors).toEqual([]);
});

test('paper throw: real throws until the paper is gone', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = await setup(page);
  await goTo(page, `space:${ROOM}`);
  const before = await play(page, 'paperthrow', 'round');
  let threw = 0;
  await over(
    page,
    async ([phase, , doing]) => {
      if (phase !== 'play' || doing !== 'write') return;
      await page.keyboard.down('Space');
      await page.waitForTimeout(200);
      await page.keyboard.up('Space');
      threw += 1;
      await page.waitForTimeout(450);
    },
    'paperthrow',
  );
  expect(threw).toBeGreaterThan(0);
  await expect(page.getByTestId('mg-leaks')).toHaveText(
    'bodies 0 colliders 0 objects 0',
  );
  await leave(page, before);
  expect(errors).toEqual([]);
});

/** Games with a start card: phone, card, E. */
async function open(page: Page, id: string, mode: string) {
  const before = await world(page);
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await page.waitForTimeout(300);
  await phone.getByTestId(`play-${id}-${mode}`).click();
  await expect(phone).toBeHidden();
  await expect(page.getByTestId('start-card')).toBeVisible();
  // No clock and no game behind the card.
  await page.waitForTimeout(1500);
  expect((await state(page))[0]).toBeFalsy();
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('start-card')).toBeHidden({
    timeout: 20_000,
  });
  await expect
    .poll(async () => (await state(page))[0], { timeout: 30_000 })
    .toBeTruthy();
  return before;
}

test('class quiz: books, papers, a whisper, ten ticks, the red pen', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors = await setup(page);
  await goTo(page, `space:${ROOM}`);
  const before = await open(page, 'quiz', 'surprise');
  let heard = false;
  const seen = new Set<string>();
  const end = Date.now() + 240_000;
  while (Date.now() < end) {
    const [phase, , at, done, answer, , here] = await state(page);
    if (!phase) break;
    seen.add(phase);
    if (phase === 'write' && done !== '10') {
      if (!heard) {
        await page.keyboard.down('KeyA');
        await expect(page.locator('.class-hud__talk.is-left li')).toBeVisible();
        await page.keyboard.up('KeyA');
        heard = true;
      }
      await page.keyboard.press(`Digit${Number(answer) + 1}`);
      // The pen writes, then goes to the next question.
      await expect
        .poll(async () => {
          const s = await state(page);
          return s[0] !== 'write' || s[2] !== at || s[3] === '10';
        })
        .toBe(true);
    } else if (phase !== 'deal' || here === 'here')
      await page.keyboard.press('KeyE');
    await page.waitForTimeout(250);
  }
  expect([...seen]).toEqual(
    expect.arrayContaining(['books', 'deal', 'count', 'write', 'mark', 'back']),
  );
  await expectClean(page, 'quiz', 'finished', before, '10 of 10');
  expect(errors).toEqual([]);
});

test('CS lab: one computer burns, four programs run', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = await setup(page);
  await goTo(page, 'space:A-G-CSLAB1');
  const before = await open(page, 'labdebug', 'lab');
  const seen = new Set<string>();
  const end = Date.now() + 240_000;
  while (Date.now() < end) {
    const [phase, index, line, right] = await state(page);
    if (!phase) break;
    seen.add(phase);
    if (phase === 'find') await page.keyboard.press(`Digit${line}`);
    else if (phase === 'fix') {
      const wrong = (Number(right) % 3) + 1;
      await page.keyboard.press(`Digit${index === '1' ? wrong : right}`);
      await page.waitForTimeout(1600);
      await page.keyboard.press('KeyR');
    } else if (phase === 'end') await page.keyboard.press('KeyE');
    await page.waitForTimeout(400);
  }
  expect(seen).toContain('crash');
  await expectClean(page, 'labdebug', 'finished', before, '4 of 5');
  expect(errors).toEqual([]);
});

test('presentation day: the walk, five slides, the sleeper and the question', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors = await setup(page);
  await goTo(page, `space:${ROOM}`);
  const before = await play(page, 'presentation', 'talk');
  const seen = new Set<string>();
  let held = '';
  const hold = async (key: string) => {
    if (held === key) return;
    if (held) await page.keyboard.up(held);
    if (key) await page.keyboard.down(key);
    held = key;
  };
  await finish(page, async ([phase, , right]) => {
    seen.add(phase!);
    await hold(phase === 'walk' ? 'KeyW' : phase === 'front' ? 'Space' : '');
    if (phase === 'sleeper') await page.keyboard.press('KeyC');
    if (phase === 'choose' || phase === 'question')
      await page.keyboard.press(`Digit${right}`);
  });
  await hold('');
  expect([...seen]).toEqual(
    expect.arrayContaining([
      'walk',
      'choose',
      'sleeper',
      'question',
      'ovation',
    ]),
  );
  await expectClean(page, 'presentation', 'finished', before, 'stood up');
  expect(errors).toEqual([]);
});

test('attendance rush: names are read until the player is in the room', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors = await setup(page);
  await goTo(page, `space:${ROOM}`);
  // The walking map comes a little later than the rooms.
  await expect(page.getByTestId('npc-status')).toHaveText('ready', {
    timeout: 60_000,
  });
  const before = await play(page, 'attendance', 'arrows');
  await finish(page, async ([phase, room, read]) => {
    if (phase === 'in') await page.keyboard.press('Space');
    if (phase !== 'run' || Number(read) < 3) return;
    await expect(page.locator('.class-hud__talk.is-top li')).toBeVisible();
    await goTo(page, `space:${room}`);
  });
  await expectClean(page, 'attendance', 'finished', before, 'Present');
  expect(errors).toEqual([]);
});

test('attendance rush: W and Shift alone lead along the arrows', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors = await setup(page);
  await expect(page.getByTestId('npc-status')).toHaveText('ready', {
    timeout: 60_000,
  });
  await play(page, 'attendance', 'arrows');
  await page.keyboard.down('KeyW');
  await page.keyboard.down('ShiftLeft');
  // Not one key more: over the water, against the door, and into the class.
  await expect
    .poll(async () => (await state(page))[0], { timeout: 180_000 })
    .toMatch(/in|said|end/);
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.up('KeyW');
  await expect
    .poll(async () => (await state(page))[0], { timeout: 60_000 })
    .toBe('end');
  await expect(page.locator('.class-card')).toContainText(/resent/);
  await page.getByTestId('mg-act-leave').click();
  await expect(page.getByTestId('mg-leaks')).toHaveText(
    'bodies 0 colliders 0 objects 0',
  );
  expect(errors).toEqual([]);
});
