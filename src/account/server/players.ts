import { check } from './token';
import type { Keys } from './token';
import type { Who } from '../../multiplayer/protocol';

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

/** Guest-48213: given by the game, never chosen. */
const newId = () =>
  `Guest-${10_000 + (crypto.getRandomValues(new Uint32Array(1))[0]! % 90_000)}`;
const isGuest = (roll: string) => roll.startsWith('Guest-');
/** A number may be taken already. */
const TRIES = 20;

/** The ID of this Google account; the same one every time. */
async function guestOf(
  db: Db,
  sub: string,
): Promise<{ id: string; banned_at: number | null } | null> {
  const who = await hash(`google:${sub}`);
  for (let i = 0; i < TRIES; i += 1) {
    const known = await db
      .prepare('SELECT id, banned_at FROM guests WHERE who = ?')
      .bind(who)
      .first<{ id: string; banned_at: number | null }>();
    if (known) return known;
    await db
      .prepare(
        'INSERT INTO guests (who, id) VALUES (?, ?) ON CONFLICT DO NOTHING',
      )
      .bind(who, newId())
      .run();
  }
  return null;
}
const isBanned = async (db: Db, id: string) =>
  (await db
    .prepare('SELECT id FROM guests WHERE id = ? AND banned_at IS NOT NULL')
    .bind(id)
    .first()) !== null;

const loginOf = async (db: Db, session: string, now: number) =>
  (
    await db
      .prepare('SELECT roll FROM logins WHERE hash = ? AND until > ?')
      .bind(await hash(session), now)
      .first<{ roll: string }>()
  )?.roll;

/** For the rooms, which never hear a roll number. */
export async function who(
  db: Db,
  session: string,
  now = Date.now(),
): Promise<Exclude<Who, undefined>> {
  const roll = await loginOf(db, session, now);
  if (!roll) return 'login';
  if (!isGuest(roll))
    return `student:${(await hash(`by:${roll}`)).slice(0, 16)}`;
  return (await isBanned(db, roll)) ? 'banned' : (roll as `Guest-${string}`);
}

/** So many different students, and the guest is banned (decided by the owner). */
export const REPORTS = 3;
/** A student who has met this guest in a room reports him. @returns whether he is banned now */
export async function report(
  db: Db,
  guest: string,
  by: string,
  now = Date.now(),
): Promise<boolean> {
  await db
    .prepare(
      'INSERT INTO reports (guest, by, at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
    )
    .bind(guest, by, now)
    .run();
  await db
    .prepare(
      'UPDATE guests SET banned_at = ? WHERE id = ? AND banned_at IS NULL AND (SELECT COUNT(*) FROM reports WHERE guest = ?) >= ?',
    )
    .bind(now, guest, guest, REPORTS)
    .run();
  return isBanned(db, guest);
}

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
    const { token, nonce, guest } = await bodyOf(request);
    if (typeof token !== 'string' || typeof nonce !== 'string')
      return no(400, 'invalid');
    const is = await check(token, nonce, client, keys, now);
    let roll: string;
    if ('roll' in is) roll = is.roll;
    // A guest has agreed to the rules first; the page says so.
    else if (is.why === 'foreign' && guest === true) {
      const known = await guestOf(db, is.sub);
      if (!known) return no(503, 'busy');
      if (known.banned_at !== null) return no(403, 'banned');
      roll = known.id;
    } else return no(403, is.why);
    const session = secret();
    await db
      .prepare(
        'INSERT INTO players (roll, rev, data, saved_at) VALUES (?, 0, NULL, ?) ON CONFLICT DO NOTHING',
      )
      .bind(roll, now)
      .run();
    await db
      .prepare('DELETE FROM logins WHERE roll = ? AND until < ?')
      .bind(roll, now)
      .run();
    await db
      .prepare('INSERT INTO logins (hash, roll, until) VALUES (?, ?, ?)')
      .bind(await hash(session), roll, now + STAYS)
      .run();
    const row = await rowOf(roll);
    return json({ session, ...told(roll, row!) });
  }

  const session = /^Bearer ([0-9a-f]{64})$/.exec(
    request.headers.get('Authorization') ?? '',
  )?.[1];
  const roll = session && (await loginOf(db, session, now));
  if (!session || !roll) return no(401, 'login');
  if (what !== 'POST /logout' && isGuest(roll) && (await isBanned(db, roll)))
    return no(403, 'banned');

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
      await db
        .prepare('DELETE FROM logins WHERE hash = ?')
        .bind(await hash(session))
        .run();
      return json({});
    case 'DELETE /account':
      await db.prepare('DELETE FROM logins WHERE roll = ?').bind(roll).run();
      await db.prepare('DELETE FROM players WHERE roll = ?').bind(roll).run();
      // Reports stay: nobody gets rid of them this way.
      await db
        .prepare(
          'DELETE FROM guests WHERE id = ? AND id NOT IN (SELECT guest FROM reports)',
        )
        .bind(roll)
        .run();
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
