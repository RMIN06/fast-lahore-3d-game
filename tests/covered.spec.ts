import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  goToPlace,
  startBasketball,
  startNewGame,
  toMenu,
  putAway,
} from './helpers';

// No uncovered woman, in no place and in no single picture (owner's rule). This test
// looks over the shoulder of the renderer: before every picture it reads every drawn
// woman and what her body is made of. The other nets: src/realism/people-covered.test.ts.

test.use({ viewport: { width: 800, height: 450 } });

interface Watch {
  /** Pictures drawn, and pictures with at least one woman in them. */
  pictures: number;
  withWomen: number;
  /** Bodies seen since the last look, and everything that was wrong. */
  seen: Record<string, number>;
  wrong: string[];
}
declare global {
  interface Window {
    __women: Watch;
  }
}

/** Reads the scene in the moment before it is drawn; three.js says when a renderer is made. */
function watch() {
  const w: Watch = { pictures: 0, withWomen: 0, seen: {}, wrong: [] };
  window.__women = w;
  interface Node {
    name: string;
    visible: boolean;
    parent: Node | null;
    children: Node[];
    isMesh?: boolean;
    material?: { userData: Record<string, unknown> };
    geometry?: {
      uuid: string;
      index: { array: ArrayLike<number> } | null;
      attributes: Record<string, { array: ArrayLike<number> } | undefined>;
    };
  }
  const known = new Map<string, boolean>();
  /** Any triangle of hair? Its own roughness, neither skin nor scarf (art/people.py). */
  const hairy = (g: NonNullable<Node['geometry']>) => {
    const old = known.get(g.uuid);
    if (old !== undefined) return old;
    const mask = g.attributes.mask?.array;
    const index = g.index?.array;
    let found = !mask || !index;
    // The mask is kept in bytes; cut bodies may have it as numbers from 0 to 1.
    for (let i = 0; mask && index && i < index.length && !found; i += 1) {
      const v = index[i]! * 4;
      found =
        Math.abs(mask[v]! - 0.68 * 255) < 3 &&
        mask[v + 1]! < 128 &&
        mask[v + 3]! < 90;
    }
    known.set(g.uuid, found);
    return found;
  };
  const look = (scene: Node) => {
    w.pictures += 1;
    let women = 0;
    const walk = (o: Node) => {
      if (!o.visible) return;
      if (o.isMesh && o.name.startsWith('person:student_f')) {
        women += 1;
        const place = o.parent?.name.split(':')[0] ?? '';
        const id = `${o.name.slice(7)}${place === 'player' ? ' (sport)' : ''}`;
        w.seen[id] = (w.seen[id] ?? 0) + 1;
        const say = (what: string) => {
          if (w.wrong.length < 20) w.wrong.push(`${id}: ${what}`);
        };
        if (o.material?.userData.covered !== true) say('not covered');
        if (!o.geometry || hairy(o.geometry)) say('hair');
      }
      o.children.forEach(walk);
    };
    walk(scene);
    if (women) w.withWomen += 1;
  };
  const tools = new EventTarget();
  (
    window as unknown as { __THREE_DEVTOOLS__: EventTarget }
  ).__THREE_DEVTOOLS__ = tools;
  tools.addEventListener('observe', (e) => {
    const r = (e as CustomEvent).detail as {
      isScene?: boolean;
      render?: (scene: Node, camera: unknown) => void;
    };
    const { render } = r;
    if (r.isScene || !render) return;
    r.render = function (scene, camera) {
      look(scene);
      return render.call(this, scene, camera);
    };
  });
}

async function setup(page: Page) {
  await page.routeWebSocket(/.*/, () => {});
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(watch);
  return errors;
}

/** What was drawn since the last call: nothing wrong, and at least `least` different women. */
async function check(page: Page, where: string, least = 1) {
  await expect
    .poll(() => page.evaluate(() => Object.keys(window.__women.seen).length), {
      timeout: 45_000,
      message: `women drawn: ${where}`,
    })
    .toBeGreaterThanOrEqual(least);
  const w = await page.evaluate(() => {
    const now = structuredClone(window.__women);
    window.__women.seen = {};
    return now;
  });
  console.log(`covered: ${where}: ${JSON.stringify(w.seen)}`);
  expect(w.wrong, where).toEqual([]);
}

async function setTime(page: Page, day: string, time: string) {
  await page.keyboard.press('KeyT');
  const panel = page.getByRole('dialog', { name: 'Time panel' });
  await panel.getByRole('combobox', { name: 'Day' }).selectOption(day);
  await panel.getByLabel('Time', { exact: true }).fill(time);
  await panel.getByRole('button', { name: 'Set time' }).click();
  await page.keyboard.press('KeyT');
}

async function play(page: Page, id: string, mode: string) {
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await phone.getByTestId(`play-${id}-${mode}`).click();
  await expect(phone).toBeHidden();
}
async function startCard(page: Page) {
  const card = page.getByTestId('start-card');
  await expect(card).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  await page.getByTestId('card-start').click();
  await expect(card).toBeHidden();
}
async function leave(page: Page) {
  await page.keyboard.press('Escape');
  await page.getByTestId('esc-leave').click();
  await expect(page.getByTestId('minigame-hud')).toBeHidden({
    timeout: 20_000,
  });
}

test('the avatar page: four scarves and a maxi, no hair to choose', async ({
  page,
}) => {
  test.setTimeout(150_000);
  // The figure stands beside the form only on a page that is high and wide enough.
  await page.setViewportSize({ width: 1000, height: 640 });
  const errors = await setup(page);
  await page.goto('/');
  await toMenu(page);
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('radio', { name: 'Female', exact: true }).check();
  await page.getByRole('tab', { name: 'Scarf' }).click();
  const scarf = page.getByRole('radiogroup', { name: 'Scarf', exact: true });
  await expect(scarf.getByRole('radio')).toHaveCount(4);
  for (const [name, id] of [
    ['Hijab', 'student_f1'],
    ['Wide hijab', 'student_f2'],
    ['Long hijab', 'student_f3'],
    ['With glasses', 'student_f4'],
  ] as const) {
    await scarf.getByRole('radio', { name, exact: true }).check();
    await expect
      .poll(() => page.evaluate((who) => window.__women.seen[who] ?? 0, id), {
        timeout: 45_000,
      })
      .toBeGreaterThan(3);
    await page.screenshot({ path: `test-results/covered-avatar-${id}.png` });
  }
  // The long maxi always goes with its own scarf.
  await page.getByRole('tab', { name: 'Dress' }).click();
  await page.getByRole('radio', { name: 'Long maxi', exact: true }).check();
  await expect
    .poll(() => page.evaluate(() => window.__women.seen.student_f5 ?? 0), {
      timeout: 45_000,
    })
    .toBeGreaterThan(3);
  await page.screenshot({ path: 'test-results/covered-avatar-student_f5.png' });
  await check(page, 'avatar page', 5);
  // The man has five cuts to choose, and no scarf.
  await page.getByRole('radio', { name: 'Male', exact: true }).check();
  const cut = page.getByRole('radiogroup', { name: 'Cut' });
  await expect(cut.getByRole('radio')).toHaveCount(5);
  await expect(page.getByRole('tab', { name: 'Scarf' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the campus, and the player herself', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = await setup(page);
  await startNewGame(page, { body: 'Female' });
  await setTime(page, 'Mon', '12:30');
  await page.keyboard.press('KeyV'); // from behind: her own figure
  for (const place of ['area:lawns-central', 'area:new-cafe', 'gate:origin']) {
    await goToPlace(page, place);
    await page.waitForTimeout(3000);
    await check(page, place);
  }
  await page.screenshot({ path: 'test-results/covered-campus.png' });
  expect(errors).toEqual([]);
});

test('a class', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = await setup(page);
  await startNewGame(page, { body: 'Female' });
  await goToPlace(page, 'space:C-1-CS1');
  await play(page, 'attendance', 'arrows');
  await startCard(page);
  await page.waitForTimeout(6000);
  await check(page, 'class', 2);
  await page.screenshot({ path: 'test-results/covered-class.png' });
  expect(errors).toEqual([]);
});

test('basketball with spectators', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = await setup(page);
  await startNewGame(page, { body: 'Female' });
  await goToPlace(page, 'area:basketball');
  await play(page, 'basketball', 'duel');
  await startBasketball(page);
  await page.waitForTimeout(8000);
  await check(page, 'basketball', 2);
  await page.screenshot({ path: 'test-results/covered-basketball.png' });
  expect(errors).toEqual([]);
});

test('the stories: Farewell, Rumours and the queue of Exam week', async ({
  page,
}) => {
  test.setTimeout(480_000);
  const errors = await setup(page);
  await startNewGame(page, { body: 'Female' });
  for (const [id, mode, place] of [
    ['farewell', 'walk', 'area:lawns-central'],
    ['rumours', 'today', 'area:lawns-central'],
    ['examweek', 'new', 'space:E-G-LIBRARY'],
  ] as const) {
    await goToPlace(page, place);
    await page.waitForTimeout(1500);
    await play(page, id, mode);
    await startCard(page);
    await page.waitForTimeout(8000);
    // Exam week begins alone at the desk; whoever comes later is watched all the same.
    await check(page, id, id === 'examweek' ? 0 : 2);
    await page.screenshot({ path: `test-results/covered-${id}.png` });
    await leave(page);
    await putAway(page);
  }
  expect(errors).toEqual([]);
});

test('the group photo in the garden', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = await setup(page);
  await startNewGame(page);
  await setTime(page, 'Sat', '10:00');
  await goToPlace(page, 'area:fountain-1');
  await page.waitForFunction(
    () => window.__groupPhoto?.report().every((p) => p.ready),
    undefined,
    { timeout: 60_000 },
  );
  await page.waitForTimeout(1500);
  await check(page, 'group photo', 2);
  await page.screenshot({ path: 'test-results/covered-group-photo.png' });
  expect(errors).toEqual([]);
});

test('on a broken line nobody comes uncovered', async ({ page }) => {
  test.setTimeout(240_000);
  await setup(page);
  // Two of the four bodies never arrive.
  await page.route(/people\/student_f[13]\.glb/, (r) => r.abort());
  await startNewGame(page);
  await setTime(page, 'Mon', '12:30');
  await goToPlace(page, 'area:lawns-central');
  await page.waitForTimeout(20_000);
  await check(page, 'broken line');
});
