import { WorkerEntrypoint } from 'cloudflare:workers';
import { answer, report, who } from './players';
import type { Db } from './players';
import { GOOGLE_KEYS } from './token';

// The thin layer between Cloudflare and the accounts (players.ts). A program of its
// own (wrangler.jsonc) beside the rooms.

interface Env {
  DB: Db;
  /** Addresses of the game, with commas between them. */
  ALLOWED_ORIGINS: string;
  /** Client ID of the game at Google; it is no secret. */
  GOOGLE_CLIENT_ID: string;
  /** Only on a computer of a developer, for tests. */
  TEST_KEYS?: string;
}

const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const HOUR = 3_600_000;
let kept: { at: number; keys: JsonWebKey[] } | undefined;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/') return new Response('Players of the campus game');
    const local = LOCAL.test(url.origin);
    const origin = request.headers.get('Origin') ?? '';
    if (
      local
        ? !LOCAL.test(origin)
        : !env.ALLOWED_ORIGINS.split(',').includes(origin)
    )
      return new Response('Not allowed', { status: 403 });
    const reply =
      request.method === 'OPTIONS'
        ? new Response(null, {
            status: 204,
            headers: {
              'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE',
              'Access-Control-Allow-Headers': 'Authorization, Content-Type',
              'Access-Control-Max-Age': '7200',
            },
          })
        : await answer(request, env.DB, env.GOOGLE_CLIENT_ID, () =>
            keysFrom((local && env.TEST_KEYS) || GOOGLE_KEYS),
          ).catch(() => new Response('{"why":"busy"}', { status: 503 }));
    reply.headers.set('Access-Control-Allow-Origin', origin);
    reply.headers.set('Vary', 'Origin');
    return reply;
  },
};

/** Only for the rooms (binding PLAYERS there); it cannot be reached from the internet. */
export class Rooms extends WorkerEntrypoint<Env> {
  who(session: string) {
    return who(this.env.DB, session);
  }
  report(guest: string, by: string) {
    return report(this.env.DB, guest, by);
  }
}

async function keysFrom(url: string): Promise<JsonWebKey[]> {
  if (kept && Date.now() - kept.at < HOUR) return kept.keys;
  const { keys } = (await (await fetch(url)).json()) as { keys: JsonWebKey[] };
  kept = { at: Date.now(), keys };
  return keys;
}
