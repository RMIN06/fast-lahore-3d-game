import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startNewGame } from './helpers';

// The mystery in the real game: the torn photo from its card to the open box, a
// hidden thing, a case with its notebook, and the cat of the day.

type Kind = 'clue' | 'box' | 'item' | 'cat' | 'suspect' | 'fact';

/** Puts the player `far` metres from a thing, at an angle, looking at it. */
const stand = (
  page: Page,
  kind: Kind,
  id: string,
  angle: number,
  far: number,
) =>
  page.evaluate(
    async ({ kind, id, angle, far }) => {
      const load = (path: string) => import(/* @vite-ignore */ path);
      const data = await load('/src/mystery/data.ts');
      const { spotAt } = await load('/src/mystery/spots.ts');
      const { usePlayerStore } = await load('/src/state/player-store.ts');
      const lists: Record<string, { id: string; at: unknown }[]> = {
        clue: data.CLUES,
        box: data.BOXES,
        item: data.ITEMS,
        cat: data.CAT.places,
        suspect: data.CASES[0].suspects,
        fact: data.CASES[0].facts,
      };
      const spot = spotAt(lists[kind]!.find((x) => x.id === id)!.at);
      const x = spot.position[0] + Math.cos(angle) * far,
        z = spot.position[2] + Math.sin(angle) * far;
      usePlayerStore.getState().requestTeleport({
        position: [x, spot.floor, z],
        yaw: Math.atan2(x - spot.position[0], z - spot.position[2]),
      });
    },
    { kind, id, angle, far },
  );

/** Walks around a thing until the game offers to use it. */
async function goTo(page: Page, kind: Kind, id: string, verb: string) {
  const prompt = page.getByTestId('interact-prompt');
  for (let i = 0; i < 16; i += 1) {
    await stand(page, kind, id, (i * Math.PI * 3) / 8, i < 8 ? 1.2 : 1.7);
    await page.waitForTimeout(i ? 700 : 2500);
    if ((await prompt.count()) && (await prompt.textContent())?.includes(verb))
      return;
  }
  throw new Error(`No way to use ${kind} "${id}"`);
}

async function openApp(page: Page, tab: string) {
  await page.keyboard.press('KeyP');
  if (!(await page.getByTestId('mystery-app').isVisible())) {
    const home = page.getByTestId('phone-home');
    if (await home.isEnabled()) await home.click();
    await page.getByTestId('open-mystery').click();
  }
  await page.getByTestId(`mystery-tab-${tab}`).click();
}

const doing = (page: Page) =>
  page.evaluate(async () => {
    const path = '/src/mystery/store.ts';
    const { useMysteryStore } = await import(/* @vite-ignore */ path);
    const { doing, hunt } = useMysteryStore.getState();
    return { doing, step: hunt?.step as number | undefined };
  });

/** E, then E held until the hands are through. */
async function search(page: Page, then: { step?: number }) {
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('mystery-goal')).toContainText('Hold E');
  await page.keyboard.down('KeyE');
  await expect
    .poll(async () => (await doing(page)).doing, { timeout: 30_000 })
    .toBe('watch');
  await page.keyboard.up('KeyE');
  if (then.step === undefined) return;
  await expect
    .poll(() => doing(page), { timeout: 60_000 })
    .toEqual({ doing: 'walk', step: then.step });
}

test('the torn photo: card, four places, tape, the box, and a hidden thing', async ({
  page,
}) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startNewGame(page, { name: 'Sara' });

  // The card comes first; Esc leaves it and nothing has begun.
  await openApp(page, 'hunt');
  await page.getByTestId('mystery-start-story').click();
  const card = page.getByTestId('mystery-card');
  await expect(card).toContainText('torn photo');
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect(page.getByTestId('mystery-hud')).toHaveCount(0);
  await openApp(page, 'hunt');
  await page.getByTestId('mystery-start-story').click();
  await page.keyboard.press('KeyE');
  const goal = page.getByTestId('mystery-goal');
  await expect(goal).toContainText('Where is this?');

  // Leaving and going on keeps the photo.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('mystery-esc')).toBeVisible();
  await page.keyboard.press('Digit3');
  await expect(page.getByTestId('mystery-hud')).toHaveCount(0);
  await openApp(page, 'hunt');
  await page.getByTestId('mystery-go-on-hunt').click();
  await page.getByTestId('card-start').click();
  await expect(page.getByTestId('mystery-leave')).toBeVisible();

  const places = ['upside-down-book', 'dome', 'odd-chair', 'birdhouse'];
  for (const [i, id] of places.entries()) {
    await goTo(page, 'clue', id, 'Search');
    await expect(goal).toContainText('It is here');
    await search(page, { step: i + 1 });
  }
  await goTo(page, 'box', 'box-library-corner', 'Search');
  await search(page, {});
  const prize = page.getByTestId('mystery-prize');
  await expect(prize).toContainText('The Batch Key', { timeout: 60_000 });
  await expect(prize).toContainText('Gold');
  await expect(page.getByTestId('mystery-points')).toHaveText('+100 points');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('mystery-hud')).toHaveCount(0);

  // A thing for the shelf, still there after a new visit.
  await goTo(page, 'item', 'old-id-card', 'Pick up');
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('mystery-caption')).toContainText(
    'Old ID card',
  );
  await page.waitForTimeout(1500);
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('mystery-caption')).toHaveCount(0);
  const kept = await page.evaluate(() =>
    localStorage.getItem('fast-lahore.keep.mystery.v1'),
  );
  expect(JSON.parse(kept!)).toMatchObject({
    items: ['old-id-card'],
    won: { story: { badge: 'gold' } },
  });
  await openApp(page, 'shelf');
  await expect(page.getByRole('button', { name: 'A shadow' })).toHaveCount(19);
  await page.getByRole('button', { name: 'Old ID card' }).click();
  await expect(page.getByTestId('item-view')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a case is solved with the notebook, and the cat gets a page', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startNewGame(page);

  await openApp(page, 'cases');
  await page.getByTestId('open-case-paper-bridge').click();
  await expect(page.getByTestId('case-paper-bridge')).toContainText('Zain');
  await page.keyboard.press('KeyP');

  for (const who of ['sana', 'zain']) {
    await goTo(page, 'suspect', who, 'Question');
    await page.keyboard.press('KeyE');
    const talk = page.getByTestId('mystery-suspect');
    await expect(talk).toBeVisible();
    await page.keyboard.press('Digit1');
    await page.keyboard.press('Digit2');
    await expect(talk.getByText('in your notes')).toHaveCount(2);
    await page.keyboard.press('Escape');
    await expect(talk).toHaveCount(0);
  }
  await openApp(page, 'cases');
  // Two notes that fit together prove nothing.
  await page.getByTestId('note-sana-1').click();
  await page.getByTestId('note-zain-2').click();
  await page.getByTestId('accuse-zain').click();
  await page.getByTestId('accuse').click();
  await expect(page.getByTestId('verdict')).toContainText('2 more tries');
  await page.getByTestId('note-sana-1').click();
  await page.getByTestId('note-sana-2').click();
  await page.getByTestId('note-zain-2').click();
  await page.getByTestId('note-zain-1').click();
  await page.getByTestId('accuse').click();
  await expect(page.getByTestId('case-done')).toContainText('Solved');

  await page.getByTestId('mystery-tab-cat').click();
  await expect(page.getByTestId('cat-hint')).toContainText('near:');
  await page.keyboard.press('KeyP');
  const place = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { CAT } = await load('/src/mystery/data.ts');
    const { deal } = await load('/src/mystery/hunt.ts');
    const { today } = await load('/src/mystery/store.ts');
    return deal(CAT.places, 1, today(), 'cat').cards[0].id as string;
  });
  await goTo(page, 'cat', place, 'Pat');
  await page.keyboard.press('KeyE');
  await page.getByRole('button', { name: 'Take a photo' }).click();
  await expect(page.getByTestId('cat-photo')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('mystery-cat')).toHaveCount(0);
  await openApp(page, 'cat');
  await expect(page.locator('.mystery-diary li')).toHaveCount(1);
  expect(errors).toEqual([]);
});
