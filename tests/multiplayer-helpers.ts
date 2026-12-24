import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import type { GroupSize } from '../src/multiplayer/protocol';
import { startNewGame } from './helpers';
import type { NewGame } from './helpers';

/** Wrangler stands beside the repository (or where WRANGLER says); it needs no account to run here. */
const WRANGLER =
  process.env.WRANGLER ??
  '../tools/wrangler/node_modules/wrangler/bin/wrangler.js';
const PORT = 8787;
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
  const child = spawn(
    process.execPath,
    [
      WRANGLER,
      ...['dev', '--config', 'src/multiplayer/server/wrangler.jsonc'],
      ...['--port', String(PORT), '--local', '--show-interactive-dev-session'],
      'false',
      // Rooms of an earlier test never come back.
      ...['--persist-to', mkdtempSync(join(tmpdir(), 'rooms-'))],
    ],
    {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' },
    },
  );
  let log = '';
  child.stdout.on('data', (d: Buffer) => (log += d.toString()));
  child.stderr.on('data', (d: Buffer) => (log += d.toString()));
  const stop = async () => {
    // The server is a child of wrangler, so the whole family has to end.
    if (process.platform === 'win32')
      spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F']);
    else child.kill();
    await expect.poll(answers, { timeout: 15_000 }).toBe(false);
    // Its left-over code would disturb the lint.
    rmSync('src/multiplayer/server/.wrangler', {
      recursive: true,
      force: true,
      maxRetries: 5,
    });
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
    const context = await browser.newContext();
    contexts.push(context);
    const page = await context.newPage();
    await startNewGame(page, options.games?.[i]);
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
