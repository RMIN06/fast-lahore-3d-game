import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { goToPlace, startNewGame } from './helpers';

// The games around the campus: each one starts from the phone, explains itself,
// can be played to its end, and leaves weather, clock, lights, view and lens
// exactly as they were. The development server hands out the game's own modules,
// so the tests read and steer the running game through them.

test.use({ viewport: { width: 960, height: 540 } });

const MODES: Record<string, string> = {
  raindash: 'gate-library',
  photohunt: 'round',
  fogfriend: 'rounds',
  ghostrace: 'gate5-f',
  kites: 'dusk',
  afterdark: 'night',
};

/** Everything a game could forget to put back. The clock is stopped meanwhile. */
const world = (page: Page) =>
  page.evaluate(async () => {
    const at = (p: string) => import(/* @vite-ignore */ p);
    const { gameClock } = await at('/src/state/clock-store.ts');
    const weather = await at('/src/state/weather-store.ts');
    const { pretend, skyMinutes } = await at('/src/state/pretend.ts');
    const { air } = await at('/src/realism/atmosphere.ts');
    const { roof } = await at('/src/systems/roof-map.ts');
    const { usePlayerStore } = await at('/src/state/player-store.ts');
    return JSON.parse(
      JSON.stringify({
        minutes: gameClock.minutes,
        day: gameClock.day,
        paused: gameClock.paused,
        speed: gameClock.speed,
        sky: skyMinutes(),
        look: { ...weather.weatherLook, flashAt: 0 },
        now: weather.weatherNow(),
        picked: weather.useWeatherStore.getState().picked,
        pretend,
        power: air.uPower.value,
        torch: air.uTorch.value,
        lamps: air.uLamps.value.map((l: { w: number }) => l.w > 0),
        roof: roof.want,
        view: usePlayerStore.getState().mode,
        page: document.documentElement.className,
      }),
    );
  });

async function setup(page: Page) {
  await page.routeWebSocket(/.*/, () => {});
  await page.addInitScript(() => {
    localStorage.setItem(
      'fast-lahore.settings.v1',
      JSON.stringify({ graphics: 'low', volume: 0.8, clock: 'fast' }),
    );
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startNewGame(page);
  // A cloudy afternoon, and the clock stands still: then "as before" is exact.
  await page.evaluate(async () => {
    const at = (p: string) => import(/* @vite-ignore */ p);
    const { gameClock } = await at('/src/state/clock-store.ts');
    const { useWeatherStore } = await at('/src/state/weather-store.ts');
    useWeatherStore.getState().pick('cloudy');
    gameClock.paused = true;
  });
  // The weather settles. While the campus loads the picture can stand still for a moment: three times the same.
  let last = '',
    times = 0;
  await expect
    .poll(
      async () => {
        const now = JSON.stringify((await world(page)).look);
        times = now === last ? times + 1 : 0;
        last = now;
        // A new picture was drawn in between.
        await page.evaluate(
          () => new Promise((done) => requestAnimationFrame(() => done(0))),
        );
        return times >= 3;
      },
      { timeout: 60_000, intervals: [1500] },
    )
    .toBe(true);
  return errors;
}

const hud = (page: Page) => page.getByTestId('minigame-hud');
const state = async (page: Page) =>
  (await hud(page)
    .getAttribute('data-state', { timeout: 4000 })
    .catch(() => '')) ?? '';

/** What a game shows before its clock runs: the start card, or its own brief. */
const card = (page: Page) =>
  page.getByTestId('start-card').or(page.getByTestId('world-brief'));

async function open(page: Page, id: string, mode = MODES[id]!) {
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await phone.getByTestId(`play-${id}-${mode}`).click();
  await expect(phone).toBeHidden();
  await expect(page.getByTestId('mg-id')).toHaveText(`${id}:${mode}`);
  await expect(card(page)).toBeVisible({ timeout: 30_000 });
}
const begin = async (page: Page) => {
  await page.keyboard.press('KeyE');
  await expect(card(page)).toBeHidden();
};
/** Out of a game: from its card at once, else by way of the Esc menu if it has one. */
async function leave(page: Page) {
  await page.keyboard.press('Escape');
  const menu = page.getByTestId('esc-leave');
  const gone = async () =>
    (await page.getByTestId('mg-id').textContent())?.trim() === 'none';
  await expect
    .poll(async () => (await menu.isVisible()) || (await gone()))
    .toBe(true);
  if (await menu.isVisible()) await menu.click();
  await expect.poll(gone).toBe(true);
}

/** `crossed`: the player has been to another part of the campus. */
async function expectBack(
  page: Page,
  id: string,
  how: string,
  before: object,
  crossed = true,
) {
  await expect(page.getByTestId('mg-last')).toHaveText(`${id}:${how}`);
  // Whoever crossed the campus left some rooms behind: the campus puts their
  // bodies away, so only what is drawn can be compared then.
  await expect(page.getByTestId('mg-leaks')).toHaveText(
    crossed ? / objects 0$/ : 'bodies 0 colliders 0 objects 0',
  );
  await expect(hud(page)).toBeHidden();
  // Lamps are chosen again with the next picture, which takes longer on a slow computer.
  await page.waitForTimeout(400);
  await expect.poll(() => world(page), { timeout: 10_000 }).toEqual(before);
}

/** The running game itself (the phone starts a stand-in that holds it). */
const inside = <T>(page: Page, work: string): Promise<T> =>
  page.evaluate(async (code) => {
    const at = (p: string) => import(/* @vite-ignore */ p);
    const store = await at('/src/state/minigame-store.ts');
    const game = store.sessionRef.current?.inner;
    const player = store.physicsRef.current.player;
    return new Function('game', 'player', code)(game, player);
  }, work) as Promise<T>;

test('Esc leaves every game, and everything is as it was', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = await setup(page);
  for (const [id, mode] of Object.entries(MODES)) {
    if (id === 'kites') await goToPlace(page, 'area:cricket-ground');
    await page.waitForTimeout(600);
    const before = await world(page);
    // Once from the explanation, once in the middle of the game.
    for (const play of [false, true]) {
      await open(page, id, mode);
      if (play) {
        await begin(page);
        await page.waitForTimeout(1500);
        if (id !== 'ghostrace')
          expect((await world(page)).pretend).not.toEqual(
            (before as { pretend: object }).pretend,
          );
      }
      await leave(page);
      await expectBack(page, id, 'exited', before, false);
    }
  }
  expect(errors).toEqual([]);
});

test('going to the title in the middle of the night brings the day back', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors = await setup(page);
  await open(page, 'afterdark');
  await begin(page);
  await expect
    .poll(() => state(page), { timeout: 15_000 })
    .toContain('dark true');
  await page.evaluate(async () => {
    const at = (p: string) => import(/* @vite-ignore */ p);
    (await at('/src/state/app-store.ts')).useAppStore.setState({
      screen: 'title',
    });
  });
  await expect(page.getByRole('button', { name: 'New game' })).toBeVisible();
  const after = (await world(page)) as {
    pretend: object;
    torch: { w?: number };
  };
  expect(after.pretend).toEqual({ hold: false, empty: false, power: [] });
  expect(after.torch.w).toBe(0);
  expect(errors).toEqual([]);
});

test('rain dash: from roof to roof to the goal', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = await setup(page);
  const before = await world(page);
  await open(page, 'raindash');
  await begin(page);
  await page.waitForTimeout(3600);
  // Standing in the open one gets wet.
  await expect
    .poll(
      async () => Number(/wet ([\d.]+)/.exec(await state(page))?.[1] ?? 0),
      { timeout: 20_000 },
    )
    .toBeGreaterThan(1);
  // Under a tree on the way it is dry again, also when one looks away from it.
  await inside(page, 'player.teleport([...game.trees[0]])');
  await expect
    .poll(() => inside<number>(page, 'return game.dash.wet'), {
      timeout: 20_000,
    })
    .toBe(0);
  // A gust turns the umbrella over; three presses bring it back.
  await inside(
    page,
    'player.teleport([...game.from]); game.storm.nextGust = 0.1; game.storm.nextBurst = 60;',
  );
  await expect.poll(() => state(page), { timeout: 20_000 }).toContain(' over');
  for (let i = 0; i < 3; i += 1) {
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(250);
  }
  expect(await inside(page, 'return game.dash.over')).toBe(false);
  // The goal does not count before the friend has given the last page.
  await inside(page, 'player.teleport([...game.to])');
  await page.waitForTimeout(800);
  expect(await inside(page, 'return game.stage')).toBe('play');
  await inside(page, 'player.teleport([...game.via])');
  await expect.poll(() => state(page), { timeout: 10_000 }).toContain(' met');
  await inside(page, 'player.teleport([...game.to])');
  await expect(page.getByTestId('mg-last')).toHaveText('raindash:finished', {
    timeout: 25_000,
  });
  await expect(page.getByText(/pages dry in/)).toBeVisible();
  await expectBack(page, 'raindash', 'finished', before);
  // Another round: Enter on the result is enough.
  await page.keyboard.press('Enter');
  await expect(card(page)).toBeVisible({ timeout: 30_000 });
  await leave(page);
  await expectBack(page, 'raindash', 'exited', before);
  expect(errors).toEqual([]);
});

test('photo hunt: the same place and view give full points', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors = await setup(page);
  const before = await world(page);
  await open(page, 'photohunt');
  await begin(page);
  for (let i = 0; i < 5; i += 1) {
    await expect(page.locator('.world-photo img')).toBeVisible();
    await expect
      .poll(() =>
        page
          .locator('.world-photo img')
          .evaluate((img) => (img as HTMLImageElement).naturalWidth),
      )
      .toBeGreaterThan(300);
    await inside(
      page,
      `const s = game.spot; player.teleport([...s.at]); player.setYaw(s.yaw);`,
    );
    await page.waitForTimeout(500);
    await inside(page, 'game.zoom = game.spot.zoom');
    await expect
      .poll(async () => Number(/score (\d+)/.exec(await state(page))?.[1]))
      .toBeGreaterThan(75);
    // Three photographs unless one is good enough at once.
    for (let n = 0; n < 3; n += 1) {
      const at = await inside<number>(
        page,
        'return game?.round.scores.length ?? 5',
      );
      if (at > i) break;
      await inside(page, 'game.zoom = game.spot.zoom');
      const shots = await inside<number>(page, 'return game?.shots ?? 99');
      await page.mouse.click(480, 300);
      // A slow computer needs longer than a moment for its next picture.
      await expect
        .poll(() => inside<number>(page, 'return game?.shots ?? 99'))
        .toBeGreaterThan(Math.min(shots, 98));
      await page.waitForTimeout(400);
    }
  }
  await expect(page.getByTestId('mg-last')).toHaveText('photohunt:finished', {
    timeout: 10_000,
  });
  await expectBack(page, 'photohunt', 'finished', before);
  expect(errors).toEqual([]);
});

test('lost in the fog: three rounds, a wrong person, captions', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors = await setup(page);
  const before = await world(page);
  await open(page, 'fogfriend');
  await begin(page);
  // The film of the beginning; E skips it. The first round has captions.
  await expect.poll(() => state(page)).toContain('film opening');
  await page.keyboard.press('KeyE');
  await expect.poll(() => state(page)).toContain('film -');
  await page.mouse.click(480, 300);
  await expect(page.getByTestId('world-captions')).toContainText(
    /Zain|Oye|clap/,
    {
      timeout: 12_000,
    },
  );
  const beside = (who: number) =>
    inside(
      page,
      `const [x, y, z] = game.callers[${who}].who.at; player.teleport([x + 1.2, y, z]);`,
    );
  await beside(1);
  await page.waitForTimeout(500);
  await page.keyboard.press('KeyE');
  await expect(page.locator('.world-flash')).toContainText('+10 s');
  for (let round = 1; round <= 3; round += 1) {
    await expect
      .poll(() => state(page), { timeout: 15_000 })
      .toContain(`round ${round} `);
    await beside(0);
    await page.waitForTimeout(500);
    await page.keyboard.press('KeyE');
    if (round < 3)
      await expect
        .poll(() => state(page), { timeout: 8000 })
        .toContain(`found ${round}`);
  }
  await expect(page.getByTestId('mg-last')).toHaveText('fogfriend:finished', {
    timeout: 15_000,
  });
  await expect(page.getByText('Found Zain 3 of 3 times')).toBeVisible();
  await expectBack(page, 'fogfriend', 'finished', before);
  expect(errors).toEqual([]);
});

test('ghost race: a run is kept and comes back as the ghost', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors = await setup(page);
  const before = await world(page);
  const run = async () => {
    await begin(page);
    await page.waitForTimeout(3500);
    // Along the way at about 8 m/s, every frame a small step.
    await page.evaluate(async () => {
      const at = (p: string) => import(/* @vite-ignore */ p);
      const store = await at('/src/state/minigame-store.ts');
      const { pointAlong } = await at('/src/minigames/world/routes.ts');
      const game = store.sessionRef.current.inner;
      const { player } = store.physicsRef.current;
      let last = performance.now(),
        d = 0;
      await new Promise<void>((done) => {
        const step = () => {
          const now = performance.now();
          d += Math.min(0.1, (now - last) / 1000) * 8;
          last = now;
          if (!store.sessionRef.current || d > game.metres + 5) return done();
          player.teleport(pointAlong(game.way, d).at);
          requestAnimationFrame(step);
        };
        step();
      });
    });
    await expect(page.getByTestId('mg-last')).toHaveText('ghostrace:finished', {
      timeout: 15_000,
    });
  };
  await open(page, 'ghostrace');
  expect(await state(page)).toContain('own false');
  await run();
  await expectBack(page, 'ghostrace', 'finished', before);
  await page.getByTestId('mg-again').click();
  await expect(page.getByTestId('world-brief')).toBeVisible();
  expect(await state(page)).toContain('own true');
  await begin(page);
  await page.waitForTimeout(3800);
  // Nobody can jump to the finish.
  await inside(page, 'player.teleport([...game.gates.at(-1).at])');
  await expect(page.getByText('this run does not count')).toBeVisible();
  await expectBack(page, 'ghostrace', 'finished', before);
  expect(errors).toEqual([]);
});

test('kites: keys fly the kite, a cut line ends the duel', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = await setup(page);
  await goToPlace(page, 'area:cricket-ground');
  await page.waitForTimeout(600);
  const before = await world(page);
  await open(page, 'kites');
  await begin(page);
  const nose = async () =>
    Number(/me [-\d.]+,[-\d.]+,([-\d.]+)/.exec(await state(page))?.[1]);
  await page.keyboard.down('KeyD');
  await expect.poll(nose, { timeout: 5000 }).toBeGreaterThan(0.4);
  await page.keyboard.up('KeyD');
  const line = await inside<number>(page, 'return game.me.line');
  await page.keyboard.down('KeyS');
  await page.waitForTimeout(900);
  await page.keyboard.up('KeyS');
  expect(await inside<number>(page, 'return game.me.line')).toBeGreaterThan(
    line + 2,
  );
  for (let i = 1; i <= 3; i += 1) {
    // The rival's line is nearly through, and both are held across each other.
    await expect(async () => {
      await inside(
        page,
        `if (!game || game.mine.loose || game.his.loose) return;
         Object.assign(game.me, { side: 0.35, up: 0.7, line: 45, nose: 0, health: 1, strain: 0 });
         Object.assign(game.he, { side: -0.2, up: 0.7, line: 45, health: 0.01 });`,
      );
      await page.waitForTimeout(250);
      expect(await state(page)).toContain(`cuts ${i} `);
    }).toPass({ timeout: 20_000 });
  }
  await expect(page.getByTestId('mg-last')).toHaveText('kites:finished', {
    timeout: 15_000,
  });
  await expect(page.getByText(/The sky is yours/)).toBeVisible();
  await expectBack(page, 'kites', 'finished', before);
  expect(errors).toEqual([]);
});

test('campus after dark: four boxes, then the light is back', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors = await setup(page);
  const before = await world(page);
  await open(page, 'afterdark');
  await begin(page);
  await expect
    .poll(() => state(page), { timeout: 15_000 })
    .toContain('dark true');
  // Walks from box to box and works with the keys that the game itself names.
  let down = false;
  await expect(async () => {
    const todo = await inside<string>(
      page,
      `if (!game) return 'over';
       const b = game.boxes[game.done];
       if (game.todo === 'walk' && b && !game.cinema) {
         // Past the bin and the cardboard, then to the door of the box.
         const from = game.steps || game.done !== 1 ? undefined : game.bin.fallen ? game.board.position : game.bin.group.position;
         const p = from && game.boardT < 0 ? { x: from.x + 1.5, z: from.z + 1.5 } : b.world(0, 0, -1.2);
         player.teleport([p.x, b.at[1] + 0.05, p.z]);
         player.setYaw(b.yaw + Math.PI);
       }
       const n = Number(/^do (\\d+)/.exec(game.todo)?.[1] ?? -1), t = n < 0 ? undefined : game.open.targets()[n];
       if (t) game.pointer.set(-t.x, t.y);
       return t ? (game.picked === n ? 'press' : 'wait') : game.todo;`,
    );
    const pull = todo === 'lever' || todo === 'cord';
    if (pull !== down || todo === 'cord') {
      if (down) await page.keyboard.up('KeyE');
      if (pull && !(down && todo === 'cord')) await page.keyboard.down('KeyE');
      down = pull && !(down && todo === 'cord');
    }
    if (todo === 'press' || todo === 'open') await page.keyboard.press('KeyE');
    await page.waitForTimeout(todo === 'cord' ? 650 : 120);
    expect(todo).toBe('over');
  }).toPass({ timeout: 200_000, intervals: [10] });
  await expect(page.getByTestId('mg-last')).toHaveText('afterdark:finished', {
    timeout: 40_000,
  });
  await expect(page.getByText('The campus shines again')).toBeVisible();
  await expectBack(page, 'afterdark', 'finished', before);
  expect(errors).toEqual([]);
});
