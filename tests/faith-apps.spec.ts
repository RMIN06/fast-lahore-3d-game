import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { goToPlace, startNewGame } from './helpers';

// The Quran, prayer, dua and tasbeeh apps and the quiet spot. The texts are
// compared with the source itself (no verse is written in this file), so the
// first test needs the internet; without it, it is skipped.

const SOURCE = 'https://ummahapi.com/api';

interface Verse {
  verse_key: string;
  arabic: string;
  translations: Record<string, string>;
}
interface About {
  number: number;
  name_english: string;
  verses_count: number;
  bismillah_pre: boolean;
}
const source = async <T>(path: string): Promise<T> =>
  ((await (await fetch(SOURCE + path)).json()) as { data: T }).data;

const key = async (page: Page, code: string) => {
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await page.keyboard.press(code);
};

/** Opens the phone at an app, wherever it was left. */
async function openApp(page: Page, id: string) {
  await key(page, 'p');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  const home = phone.getByTestId('phone-home');
  await expect(home).toBeVisible();
  if (await home.isEnabled()) await home.click();
  await phone.getByTestId(`open-${id}`).click();
  return phone;
}

async function putAway(page: Page) {
  await key(page, 'p');
  await expect(page.getByRole('dialog', { name: 'Phone' })).toBeHidden();
}

async function setTime(page: Page, day: string, time: string) {
  await key(page, 't');
  const panel = page.getByRole('dialog', { name: 'Time panel' });
  await panel.getByRole('combobox', { name: 'Day' }).selectOption(day);
  await panel.getByLabel('Time', { exact: true }).fill(time);
  await panel.getByRole('button', { name: 'Set time' }).click();
  await key(page, 't');
  await expect(panel).toBeHidden();
}

/** What stands in the page, exactly as it is in the document. */
const shown = (box: Locator, selector: string) =>
  box
    .locator(selector)
    .evaluateAll((all) => all.map((el) => el.textContent ?? ''));

test('the Quran is shown letter for letter, keeps its places and never half a text', async ({
  page,
}) => {
  test.setTimeout(240_000);
  let surahs: About[] = [];
  let fatihah: Verse[] = [];
  try {
    ({ surahs } = await source<{ surahs: About[] }>('/quran/surahs'));
    fatihah = (await source<{ verses: Verse[] }>('/quran/surah/1')).verses;
  } catch {
    test.skip(true, 'The source cannot be reached from here');
  }
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startNewGame(page);

  let phone = await openApp(page, 'quran');
  const app = page.getByTestId('quran-app');
  // The list comes over the internet: a slow line may take its time.
  await expect(app.getByTestId('surah-list').getByRole('listitem')).toHaveCount(
    114,
    { timeout: 30_000 },
  );
  await expect(app.getByTestId('quran-credit')).toContainText('Tanzil.net');
  await expect(app.getByTestId('ayah-of-day')).toBeVisible();

  // Every kind of beginning: the Basmalah as ayah 1, before ayah 1, and none.
  for (const n of [1, 9, 36, 97, 112]) {
    const about = surahs[n - 1]!;
    const { verses } = await source<{ verses: Verse[] }>(`/quran/surah/${n}`);
    await app.getByRole('searchbox').fill(String(n));
    await app
      .getByTestId('surah-list')
      .getByRole('button', { name: about.name_english })
      .click();
    const text = app.getByTestId('ayahs');
    await expect(text.locator('.ayah')).toHaveCount(about.verses_count);
    expect(await shown(text, '.ayah__text')).toEqual(
      verses.map((v) => v.arabic),
    );
    expect(await shown(text, '.translation')).toEqual(
      verses.map((v) => v.translations.urdu),
    );
    expect(await shown(text, '.basmalah')).toEqual(
      about.bismillah_pre ? [fatihah[0]!.arabic] : [],
    );
    await app.getByTestId('quran-list').click();
  }

  // The whole text is drawn with the bundled typeface, no letter from another.
  await app.getByRole('searchbox').fill('36');
  await app.getByTestId('surah-list').getByRole('button').first().click();
  await expect(app.locator('.ayah')).toHaveCount(83);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument');
  const { nodeIds } = await cdp.send('DOM.querySelectorAll', {
    nodeId: root.nodeId,
    selector: '.ayah__text, .ayah__end, .basmalah',
  });
  expect(nodeIds.length).toBe(83 * 2 + 1);
  const used = new Set<string>();
  for (const nodeId of nodeIds) {
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
    for (const f of fonts) used.add(`${f.familyName}, own ${f.isCustomFont}`);
  }
  expect([...used]).toEqual(['Amiri Quran, own true']);

  // Another translation, Arabic only, a larger text.
  const { verses } = await source<{ verses: Verse[] }>('/quran/surah/36');
  await app.getByLabel('Translation').selectOption('pickthall');
  await expect(app.locator('.translation')).toHaveCount(83);
  expect(await shown(app, '.translation')).toEqual(
    verses.map((v) => v.translations.pickthall),
  );
  await app.getByLabel('Translation').selectOption('none');
  await expect(app.locator('.translation')).toHaveCount(0);
  expect(await shown(app, '.ayah__text')).toEqual(verses.map((v) => v.arabic));
  await app.getByRole('button', { name: 'Larger text' }).click();

  // A bookmark and the last place outlive the phone and the visit.
  const mark = app.getByRole('button', { name: /^Bookmark .*, ayah 40$/ });
  await mark.click();
  await expect(mark).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem('fast-lahore.keep.faith.v1')!).last,
      ),
    )
    .toMatch(/^36:([3-4]\d)$/);
  await key(page, 'p');
  await expect(phone).toBeHidden();
  await key(page, 'p');
  await expect(app.locator('.ayah')).toHaveCount(83);
  await app.getByTestId('quran-list').click();
  await app.getByRole('tab', { name: 'Bookmarks' }).click();
  await expect(app.getByTestId('bookmarks')).toContainText('ayah 40');
  await app.getByTestId('bookmarks').getByRole('button').click();
  await expect(app.locator('[data-ayah="36:40"]')).toBeInViewport();

  // The large page, and Esc back into the game.
  await app.getByTestId('quran-large').click();
  await expect(page.getByRole('dialog', { name: 'Quran' })).toBeVisible();
  expect(await shown(app, '.ayah__text')).toEqual(verses.map((v) => v.arabic));
  await key(page, 'Escape');
  await expect(app).toHaveCount(0);

  // A juz holds the same ayahs, with a heading for every surah in it.
  await key(page, 'p');
  await app.getByTestId('quran-list').click();
  await app.getByRole('tab', { name: 'Juz' }).click();
  await app.getByRole('button', { name: 'Juz 30' }).click();
  const juz = await source<{ verses: Verse[] }>('/quran/juz/30');
  await expect(app.locator('.ayah')).toHaveCount(juz.verses.length);
  expect(await shown(app, '.ayah__text')).toEqual(
    juz.verses.map((v) => v.arabic),
  );
  await expect(app.locator('.surah-head')).toHaveCount(37);

  // The player waits for a permission.
  await expect(app.getByTestId('surah-player')).toHaveCount(0);

  // Without a connection: a message, no text, and it recovers.
  await app.getByTestId('quran-list').click();
  await page.route('**/api/quran?surah=*', (route) => route.abort());
  await app.getByRole('tab', { name: 'Surahs' }).click();
  await app.getByRole('searchbox').fill('103');
  await app.getByTestId('surah-list').getByRole('button').first().click();
  await expect(app.getByTestId('faith-offline')).toBeVisible();
  await expect(app.locator('.ayah')).toHaveCount(0);
  await page.unroute('**/api/quran?surah=*');
  await app.getByRole('button', { name: 'Try again' }).click();
  await expect(app.locator('.ayah')).toHaveCount(3);

  // The duas carry their references.
  await putAway(page);
  phone = await openApp(page, 'duas');
  await phone.getByTestId('dua-kinds').getByRole('button').first().click();
  const duas = await phone.getByTestId('dua').count();
  expect(duas).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('prayer times, the reminder, Friday, the counter and the quiet spot', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startNewGame(page);

  let phone = await openApp(page, 'prayer');
  // The code of the app is fetched when it opens.
  const rows = phone.getByTestId('prayer-times').locator('b');
  await expect(rows).toHaveCount(6, { timeout: 20_000 });
  const times = await rows.allTextContents();
  expect([...times].sort()).toEqual(times);
  await expect(phone.getByTestId('next-prayer')).toContainText('Zuhr');
  await expect(phone.getByTestId('qibla')).toContainText('260° from north');
  // The hours at which the students pray, from the same module.
  await expect(phone.getByTestId('time-dhuhr')).toContainText(
    'Together on campus from 13:03',
  );
  await phone.getByLabel(/Remind me/).check();
  await expect(phone.getByLabel(/Silent/)).toBeChecked();
  await putAway(page);

  // One minute before Asr on a Friday; a game minute is a second here.
  const asr = times[3]!;
  const [h, m] = asr.split(':').map(Number) as [number, number];
  const before = h * 60 + m - 2;
  const text = `${String(Math.floor(before / 60)).padStart(2, '0')}:${String(before % 60).padStart(2, '0')}`;
  await setTime(page, 'Fri', text);
  await expect(page.getByTestId('prayer-note')).toContainText('Asr', {
    timeout: 15_000,
  });

  phone = await openApp(page, 'tasbeeh');
  const count = phone.getByTestId('tasbeeh-count');
  await count.click();
  await page.keyboard.press('Space');
  await page.keyboard.press('Enter');
  await expect(count).toHaveText('3');
  await phone.getByRole('button', { name: 'Start again' }).click();
  await expect(count).toHaveText('0');
  await putAway(page);

  // Under the big tree: sit down, Q opens the Quran on the large page.
  const bench = await page.evaluate(async () => {
    const path = '/src/systems/quiet-spot.ts',
      tasks = '/src/state/task-store.ts',
      world = '/src/world/campus.ts';
    const [{ quietSeats }, { taskData }, { loadedCampus }] = await Promise.all([
      import(/* @vite-ignore */ path),
      import(/* @vite-ignore */ tasks),
      import(/* @vite-ignore */ world),
    ]);
    return [
      ...quietSeats(loadedCampus.campus, taskData().fixtures),
    ] as string[];
  });
  // Somebody may be sitting on one of them.
  for (const id of bench) {
    await goToPlace(page, `fixture:${id}`);
    if (
      (await page
        .getByTestId('interact-prompt')
        .getAttribute('data-focus')
        .catch(() => null)) === id
    )
      break;
  }
  await key(page, 'e');
  await expect(page.getByTestId('quiet-hint')).toBeVisible();
  await key(page, 'q');
  const large = page.getByRole('dialog', { name: 'Quran' });
  await expect(large).toBeVisible();
  await expect(large.getByTestId('quran-friday')).toBeVisible();
  await large.getByRole('button', { name: 'Do not mention this' }).click();
  await expect(large.getByTestId('quran-friday')).toHaveCount(0);
  await key(page, 'Escape');
  await expect(large).toHaveCount(0);
  await expect(page.getByTestId('quiet-hint')).toBeVisible();
  await key(page, 'e');
  await expect(page.getByTestId('quiet-hint')).toHaveCount(0);
  expect(errors).toEqual([]);
});
