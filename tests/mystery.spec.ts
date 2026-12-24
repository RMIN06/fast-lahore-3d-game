import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startNewGame } from './helpers';

// The mystery in the real game: the story hunt from the app to the open box, a
// thing for the shelf, a case with its notebook, and the cat of the day.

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
    await page.getByRole('tab', { name: 'Apps' }).click();
    if (!(await page.getByTestId('mystery-app').isVisible()))
      await page.getByTestId('open-mystery').click();
  }
  await page.getByTestId(`mystery-tab-${tab}`).click();
}

test('the story hunt: five steps, a lock with four wheels, and the shelf', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startNewGame(page, { name: 'Sara' });

  await openApp(page, 'hunt');
  await page.getByTestId('mystery-start-story').click();
  const riddle = page.getByTestId('mystery-riddle');
  await expect(riddle).toContainText('campus whispers');
  // A hint has to be waited for.
  await page.keyboard.press('KeyH');
  await expect(page.getByTestId('task-notice')).toContainText('longer');

  // 1. The book on its head.
  await goTo(page, 'clue', 'upside-down-book', 'Take');
  await expect(page.getByTestId('mystery-warm')).toContainText('Very hot');
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('mystery-digit')).toHaveText('4');
  await page.keyboard.press('Enter');

  // 2. The star on the floor: looking up is the whole deed.
  await expect(riddle).toContainText('look up');
  await stand(page, 'clue', 'dome', 0, 0.1);
  await page.waitForTimeout(1500);
  await page.mouse.click(640, 360);
  await page.waitForTimeout(600);
  await page.mouse.move(640, 60, { steps: 8 });
  await page.mouse.move(640, -400, { steps: 8 });
  await expect(page.getByTestId('mystery-digit')).toHaveText('1', {
    timeout: 20_000,
  });
  await page.keyboard.press('Enter');

  // 3. and 4. The angry chair and the birdhouse.
  await goTo(page, 'clue', 'odd-chair', 'Take');
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('mystery-digit')).toHaveText('7');
  await page.keyboard.press('Enter');
  await goTo(page, 'clue', 'birdhouse', 'Take');
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('mystery-digit')).toHaveText('2');
  await page.keyboard.press('Enter');

  // It goes on after a visit to the title, and the search area is on the map.
  await expect(riddle).toContainText('three pine trees');
  await page.keyboard.press('KeyM');
  await expect(page.getByTestId('map-circle').first()).toBeVisible();
  await page.keyboard.press('KeyM');

  // 5. The box: a wrong code first, then the right one.
  await goTo(page, 'box', 'box-library-corner', 'Open');
  await page.keyboard.press('KeyE');
  const box = page.getByTestId('mystery-box');
  await expect(box).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(box).toContainText('does not move');
  await page.keyboard.press('ArrowUp');
  await expect(page.getByTestId('wheel-1')).toHaveText('1');
  await page.keyboard.type('4172');
  await page.keyboard.press('Enter');
  await expect(box).toHaveAttribute('data-open', 'true');
  await expect(page.getByTestId('mystery-prize')).toContainText(
    'The Batch Key',
    { timeout: 15_000 },
  );
  await expect(page.getByTestId('mystery-prize')).toContainText('Gold');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('mystery-hud')).toHaveCount(0);

  // A thing for the shelf, still there after a new visit.
  await goTo(page, 'item', 'old-id-card', 'Pick up');
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('mystery-item')).toContainText('1 of 20');
  await page.keyboard.press('Escape');
  const kept = await page.evaluate(() =>
    localStorage.getItem('fast-lahore.keep.mystery.v1'),
  );
  expect(JSON.parse(kept!)).toMatchObject({
    items: ['old-id-card'],
    won: { story: { badge: 'gold' } },
  });
  await openApp(page, 'shelf');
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
