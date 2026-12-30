import { spawn, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import type { GroupSize } from '../src/multiplayer/protocol';
import { startNewGame, waitForGame } from './helpers';
import type { NewGame } from './helpers';

/** Wrangler stands beside the repository (or where WRANGLER says); it needs no account to run here. */
const WRANGLER =
  process.env.WRANGLER ??
  '../tools/wrangler/node_modules/wrangler/bin/wrangler.js';
/** Without wrangler the plain server runs: the same rooms, but it takes every page. */
export const CLOUDFLARE = existsSync(WRANGLER);
const SERVER = 'src/multiplayer/server';
/** ROOMS_PORT: two folders test at the same time (the game then needs VITE_ROOMS_URL, too). */
const PORT = Number(process.env.ROOMS_PORT ?? 8787);
export const ROOMS = `ws://127.0.0.1:${PORT}`;

const answers = () =>
  fetch(`http://127.0.0.1:${PORT}/`).then(
    () => true,
    () => false,
  );

/** Starts the real room server on this computer and gives back how to stop it. */
export async function startRooms(): Promise<() => Promise<void>> {
  if (await answers())
    throw new Error(`Port ${PORT} is taken: stop the other room server first.`);
  // Wrangler puts built code and the rooms beside its settings. Settings in a
  // folder of their own keep that out of src, and old rooms never come back.
  const folder = mkdtempSync(join(tmpdir(), 'rooms-'));
  const config = join(folder, 'wrangler.jsonc');
  writeFileSync(
    config,
    readFileSync(`${SERVER}/wrangler.jsonc`, 'utf8').replace(
      '"worker.ts"',
      JSON.stringify(resolve(SERVER, 'worker.ts')),
    ),
  );
  const child = spawn(
    process.execPath,
    existsSync(WRANGLER)
      ? [
          WRANGLER,
          ...['dev', '--config', config],
          ...['--port', String(PORT), '--local'],
          ...['--show-interactive-dev-session', 'false'],
        ]
      : // The same rules without the layer of Cloudflare.
        ['--import', 'tsx', 'scripts/rooms-local.ts', String(PORT)],
    {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' },
    },
  );
  let log = '';
  child.stdout.on('data', (d: Buffer) => (log += d.toString()));
  child.stderr.on('data', (d: Buffer) => (log += d.toString()));
  // The server is a child of wrangler, so the whole family has to end.
  const kill = (pid = child.pid) => {
    if (process.platform === 'win32')
      spawnSync('taskkill', ['/PID', String(pid), '/T', '/F']);
    else process.kill(pid!);
  };
  const atExit = () => kill();
  // Also when the test process ends without coming to its last step.
  process.once('exit', atExit);
  let stopped = false;
  const stop = async () => {
    // A test that ends the server itself stops it once more at its end.
    if (stopped) return;
    stopped = true;
    process.off('exit', atExit);
    kill();
    // A server that lost its parent; the port was free before, so it is ours.
    if (process.platform === 'win32' && (await answers())) {
      const list = spawnSync('netstat', ['-ano', '-p', 'TCP']).stdout;
      const owner = new RegExp(`:${PORT}\\s.*LISTENING\\s+(\\d+)`);
      const pid = owner.exec(list.toString())?.[1];
      if (pid) kill(Number(pid));
    }
    await expect.poll(answers, { timeout: 15_000 }).toBe(false);
    try {
      rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
    } catch {
      // Windows still holds it for a moment; it is only a temporary folder.
    }
  };
  for (let i = 0; i < 120; i += 1) {
    if (await answers()) return stop;
    if (child.exitCode !== null) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  if (child.exitCode === null) await stop();
  throw new Error(`The room server did not start:\n${log}`);
}

export interface Friends {
  pages: Page[];
  /** Player ids, in the order of the pages. */
  ids: string[];
  code: string;
  close: () => Promise<void>;
}

/** `n` players in the game and in one room; the first one leads. */
export async function openFriends(
  browser: Browser,
  n: number,
  options: { size?: GroupSize; games?: NewGame[] } = {},
): Promise<Friends> {
  const contexts: BrowserContext[] = [];
  const pages: Page[] = [];
  const ids: string[] = [];
  let code = '';
  for (let i = 0; i < n; i += 1) {
    // Small, because some games run at the same time on one graphics chip.
    const context = await browser.newContext({
      viewport: { width: 960, height: 540 },
    });
    contexts.push(context);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 300));
    });
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('crash', () => errors.push('the page crashed'));
    await startNewGame(page, options.games?.[i])
      // A busy computer needs more than a minute for the campus.
      .catch(() => waitForGame(page))
      .catch((e: unknown) => {
        throw new Error(
          `Friend ${i + 1} did not get into the game. Errors of the page:\n${errors.slice(0, 10).join('\n')}`,
          { cause: e },
        );
      });
    await enterRoom(page, `Friend ${i + 1}`, code || (options.size ?? 5));
    const room = await page.evaluate(() => {
      const { code, you } = window.__room!.store.getState();
      return { code: code!, you: you! };
    });
    code = room.code;
    ids.push(room.you);
    pages.push(page);
  }
  // A page that draws its first pictures may take seconds for one answer.
  for (const page of pages)
    await expect
      .poll(
        () => page.evaluate(() => window.__room!.store.getState().peers.length),
        { timeout: 30_000 },
      )
      .toBe(n - 1);
  return {
    pages,
    ids,
    code,
    close: async () => {
      for (const context of contexts) await context.close();
    },
  };
}

/** Makes a room (a size) or joins one (a code), and waits until it is open. */
export async function enterRoom(
  page: Page,
  name: string,
  room: GroupSize | string,
) {
  await page.evaluate(
    async ([who, where]) => {
      // The same address as in the game, so it is the same store.
      const address = '/src/multiplayer/store.ts';
      await import(/* @vite-ignore */ address);
      const { create, join } = window.__room!.store.getState();
      if (typeof where === 'string') join(where, who);
      else create(where, who);
    },
    [name, room] as const,
  );
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const { status, problem } = window.__room!.store.getState();
          return problem ?? status;
        }),
      { timeout: 30_000 },
    )
    .toBe('in');
}

/** Two teams: the leader starts when `n` have said yes. */
export async function startTeams(leader: Page, n: number) {
  await leader.waitForFunction(
    (n) => (window.__room!.store.getState().offer?.joined.length ?? 0) >= n,
    n,
  );
  await leader.evaluate(() => window.__room!.store.getState().begin());
}
