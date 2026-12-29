import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  canSay,
  MOST_BALLS,
  MOST_RUNS,
  needText,
} from '../src/minigames/cricket/commentary-need';
import { startNewGame } from './helpers';

// The cricket match in the real game: questions, bowling with the bar, batting
// with aim and calls, and nothing left on the page afterwards.

const SHOTS = Boolean(process.env.SHOTS);
test.use({
  viewport: SHOTS ? { width: 1920, height: 1080 } : { width: 800, height: 450 },
});

const text = async (page: Page, id: string) =>
  (
    (await page
      .getByTestId(id)
      .textContent({ timeout: 1500 })
      .catch(() => '')) ?? ''
  ).trim();

async function begin(page: Page, mode: string) {
  await page.routeWebSocket(/.*/, () => {});
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startNewGame(page, SHOTS ? { graphics: 'medium' } : {});
  await page.getByRole('checkbox', { name: 'Labels' }).uncheck();
  await page.getByLabel('Task target').fill('area:cricket-ground');
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await page.waitForTimeout(1500);
  const before = await numbers(page);
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await phone.getByTestId(`play-cricket-${mode}`).click();
  await expect(page.getByTestId('mg-id')).toHaveText(`cricket:${mode}`);
  if (SHOTS)
    await page.addStyleTag({
      content: '.dev-overlay { pointer-events: none; opacity: 0; }',
    });
  return { errors, before };
}
/** Answers one question of the menu in the middle; the mouse is free for it. */
async function answer(page: Page, question: string | RegExp, option: number) {
  await expect(page.getByTestId('mg-question')).toContainText(question);
  expect(await page.evaluate(() => document.pointerLockElement)).toBeNull();
  await page.getByTestId(`mg-option-${option}`).click();
}
/** Everything on one screen; then the teams walk in. */
async function settings(page: Page) {
  await expect(page.getByTestId('cricket-setup')).toBeVisible();
  expect(await page.evaluate(() => document.pointerLockElement)).toBeNull();
  await page.getByTestId('set-level-0').click();
  await page.getByTestId('set-overs-0').click();
  await page.getByTestId('set-goal-3').click();
  await expect(page.getByTestId('set-goal-3')).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.getByTestId('set-go').click();
  await expect(page.getByTestId('cricket-big-word')).toContainText('24 runs');
  // A click goes on to the first ball.
  await page.waitForTimeout(600);
  await page.mouse.click(400, 300);
}
/** The numbers of the panel in development. */
const numbers = async (page: Page) =>
  `${await text(page, 'fps')} fps, ${await text(page, 'draw-calls')} calls, ${await text(page, 'triangles')} triangles`;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `reference/out/game-${name}.png` });
};

/**
 * One ball as a person bowls it: hold, watch the needle, let go in the green.
 * The page lets go itself, because a command from outside comes too late.
 * Returns how long the button was held, where the needle stopped and the
 * longest picture meanwhile (s).
 */
async function bowl(page: Page, n: number) {
  await page.keyboard.press(`Digit${1 + (n % 8)}`);
  // For another kind of ball the keeper walks up or back, and the bowler
  // waits for him: only then does a held button mean the run-up.
  await page.waitForTimeout(250);
  await expect(page.getByTestId('cricket-word')).toHaveText(/^Set the mark/, {
    timeout: 12_000,
  });
  return page.evaluate(
    () =>
      new Promise<{
        held: number;
        slip: number;
        said: string;
        longest: number;
      }>((resolve) => {
        const canvas = document.querySelector('canvas')!;
        const send = (type: string) => {
          const e = new MouseEvent(type, { button: 0, bubbles: true });
          canvas.dispatchEvent(e);
          return e.timeStamp;
        };
        const at = () => {
          const needle = document.querySelector<HTMLElement>('.is-needle')!;
          return (parseFloat(needle.style.left) / 100) * 1.2 - 0.9;
        };
        const from = send('mousedown');
        let longest = 0;
        let last = performance.now();
        const watch = () => {
          const now = performance.now();
          longest = Math.max(longest, (now - last) / 1000);
          last = now;
          if (performance.now() - from < 1000 || at() < -0.012)
            return requestAnimationFrame(watch);
          const held = (send('mouseup') - from) / 1000;
          const said = () =>
            document.querySelector('[data-testid="cricket-word"]')!
              .textContent ?? '';
          setTimeout(
            () => resolve({ held, slip: at(), said: said(), longest }),
            150,
          );
        };
        requestAnimationFrame(watch);
      }),
  );
}

test('bowling: two overs with the bar, to the end', async ({ page }) => {
  test.setTimeout(420_000);
  const { errors, before } = await begin(page, 'bowling');
  await settings(page);
  const word = page.getByTestId('cricket-word');
  await expect(page.getByTestId('cricket-title')).toContainText('target 24');
  await expect(page.getByTestId('cricket-balls')).toContainText(
    /Leg spin.*Yorker.*Bouncer.*Slower ball.*Googly/,
  );
  const words = new Set<string>();
  let n = 0;
  let exact = 0;
  let during = '';
  let releases = '';
  const stop = Date.now() + 300_000;
  while (Date.now() < stop && !(await page.getByTestId('mg-result').count())) {
    const now = await word.textContent({ timeout: 800 }).catch(() => '');
    if (now?.startsWith('Set the mark')) {
      await shot(page, `bowl-${n}-a`);
      const { held, slip, said, longest } = await bowl(page, n);
      // The needle shows the real time the button was held. (Only a
      // picture of more than 0.25 s makes the game slower than the clock:
      // MiniGameHost.)
      releases += `${slip.toFixed(3)} (picture ${longest.toFixed(3)}); `;
      if (longest < 0.2) {
        expect(Math.abs(held - 1.9 - slip)).toBeLessThan(0.02);
        exact += 1;
      }
      expect(said).toMatch(/Perfect|Good ball|Too early|Too late/);
      words.add(said);
      if (n < 4) await page.waitForTimeout(500);
      if (n < 4) await shot(page, `bowl-${n}-b`);
      if (n > 1 && n < 9) during += `${await numbers(page)}; `;
      n += 1;
    } else if (/Replay/.test(await text(page, 'cricket-big-word')))
      await page.mouse.click(400, 260);
    await page.waitForTimeout(60);
  }
  test.info().annotations.push({
    type: 'played',
    description: `${n} balls: ${[...words].join(' | ')}\nbefore ${before}\nwhile playing ${during}\nreleases ${releases}`,
  });
  console.info(test.info().annotations.at(-1)!.description);
  expect(exact).toBeGreaterThan(0);
  expect([...words].join()).toMatch(/Perfect|Good ball/);
  await expect(page.getByTestId('mg-last')).toHaveText('cricket:finished');
  await expect(page.getByTestId('mg-result')).toContainText(/win|tie/);
  await expect(page.getByTestId('cricket-screen')).toHaveCount(0);
  await expect(page.getByTestId('mg-leaks')).toHaveText(
    'bodies 0 colliders 0 objects 0',
  );
  expect(errors).toEqual([]);
});

test('a match starts with questions; batting has aim, plan and calls', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { errors } = await begin(page, 'match');
  // With the keys: one row down, one to the right and back, begin.
  await expect(page.getByTestId('cricket-setup')).toBeVisible();
  await page.getByTestId('set-level-0').click();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('set-overs-1')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await shot(page, 'setup');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('cricket-big-word')).toContainText('2 overs');
  await expect(page.getByTestId('mg-question')).toContainText('Heads or', {
    timeout: 20_000,
  });
  await answer(page, 'Heads or tails', 1);
  await answer(page, /won the toss/, 1);
  await expect(page.getByTestId('cricket-title')).toContainText('of 2');
  await expect(page.getByTestId('cricket-plan')).toBeVisible();
  await shot(page, 'match-first');
  // Esc waits; go on, then leave.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('mg-question')).toBeVisible();
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(page.getByTestId('mg-question')).toHaveCount(0);
  await expect(page.getByTestId('cricket-title')).toContainText('of 2');
  await page.waitForTimeout(1500);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Leave match' }).click();
  await expect(page.getByTestId('mg-last')).toHaveText('cricket:exited');
  await expect(page.getByTestId('cricket-screen')).toHaveCount(0);

  // Batting: turn the arrow to the green side, click in the green of the bar.
  await page
    .getByTestId('mg-result')
    .getByRole('button', { name: 'Close' })
    .click();
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await phone.getByTestId('play-cricket-batting').click();
  await settings(page);
  await expect(page.getByTestId('cricket-title')).toContainText('You bat');
  const { met, called, runs } = await page.evaluate(
    () =>
      new Promise<{ met: string; called: string; runs: string }>((resolve) => {
        const canvas = document.querySelector('canvas')!;
        const say = (id: string) =>
          document.querySelector(`[data-testid="cricket-${id}"]`)
            ?.textContent ?? '';
        const mouse = (type: string) =>
          canvas.dispatchEvent(
            new MouseEvent(type, { button: 0, bubbles: true }),
          );
        const key = (type: string, code: string) =>
          window.dispatchEvent(new KeyboardEvent(type, { code }));
        const from = performance.now();
        let met = '',
          called = '',
          runs = '',
          turning = '',
          last = 0;
        const watch = () => {
          const screen = document.querySelector<HTMLElement>('.cricket-screen');
          const now = performance.now();
          if (!screen || now - from > 90_000 || (met && called && runs))
            return resolve({ met, called, runs });
          const { due, way, fit } = screen.dataset;
          // The first ball the right way, the next ones just straight.
          const turn =
            !due || fit === 'right' || runs
              ? ''
              : way === 'off'
                ? 'KeyD'
                : 'KeyA';
          if (turn !== turning) {
            if (turning) key('keyup', turning);
            if (turn) key('keydown', turn);
            turning = turn;
          }
          if (due && Number(due) < 0.012) {
            mouse('mousedown');
            mouse('mouseup');
          }
          if (/FOUR|SIX/.test(say('big-word'))) runs = say('big-word');
          if (/Perfect|A little/.test(say('word'))) met = say('word');
          const call = say('call');
          if (call) called = call;
          if (/YES/.test(call) && now - last > 400) {
            last = now;
            key('keydown', 'KeyW');
            key('keyup', 'KeyW');
          }
          requestAnimationFrame(watch);
        };
        requestAnimationFrame(watch);
      }),
  );
  await shot(page, 'bat-call');
  console.info(`met: ${met}; partner: ${called}; ${runs}`);
  expect(met).toMatch(/Perfect|A little/);
  expect(called).not.toBe('');
  expect(runs).toMatch(/FOUR|SIX/);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Leave match' }).click();
  await expect(page.getByTestId('mg-leaks')).toHaveText(
    'bodies 0 colliders 0 objects 0',
  );
  expect(errors).toEqual([]);
});

/** A recorded line that the page really started. */
interface Heard {
  /** Mark of its bytes, see `mark`. */
  mark: string;
  /** Seconds of sound in it. */
  seconds: number;
  /** What stood on the strip meanwhile. */
  caption: string;
}
type Listening = Window & { heard: Heard[] };

/** Bytes to a short name (FNV-1a); the page counts the same way. */
const mark = (bytes: Uint8Array) => {
  let h = 2166136261;
  for (const b of bytes) h = Math.imul(h ^ b, 16777619);
  return `${bytes.length}:${h >>> 0}`;
};

/** Notes every Ogg line that is unpacked and then started, as the browser gets it. */
const listen = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as Listening;
    w.heard = [];
    const marks = new WeakMap<AudioBuffer, string>();
    const context = BaseAudioContext.prototype;
    const unpack = context.decodeAudioData;
    context.decodeAudioData = async function (data: ArrayBuffer) {
      const bytes = new Uint8Array(data.slice(0));
      const buffer = await unpack.call(this, data);
      if (String.fromCharCode(...bytes.subarray(0, 4)) === 'OggS') {
        let h = 2166136261;
        for (const b of bytes) h = Math.imul(h ^ b, 16777619);
        marks.set(buffer, `${bytes.length}:${h >>> 0}`);
      }
      return buffer;
    };
    const source = AudioBufferSourceNode.prototype;
    const start = source.start;
    source.start = function (...at: [number?, number?, number?]) {
      start.apply(this, at);
      const mark = this.buffer && marks.get(this.buffer);
      if (!mark) return;
      const seconds = this.buffer!.duration;
      setTimeout(() => {
        const caption =
          document.querySelector('[data-testid="cricket-talk-text"]')
            ?.textContent ?? '';
        w.heard.push({ mark, seconds, caption });
      }, 150);
    };
  });

/** The recordings of one voice: the line of each by its mark, with its words. */
function recordings(style: string, tongue: 'en' | 'ur') {
  const sheet = JSON.parse(
    readFileSync('src/world/commentary-sheet.json', 'utf8'),
  ) as Record<
    string,
    { file: string; cues: Record<string, [number, number, number]> }
  >;
  const words = JSON.parse(
    readFileSync('src/minigames/cricket/commentary-words.json', 'utf8'),
  ) as Record<string, Record<string, string[]>>;
  const text = new Map<string, string>();
  for (const [slot, lines] of Object.entries(words[tongue]!))
    lines.forEach((t, i) => text.set(`${slot}-${i}`, t));
  for (let b = 1; b <= MOST_BALLS; b += 1)
    for (let r = 1; r <= MOST_RUNS; r += 1)
      if (canSay(r, b)) text.set(`need-${r}-${b}`, needText[tongue](r, b));
  const own = sheet[`cricket-${style}-${tongue}`];
  expect(own, `cricket ${style} ${tongue} is recorded`).toBeDefined();
  // Every line of the game has its recording, and no recording is left over.
  expect(Object.keys(own!.cues).sort()).toEqual([...text.keys()].sort());
  const file = readFileSync(`public/${own!.file}`);
  return new Map(
    Object.entries(own!.cues).map(([id, [from, bytes, seconds]]) => [
      mark(file.subarray(from, from + bytes)),
      { id, seconds, text: text.get(id)! },
    ]),
  );
}

for (const [option, tongue, language] of [
  [1, 'en', 'English'],
  [2, 'ur', 'Urdu'],
] as const)
  test(`the Standard voice speaks ${language}: its file, its lines, the same words on the strip`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const lines = recordings('standard', tongue);
    const files: string[] = [];
    page.on('response', (r) => {
      const name = /commentary-[\w-]+\.bin/.exec(r.url())?.[0];
      if (name) files.push(`${name} ${r.status()}`);
    });
    await listen(page);
    const { errors } = await begin(page, 'batting');
    const style = page.getByRole('radio', { name: 'Standard', exact: true });
    await style.click();
    await expect(style).toHaveAttribute('aria-checked', 'true');
    const voice = page.getByTestId(`set-voice-${option}`);
    await expect(voice).toHaveText(language);
    await voice.click();
    await expect(voice).toHaveAttribute('aria-checked', 'true');
    await expect
      .poll(() => files, { timeout: 30_000 })
      .toContain(`commentary-cricket-standard-${tongue}.bin 200`);
    await settings(page);

    const heard = () =>
      page.evaluate(() => (window as unknown as Listening).heard);
    // The player only stands there: greeting, run-up, a miss or a wicket.
    await expect
      .poll(async () => new Set((await heard()).map((h) => h.mark)).size, {
        timeout: 120_000,
      })
      .toBeGreaterThanOrEqual(6);
    const all = await heard();
    console.info(
      all.map((h) => lines.get(h.mark)?.id ?? `? ${h.caption}`).join(', '),
    );
    for (const h of all) {
      const line = lines.get(h.mark);
      expect(line, `"${h.caption}" comes from this file`).toBeDefined();
      expect(h.caption).toBe(line!.text);
      expect(Math.abs(h.seconds - line!.seconds)).toBeLessThan(0.1);
    }

    await page.keyboard.press('Escape');
    await expect(
      page.getByRole('button', { name: 'Voices: Standard' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Leave match' }).click();
    await expect(page.getByTestId('mg-leaks')).toHaveText(
      'bodies 0 colliders 0 objects 0',
    );
    expect(errors).toEqual([]);
  });
