import { check } from './token';
import type { Keys } from './token';

// Accounts of players: a roll number, and the progress of the game under it
// (docs/ACCOUNTS.md). No e-mail address, no picture, nothing about prayer.

/** What is used of Cloudflare D1. */
export interface Db {
  prepare: (sql: string) => Statement;
}
interface Statement {
  bind: (...values: (string | number | null)[]) => Statement;
  first: <T>() => Promise<T | null>;
  run: () => Promise<unknown>;
}

/** Larger progress than this nobody has (bytes). */
export const MOST = 300_000;
const DAY = 86_400_000;
/** So long a browser stays logged in (ms). */
const STAYS = 30 * DAY;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
const no = (status: number, why: string) => json({ why }, status);

const hash = async (text: string) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)),
    ),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('');
const secret = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');

interface Row {
  rev: number;
  data: string | null;
}
const told = (roll: string, row: Row) => ({
  roll,
  rev: row.rev,
  data: row.data === null ? null : (JSON.parse(row.data) as unknown),
});

async function bodyOf(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > MOST) return {};
  try {
    const data: unknown = JSON.parse(text);
    return typeof data === 'object' && data !== null
      ? (data as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** The save, and one record for each thing the game keeps; never of prayer or Quran. */
function sound(data: unknown): boolean {
  if (typeof data !== 'object' || data === null) return false;
  const { save, keep, ...rest } = data as Record<string, unknown>;
  return (
    !Object.keys(rest).length &&
    typeof save === 'object' &&
    typeof keep === 'object' &&
    keep !== null &&
    Object.keys(keep).every((k) => /^[a-z0-9-]{1,60}$/.test(k) && k !== 'faith')
  );
}

export async function answer(
  request: Request,
  db: Db,
  client: string,
  keys: Keys,
  now = Date.now(),
): Promise<Response> {
  const what = `${request.method} ${new URL(request.url).pathname}`;
  if (what === 'POST /login') {
    const { token, nonce } = await bodyOf(request);
    if (typeof token !== 'string' || typeof nonce !== 'string')
      return no(400, 'invalid');
    const who = await check(token, nonce, client, keys, now);
    if ('why' in who) return no(403, who.why);
    const session = secret();
    await db
      .prepare(
        'INSERT INTO players (roll, rev, data, saved_at) VALUES (?, 0, NULL, ?) ON CONFLICT DO NOTHING',
      )
      .bind(who.roll, now)
      .run();
    await db
      .prepare('DELETE FROM logins WHERE roll = ? AND until < ?')
      .bind(who.roll, now)
      .run();
    await db
      .prepare('INSERT INTO logins (hash, roll, until) VALUES (?, ?, ?)')
      .bind(await hash(session), who.roll, now + STAYS)
      .run();
    const row = await rowOf(who.roll);
    return json({ session, ...told(who.roll, row!) });
  }

  const session = /^Bearer ([0-9a-f]{64})$/.exec(
    request.headers.get('Authorization') ?? '',
  )?.[1];
  const known = session && (await hash(session));
  const login = known
    ? await db
        .prepare('SELECT roll FROM logins WHERE hash = ? AND until > ?')
        .bind(known, now)
        .first<{ roll: string }>()
    : null;
  if (!known || !login) return no(401, 'login');
  const { roll } = login;

  switch (what) {
    case 'GET /progress': {
      const row = await rowOf(roll);
      return row ? json(told(roll, row)) : no(401, 'login');
    }
    case 'PUT /progress': {
      const { base, data } = await bodyOf(request);
      if (!Number.isInteger(base) || !sound(data)) return no(400, 'invalid');
      const row = await db
        .prepare(
          'UPDATE players SET data = ?, rev = rev + 1, saved_at = ? WHERE roll = ? AND rev = ? RETURNING rev',
        )
        .bind(JSON.stringify(data), now, roll, base as number)
        .first<{ rev: number }>();
      // Saved on another computer since this one looked.
      return row ? json({ rev: row.rev }) : no(409, 'newer');
    }
    case 'POST /logout':
      await db.prepare('DELETE FROM logins WHERE hash = ?').bind(known).run();
      return json({});
    case 'DELETE /account':
      await db.prepare('DELETE FROM logins WHERE roll = ?').bind(roll).run();
      await db.prepare('DELETE FROM players WHERE roll = ?').bind(roll).run();
      return json({});
    default:
      return no(404, 'nothing here');
  }

  function rowOf(id: string) {
    return db
      .prepare('SELECT rev, data FROM players WHERE roll = ?')
      .bind(id)
      .first<Row>();
  }
}
