import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import type { SharedCricket } from '../src/multiplayer/games/cricket';
import type { SharedFutsal } from '../src/multiplayer/games/futsal';
import { openFriends, startRooms, startTeams } from './multiplayer-helpers';

// Two real pages, 150 ms from one friend to the other: your own steps, shots and
// runs are seen at once, and nobody jumps. It also counts the pictures a second.
//   LAG=0 …   without the delay, to compare

const LAG = Number(process.env.LAG ?? 150);
const SHOTS = process.env.SHOTS ?? '.superpowers/shots';

let stop: (() => Promise<void>) | undefined;
test.beforeAll(async () => {
  test.setTimeout(120_000);
  stop = await startRooms();
});
test.afterAll(() => stop?.());

interface Far {
  futsal: () => SharedFutsal | undefined;
  cricket: () => SharedCricket | undefined;
  /** Pictures, and the time in them (ms). */
  frames: number;
  time: number;
  /** Of all pictures: how long the slowest took (ms). */
  slow: number[];
  /** Everybody who was somewhere else from one picture to the next. */
  jumps: string[];
  /** So many places were compared for that. */
  looked: number;
  /** From your key to what is seen of it (ms). */
  answers: Record<string, number[]>;
  calls: number;
}
declare global {
  interface Window {
    __far?: Far;
  }
}

/** Every word needs half of the way out of a page and half into the next one. */
function slowLine(half: number) {
  const Real = WebSocket;
  window.WebSocket = class extends Real {
    override send(data: Parameters<WebSocket['send']>[0]) {
      setTimeout(() => {
        if (this.readyState === Real.OPEN) super.send(data);
      }, half);
    }
    override set onmessage(hear: WebSocket['onmessage']) {
      super.onmessage = (e) => setTimeout(() => hear?.call(this, e), half);
    }
    override get onmessage() {
      return super.onmessage;
    }
  };
}
/** Browser windows with such a line from the beginning. */
const slowed = (browser: Browser) =>
  new Proxy(browser, {
    get(of, name) {
      if (name === 'newContext')
        return async (...args: Parameters<Browser['newContext']>) => {
          const context = await of.newContext(...args);
          if (LAG) await context.addInitScript(slowLine, LAG / 2);
          return context;
        };
      const it: unknown = Reflect.get(of, name);
      return typeof it === 'function' ? it.bind(of) : it;
    },
  });

async function prepare(page: Page) {
  await page.addStyleTag({ content: '.dev-overlay{display:none}' });
  await page.evaluate(async () => {
    const at = (path: string) => import(/* @vite-ignore */ path);
    const { useFriendsStore } = await at('/src/multiplayer/open.ts');
    await useFriendsStore.getState().open();
    useFriendsStore.getState().close();
    const { sessionRef } = await at('/src/state/minigame-store.ts');
    const inner = () => sessionRef.current?.inner;
    const far: Far = {
      futsal: () => (inner()?.crew && inner()?.men ? inner() : undefined),
      cricket: () => (inner()?.roles && inner()?.match ? inner() : undefined),
      frames: 0,
      time: 0,
      slow: [],
      jumps: [],
      looked: 0,
      answers: {},
      calls: 0,
    };
    window.__far = far;
    const was = new Map<object, { x: number; z: number; seen: boolean }>();
    let last = performance.now(),
      before = 0,
      quiet = 0;
    const look = () => {
      requestAnimationFrame(look);
      const t = performance.now();
      const dt = t - last;
      last = t;
      // This look may come before or after the game's own step of the picture.
      const long = Math.max(dt, before, 16);
      before = dt;
      const f = far.futsal(),
        c = far.cricket();
      const g = f ?? c;
      if (!g) return;
      far.frames += 1;
      far.time += dt;
      far.slow.push(dt);
      far.calls = (f ? f['ctx'] : c!.ctx).renderer?.info.render.calls ?? 0;
      // A replay, the joy and the walk to a kick-off are other pictures.
      const film = f
        ? Boolean(f['party'] ?? f['intro']) ||
          !/^(play|restart)$/.test(f.match.phase) ||
          f.match.restart?.kind === 'kickoff'
        : Boolean(c!['repeats']?.shows ?? c!['intro']);
      quiet = film ? 0 : quiet + dt;
      const all: [string, { x: number; z: number }, boolean, number][] = f
        ? [
            ...f.men.map(
              (m) =>
                [
                  `man ${m.n}${m === f['you'] ? ' (you)' : ''}`,
                  m.who.root.position,
                  m.who.root.visible,
                  11,
                ] as [string, { x: number; z: number }, boolean, number],
            ),
            ['ball', f['shown'].position, f['shown'].visible, 45],
          ]
        : c!.stage.athletes.map((a, i) => [
            `body ${i}`,
            a.root.position,
            a.root.visible,
            11,
          ]);
      for (const [name, p, seen, top] of all) {
        const old = was.get(p);
        was.set(p, { x: p.x, z: p.z, seen });
        if (!old?.seen || !seen || quiet < 700) continue;
        far.looked += 1;
        const d = Math.hypot(p.x - old.x, p.z - old.z);
        if (d > 0.35 + (top * long) / 1000)
          far.jumps.push(
            `${name} ${d.toFixed(2)} m in ${long.toFixed(0)} ms, ${
              f
                ? `${(t / 1000).toFixed(1)} s, own ${f['ownUntil'] > f['time']}, ${f.match.phase} ${f.match.restart?.kind ?? ''} ${f['leading'] ? 'leads' : 'follows'}`
                : `${c!.phase} ball ${c!.at}`
            }`,
          );
      }
    };
    look();
  });
}

/** The numbers since the last time, and from zero again. */
const read = (page: Page) =>
  page.evaluate(() => {
    const far = window.__far!;
    const slow = far.slow.sort((a, b) => b - a);
    const said = {
      fps: Math.round((1000 * far.frames) / far.time),
      'slowest 1% (ms)': Math.round(slow[Math.floor(slow.length / 100)] ?? 0),
      'longest picture (ms)': Math.round(slow[0] ?? 0),
      calls: far.calls,
      looked: far.looked,
      jumps: far.jumps,
      answers: far.answers,
    };
    Object.assign(far, {
      frames: 0,
      time: 0,
      slow: [],
      jumps: [],
      looked: 0,
      answers: {},
    });
    return said;
  });

async function both(browser: Browser, game: 'futsal' | 'cricket') {
  const friends = await openFriends(slowed(browser), 2, {
    games: [{ graphics: 'low' }, { graphics: 'low', roll: '23L-4321' }],
  });
  const [a, b] = friends.pages as [Page, Page];
  const errors: string[] = [];
  for (const page of [a, b]) {
    await prepare(page);
    page.on('pageerror', (e) => errors.push(e.message));
  }
  const offer =
    game === 'futsal'
      ? (['futsal', '5v5', 'two', 5] as const)
      : (['cricket', 'match', 'two', 4] as const);
  await a.evaluate(
    ([game, mode, sides, most]) =>
      window.__room!.store.getState().offerGame(game, mode, sides, most),
    offer,
  );
  await b.waitForFunction(() => window.__room!.store.getState().offer);
  await b.evaluate(() => window.__room!.store.getState().answer(true));
  await startTeams(a, 2);
  return { a, b, errors, close: friends.close };
}

test('futsal on a slow line', async ({ browser }) => {
  test.setTimeout(400_000);
  const { a, b, errors, close } = await both(browser, 'futsal');
  for (const page of [a, b])
    await page.waitForFunction(
      () => /play/.test(window.__far!.futsal()?.match.phase ?? ''),
      null,
      { timeout: 120_000 },
    );
  await a.waitForTimeout(1000);
  await read(a);
  await read(b);
  // The guest: a step, then a shot, five times.
  for (let i = 0; i < 5; i += 1) {
    await a.evaluate(() => {
      // The ball lies free beside the guest, on the match that counts.
      const g = window.__far!.futsal()!;
      const guest = g.men.find((m) => m !== g['you'] && g['crew'][m.n])!;
      g.match.phase = 'play';
      g.match.restart = undefined;
      g['owner'] = g['holder'] = g['taker'] = undefined;
      g['carried'] = g['homing'] = false;
      const { stage } = g;
      for (const m of g.men) if (m !== guest) m.cool = 2.5;
      g.drop(
        stage.a(guest.who.at.x, guest.who.at.z) + 0.5 * g['dir'](guest.team),
        stage.b(guest.who.at.x, guest.who.at.z),
      );
    });
    // Until it lies there for him, too, however slow this computer is.
    await b.waitForFunction(() => {
      const g = window.__far!.futsal()!;
      const { at } = g['you'].who;
      const { x, z } = g['shown'].position;
      return Math.hypot(x - at.x, z - at.z) < 1.5;
    });
    await b.waitForTimeout(300);
    const known = await b.evaluate(() => window.__far!.jumps.length);
    if (known)
      console.log(`shot ${i}: ${known} jumps until the ball lay there`);
    // The ball itself was put there: that is no jump of the game.
    await b.evaluate(
      () =>
        (window.__far!.jumps = window.__far!.jumps.filter(
          (j) => !j.startsWith('ball'),
        )),
    );
    await a.evaluate(
      () =>
        (window.__far!.jumps = window.__far!.jumps.filter(
          (j) => !j.startsWith('ball'),
        )),
    );
    await b.evaluate(
      () =>
        new Promise<void>((done) => {
          const far = window.__far!;
          const g = far.futsal()!;
          const { at } = g['you'].who;
          const key = (type: string, code: string) =>
            window.dispatchEvent(new KeyboardEvent(type, { code }));
          const [x, z] = [at.x, at.z];
          const t = performance.now();
          key('keydown', 'KeyA');
          const step = () => {
            const ms = performance.now() - t;
            if (Math.hypot(at.x - x, at.z - z) < 0.05 && ms < 1500)
              return void requestAnimationFrame(step);
            (far.answers.step ??= []).push(Math.round(ms));
            key('keydown', 'KeyK');
            setTimeout(() => {
              key('keyup', 'KeyK');
              const p = g['shown'].position;
              const up = performance.now();
              let [px, pz, pt] = [p.x, p.z, up];
              const flies = () => {
                const now = performance.now();
                const v =
                  Math.hypot(p.x - px, p.z - pz) /
                  Math.max(0.001, (now - pt) / 1000);
                [px, pz, pt] = [p.x, p.z, now];
                if (v < 9 && now - up < 2000)
                  return void requestAnimationFrame(flies);
                // Somebody may have taken the ball from him: that is no shot.
                const has = g['ownUntil'] > g['time'];
                (far.answers[has ? 'shot' : 'without the ball'] ??= []).push(
                  Math.round(now - up),
                );
                key('keyup', 'KeyA');
                done();
              };
              requestAnimationFrame(flies);
            }, 350);
          };
          requestAnimationFrame(step);
        }),
    );
    await b.waitForTimeout(2500);
  }
  await b.screenshot({ path: `${SHOTS}/far-futsal.png` });
  const [ours, his] = [await read(a), await read(b)];
  console.log('futsal, leader', JSON.stringify(ours, null, 1));
  console.log('futsal, guest', JSON.stringify(his, null, 1));
  const middle = (l: number[] = []) =>
    l.sort((x, y) => x - y)[Math.floor(l.length / 2)];
  expect(middle(his.answers.step)).toBeLessThan(150);
  // The leg swings first; nothing waits for the way there and back.
  expect(his.answers.shot?.length).toBeGreaterThan(2);
  expect(middle(his.answers.shot)).toBeLessThan(400);
  expect(Math.min(ours.looked, his.looked)).toBeGreaterThan(1000);
  expect([...ours.jumps, ...his.jumps]).toEqual([]);
  expect([...new Set(errors)]).toEqual([]);
  await close();
});

test('cricket on a slow line', async ({ browser }) => {
  test.setTimeout(500_000);
  const { a, b, errors, close } = await both(browser, 'cricket');
  for (const page of [a, b])
    await page.evaluate(() => {
      // Bowls, bats and runs like somebody who plays.
      const far = window.__far!;
      const canvas = document.querySelector('canvas')!;
      const mouse = (type: string) =>
        canvas.dispatchEvent(
          new MouseEvent(type, { button: 0, bubbles: true }),
        );
      const key = (type: string) =>
        window.dispatchEvent(new KeyboardEvent(type, { code: 'KeyW' }));
      let held = false,
        clicked = -1,
        ran = -1;
      const tick = () => {
        requestAnimationFrame(tick);
        const g = far.cricket();
        if (!g) return;
        const { phase, clock, at, play } = g;
        if (!g.batting) {
          if (phase === 'ready' && g['wait'] < 0 && !held) {
            held = true;
            mouse('mousedown');
          } else if (
            held &&
            phase !== 'ready' &&
            (phase !== 'runup' || clock > -0.02)
          ) {
            held = false;
            mouse('mouseup');
          }
          return;
        }
        if (!g['yours'] || phase !== 'play') return;
        const since = (name: string, seen: () => boolean) => {
          const t = performance.now();
          const wait = () => {
            const ms = performance.now() - t;
            if (!seen() && ms < 2000) return void requestAnimationFrame(wait);
            (far.answers[name] ??= []).push(Math.round(ms));
          };
          requestAnimationFrame(wait);
        };
        if (clicked !== at && clock > play.moment) {
          clicked = at;
          mouse('mousedown');
          mouse('mouseup');
          since('bat', () => play.stroke !== undefined);
        }
        if (ran !== at && play.phase === 'live' && play.spare() > 0.6) {
          ran = at;
          const [who] = g['bodies'].pair;
          const x = who!.at.x;
          key('keydown');
          key('keyup');
          since('run', () => Math.abs(who!.at.x - x) > 0.05);
        }
      };
      tick();
    });
  for (const page of [a, b])
    await page.waitForFunction(() => window.__far!.cricket(), null, {
      timeout: 120_000,
    });
  await read(a);
  await read(b);
  await a.waitForFunction(
    () => window.__far!.cricket()!.log.length >= 8,
    null,
    {
      timeout: 300_000,
    },
  );
  await b.screenshot({ path: `${SHOTS}/far-cricket.png` });
  const [ours, his] = [await read(a), await read(b)];
  console.log('cricket, leader', JSON.stringify(ours, null, 1));
  console.log('cricket, guest', JSON.stringify(his, null, 1));
  const [one, two] = await Promise.all(
    [a, b].map((p) => p.evaluate(() => window.__far!.cricket()!.log)),
  );
  const both_ = Math.min(one!.length, two!.length);
  expect(one!.slice(0, both_)).toBe(two!.slice(0, both_));
  for (const { answers } of [ours, his])
    for (const l of Object.values(answers))
      expect(l.sort((x, y) => x - y)[Math.floor(l.length / 2)]).toBeLessThan(
        250,
      );
  expect(Math.min(ours.looked, his.looked)).toBeGreaterThan(1000);
  expect([...ours.jumps, ...his.jumps]).toEqual([]);
  expect([...new Set(errors)]).toEqual([]);
  await close();
});
