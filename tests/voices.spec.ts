import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type * as SalamStore from '../src/state/salam-store';
import type * as PlayerStore from '../src/state/player-store';
import type * as TaskStore from '../src/state/task-store';
import type * as Greetings from '../src/systems/greetings';
import { goToPlace, startNewGame } from './helpers';

// M16: people greet the player with recorded salams; the text shows it as well.

test.use({ viewport: { width: 960, height: 540 } });

type Heard = Greetings.Greeting & { ms: number };
type Watched = Window & {
  greetings: Heard[];
  levels: { ms: number; db: number }[];
};

/** Every greeting from now on, with the time. */
const watch = (page: Page) =>
  page.evaluate(async () => {
    const path = '/src/systems/greetings.ts';
    const { onGreeting } = (await import(path)) as typeof Greetings;
    const w = window as unknown as Watched;
    w.greetings = [];
    onGreeting((g) => w.greetings.push({ ...g, ms: performance.now() }));
  });
const greetings = (page: Page) =>
  page.evaluate(() => (window as unknown as Watched).greetings);

/** Puts the player in front of somebody who stands or sits, looking at them. */
const face = (page: Page, body: 'male' | 'female', not: string[] = []) =>
  page.evaluate(
    async ([wanted, seen]) => {
      const paths = ['/src/state/salam-store.ts', '/src/state/player-store.ts'];
      const { crowd } = (await import(paths[0]!)) as typeof SalamStore;
      const { usePlayerStore } = (await import(
        paths[1]!
      )) as typeof PlayerStore;
      const player = usePlayerStore.getState();
      const [px, , pz] = player.position;
      const found = [...crowd.people.values()]
        .filter(
          ({ npc, motion }) =>
            npc.day.body === wanted &&
            npc.status === 'dwell' &&
            motion.activity !== 'pray' &&
            !['class', 'prayer'].includes(
              npc.day.activities[npc.index]?.kind ?? '',
            ) &&
            !seen.includes(npc.day.id),
        )
        .sort(
          (a, b) =>
            Math.hypot(a.npc.position[0] - px, a.npc.position[2] - pz) -
            Math.hypot(b.npc.position[0] - px, b.npc.position[2] - pz),
        )[0];
      if (!found) return undefined;
      const { npc, yaw } = found;
      const [x, y, z] = npc.position;
      player.requestTeleport({
        position: [x - Math.sin(yaw) * 1.5, y + 0.05, z - Math.cos(yaw) * 1.5],
        yaw: yaw + Math.PI,
      });
      return npc.day.id;
    },
    [body, not] as const,
  );

/** Stands in front of one after the other until somebody greets. */
async function meet(page: Page, body: 'male' | 'female') {
  const tried: string[] = [];
  const before = (await greetings(page)).length;
  for (let i = 0; i < 8; i += 1) {
    const id = await face(page, body, tried);
    if (!id) break;
    tried.push(id);
    // The pause after the last greeting is 12 s.
    for (let k = 0; k < 28; k += 1) {
      const hit = (await greetings(page))
        .slice(before)
        .find((g) => g.kind === 'notice' && g.bodies[0] === body);
      if (hit) return hit;
      await page.waitForTimeout(500);
    }
  }
  throw new Error(`nobody (${body}) greeted; tried ${tried.join(', ')}`);
}

test('people greet with a salam, a voice and a text; G answers', async ({
  page,
}) => {
  test.setTimeout(280_000);
  const errors: string[] = [];
  const fetched: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('request', (r) => {
    if (r.url().includes('voices.mp3')) fetched.push(r.url());
  });
  // Not part of the first load: the title page fetches the game ahead.
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'New game' })).toBeVisible();
  await page.waitForTimeout(4000);
  expect(fetched).toEqual([]);
  // startNewGame loads the page again, with the settings of the tests.
  await page.goto('about:blank');
  await startNewGame(page);
  await watch(page);
  await page.mouse.click(480, 300);
  await expect(page.getByTestId('audio-state')).toHaveText('running');

  // How loud the whole game is, ten times a second.
  await page.evaluate(async () => {
    const path = '/src/state/audio-store.ts';
    const { audioEngine } = (await import(/* @vite-ignore */ path)) as {
      audioEngine: { ctx: AudioContext; master: GainNode };
    };
    const ear = audioEngine.ctx.createAnalyser();
    ear.fftSize = 4096;
    audioEngine.master.connect(ear);
    const wave = new Float32Array(ear.fftSize);
    const w = window as unknown as Watched;
    w.levels = [];
    setInterval(() => {
      ear.getFloatTimeDomainData(wave);
      const power = wave.reduce((sum, v) => sum + v * v, 0) / wave.length;
      w.levels.push({
        ms: performance.now(),
        db: 10 * Math.log10(power + 1e-12),
      });
    }, 100);
  });

  // Lunch: many people in the cafe.
  await page.keyboard.press('KeyT');
  const panel = page.getByRole('dialog', { name: 'Time panel' });
  await panel.getByRole('combobox', { name: 'Day' }).selectOption('Mon');
  await panel.getByLabel('Time', { exact: true }).fill('12:40');
  await panel.getByRole('button', { name: 'Set time' }).click();
  await page.keyboard.press('KeyT');
  await expect(panel).toBeHidden();
  await goToPlace(page, 'space:F-G-CAFE');
  await page.waitForTimeout(3000);
  await expect.poll(() => fetched.length).toBe(1);

  const line = page.getByTestId('greeting');
  // Whoever is spoken to begins with it, over the conversation. First of all, as
  // later all of the staff may have greeted already.
  const before = (await greetings(page)).map((g) => g.speaker);
  const staff = await page.evaluate(async (greeted) => {
    const paths = ['/src/state/salam-store.ts', '/src/state/task-store.ts'];
    const { crowd } = (await import(paths[0]!)) as typeof SalamStore;
    const { useTaskStore } = (await import(paths[1]!)) as typeof TaskStore;
    const seller = [...crowd.people.values()].find(
      ({ npc }) =>
        npc.day.archetype === 'cafe_staff' && !greeted.includes(npc.day.id),
    )!;
    useTaskStore.setState({
      focus: {
        id: 'test',
        type: 'fixture',
        position: [...seller.npc.position],
        height: 1,
        label: 'Counter',
        verb: 'Order',
      },
    });
    useTaskStore.getState().openDialogue('photocopy', 'Shopkeeper', {}, false);
    return seller.npc.day.id;
  }, before);
  await expect(page.getByTestId('dialogue')).toBeVisible();
  await expect(line).toHaveAttribute('data-kind', 'talk');
  expect((await greetings(page)).at(-1)).toMatchObject({ speaker: staff });
  await page.waitForTimeout(900); // both have faded in
  await page.screenshot({ path: 'reference/out/voices/salam-talk.png' });
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('dialogue')).toBeHidden();
  // One Esc ends the conversation and nothing else: no pause menu behind it.
  await page.waitForTimeout(1000);
  await expect(page.getByRole('dialog', { name: /pause/i })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Resume' })).toBeHidden();

  const his = await meet(page, 'male');
  await expect(line).toContainText('Assalam-o-Alaikum');
  await expect(line).toContainText('Wa Alaikum Assalam');
  await page.screenshot({ path: 'reference/out/voices/salam.png' });
  await page.keyboard.press('KeyG');
  await expect(line).toHaveText('You: Wa Alaikum Assalam');
  expect((await greetings(page)).at(-1)).toMatchObject({
    kind: 'answer',
    speaker: 'player',
    listener: his.speaker,
  });
  await expect(line).toBeHidden({ timeout: 6000 });

  // A woman greets with the text, never with one of these voices.
  const hers = await meet(page, 'female');
  expect(hers.voiced).toBe(false);
  await expect(line).toContainText('Assalam-o-Alaikum');
  await page.screenshot({ path: 'reference/out/voices/salam-her.png' });

  // Nobody speaks up while the phone is open.
  await page.keyboard.press('KeyP');
  await expect(line).toBeHidden();
  const count = (await greetings(page)).length;
  await page.waitForTimeout(14_000);
  expect((await greetings(page)).length).toBe(count);
  await page.keyboard.press('KeyP');

  const frames = await page.evaluate(
    () =>
      new Promise<number>((done) => {
        const start = performance.now();
        let n = 0;
        const next = () => {
          n += 1;
          if (performance.now() - start < 5000) requestAnimationFrame(next);
          else done(n / 5);
        };
        next();
      }),
  );
  console.log(`cafe at lunch: ${frames.toFixed(0)} FPS`);
  const levels = await page.evaluate(
    () => (window as unknown as Watched).levels,
  );
  const loud = (from: number, to: number) => {
    const part = levels.filter((l) => l.ms >= from && l.ms < to);
    return Math.max(...part.map((l) => l.db));
  };
  for (const g of await greetings(page))
    console.log(
      `${(g.ms / 1000).toFixed(1)} s ${g.kind} by ${g.speaker} (${g.bodies[0]}), ` +
        `voiced ${g.voiced}: ${loud(g.ms - 1000, g.ms).toFixed(1)} dB before, ` +
        `${loud(g.ms, g.ms + 1300).toFixed(1)} dB while they greet`,
    );

  const all = (await greetings(page)).filter((g) => g.kind !== 'answer');
  const starts = all.filter((g) => g.kind !== 'talk').map((g) => g.ms);
  for (let i = 1; i < starts.length; i += 1)
    expect(starts[i]! - starts[i - 1]!).toBeGreaterThan(11_900);
  expect(all.some((g) => g.voiced && g.bodies[0] === 'male')).toBe(true);
  expect(all.some((g) => g.voiced && g.bodies[0] === 'female')).toBe(false);
  expect(new Set(all.map((g) => g.speaker)).size).toBe(all.length);
  expect(fetched).toHaveLength(1);
  expect(errors).toEqual([]);
});
