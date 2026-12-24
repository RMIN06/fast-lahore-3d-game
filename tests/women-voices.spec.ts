import { expect, test } from '@playwright/test';
import type * as SalamStore from '../src/state/salam-store';
import type * as PlayerStore from '../src/state/player-store';
import type * as Greetings from '../src/systems/greetings';
import type * as VoicesModule from '../src/world/voices';
import type { AudioEngine } from '../src/world/audio-engine';
import { goToPlace, startNewGame } from './helpers';

// M17: women greet with recordings of women; "Hello" only among friends.

test.use({ viewport: { width: 960, height: 540 } });

type Watched = Window & { played: string[]; greetings: Greetings.Greeting[] };

test('a woman greets the player with the voice of a woman', async ({
  page,
}) => {
  test.setTimeout(200_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startNewGame(page);
  await page.mouse.click(480, 300);
  await expect(page.getByTestId('audio-state')).toHaveText('running');

  // Every recording that is really played, and every greeting.
  await page.evaluate(async () => {
    const paths = ['/src/world/voices.ts', '/src/systems/greetings.ts'];
    const { Voices } = (await import(paths[0]!)) as typeof VoicesModule;
    const { onGreeting } = (await import(paths[1]!)) as typeof Greetings;
    const w = window as unknown as Watched;
    w.played = [];
    w.greetings = [];
    onGreeting((g) => w.greetings.push(g));

    const say = Voices.prototype.say;
    Voices.prototype.say = function (saying) {
      const heard = say.call(this, saying);
      if (heard) w.played.push(saying.cue.id);
      return heard;
    };
  });

  // Lunch: many people in the cafe.
  await page.keyboard.press('KeyT');
  const panel = page.getByRole('dialog', { name: 'Time panel' });
  await panel.getByRole('combobox', { name: 'Day' }).selectOption('Mon');
  await panel.getByLabel('Time', { exact: true }).fill('12:40');
  await panel.getByRole('button', { name: 'Set time' }).click();
  await page.keyboard.press('KeyT');
  await goToPlace(page, 'space:F-G-CAFE');
  await page.waitForTimeout(3000);

  const voicedByHer = () =>
    page.evaluate(() =>
      (window as unknown as Watched).greetings.some(
        (g) => g.kind === 'notice' && g.voiced && g.bodies[0] === 'female',
      ),
    );
  // In front of one woman after the other until one is heard.
  const tried: string[] = [];
  for (let i = 0; i < 8 && !(await voicedByHer()); i += 1) {
    const id = await page.evaluate(async (seen) => {
      const paths = ['/src/state/salam-store.ts', '/src/state/player-store.ts'];
      const { crowd } = (await import(paths[0]!)) as typeof SalamStore;
      const { usePlayerStore } = (await import(
        paths[1]!
      )) as typeof PlayerStore;
      const player = usePlayerStore.getState();
      const [px, , pz] = player.position;
      const away = ([x, , z]: readonly number[]) =>
        Math.hypot(x! - px, z! - pz);
      const found = [...crowd.people.values()]
        .filter(
          ({ npc, motion }) =>
            npc.day.body === 'female' &&
            npc.status === 'dwell' &&
            motion.activity !== 'pray' &&
            !['class', 'prayer'].includes(
              npc.day.activities[npc.index]?.kind ?? '',
            ) &&
            !seen.includes(npc.day.id),
        )
        .sort((a, b) => away(a.npc.position) - away(b.npc.position))[0];
      if (!found) return undefined;
      const [x, y, z] = found.npc.position;
      const { yaw } = found;
      player.requestTeleport({
        position: [x - Math.sin(yaw) * 1.5, y + 0.05, z - Math.cos(yaw) * 1.5],
        yaw: yaw + Math.PI,
      });
      return found.npc.day.id;
    }, tried);
    if (!id) break;
    tried.push(id);
    for (let k = 0; k < 28 && !(await voicedByHer()); k += 1)
      await page.waitForTimeout(500);
  }
  expect(await voicedByHer(), `tried ${tried.join(', ')}`).toBe(true);
  await expect(page.getByTestId('greeting')).toContainText('Assalam-o-Alaikum');
  await page.screenshot({ path: 'reference/out/voices/woman.png' });

  // Whoever was heard, women with voices of women only, men with those of men.
  const { played, voiced } = await page.evaluate(() => {
    const w = window as unknown as Watched;
    return { played: w.played, voiced: w.greetings.filter((g) => g.voiced) };
  });
  console.log('played:', played.join(', '));
  expect(played).toHaveLength(voiced.length);
  voiced.forEach((g, i) =>
    expect(played[i]!.startsWith('woman-'), played[i]).toBe(
      g.bodies[0] === 'female',
    ),
  );

  // All three sound in this browser: played alone, with their level measured.
  const levels = await page.evaluate(async () => {
    const paths = ['/src/state/audio-store.ts', '/src/world/voices.ts'];
    const { audioEngine } = (await import(paths[0]!)) as {
      audioEngine: AudioEngine;
    };
    const { CUES, cutCue } = (await import(paths[1]!)) as typeof VoicesModule;
    const bytes = await (await fetch('/audio/voices.mp3')).arrayBuffer();
    const file = await audioEngine.ctx!.decodeAudioData(bytes);
    const data = file.getChannelData(0);
    return CUES.map((cue) => {
      const cut = cutCue(data, file.sampleRate, cue);
      const power = cut.reduce((sum, v) => sum + v * v, 0) / cut.length;
      return {
        id: cue.id,
        off: cut.length / file.sampleRate - cue.length,
        db: 10 * Math.log10(power + 1e-12),
      };
    });
  });
  for (const { id, off, db } of levels) {
    console.log(`${id}: ${db.toFixed(1)} dB, ${off.toFixed(3)} s longer`);
    expect(Math.abs(off), id).toBeLessThan(0.1);
    expect(db, id).toBeGreaterThan(-32);
    expect(db, id).toBeLessThan(-15);
  }

  // The line for "Hello" says so and offers no answer.
  await page.evaluate(async () => {
    const path = '/src/state/salam-store.ts';
    const { useSalamStore } = (await import(path)) as typeof SalamStore;
    useSalamStore.getState().show('A student to a friend', {
      kind: 'friends',
      speaker: 'a',
      listener: 'b',
      bodies: ['female', 'female'],
      at: [0, 0, 0],
      voiced: true,
      whispered: false,
      hello: true,
    });
  });
  await expect(page.getByTestId('greeting')).toHaveText(
    'A student to a friend: Hello',
  );
  expect(errors).toEqual([]);
});
