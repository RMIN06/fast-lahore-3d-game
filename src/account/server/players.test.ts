import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, expect, test } from 'vitest';
import { answer } from './players';
import type { Db } from './players';
import { rollOf } from './token';

const CLIENT = 'game.apps.googleusercontent.com';
const NOW = Date.UTC(2026, 11, 31);
const rsa = {
  name: 'RSASSA-PKCS1-v1_5',
  hash: 'SHA-256',
  modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]),
};
const pair = await crypto.subtle.generateKey(rsa, true, ['sign', 'verify']);
const other = await crypto.subtle.generateKey(rsa, true, ['sign', 'verify']);
const jwk = {
  ...(await crypto.subtle.exportKey('jwk', pair.publicKey)),
  kid: 'k1',
};
const b64 = (data: string | Uint8Array) =>
  Buffer.from(data).toString('base64url');
async function token(claims: object = {}, key = pair.privateKey) {
  const words = `${b64(JSON.stringify({ alg: 'RS256', kid: 'k1' }))}.${b64(
    JSON.stringify({
      iss: 'https://accounts.google.com',
      aud: CLIENT,
      nonce: 'n1',
      exp: NOW / 1000 + 3600,
      hd: 'lhr.nu.edu.pk',
      email: 'l000000@lhr.nu.edu.pk',
      email_verified: true,
      ...claims,
    }),
  )}`;
  const sign = await crypto.subtle.sign(rsa, key, Buffer.from(words));
  return `${words}.${b64(new Uint8Array(sign))}`;
}

/** The same SQL as Cloudflare D1. */
let db: Db;
beforeEach(() => {
  const lite = new DatabaseSync(':memory:');
  lite.exec(readFileSync('src/account/server/schema.sql', 'utf8'));
  const statement = (
    sql: string,
    values: (string | number | null)[] = [],
  ): ReturnType<Db['prepare']> => ({
    bind: (...v) => statement(sql, v),
    first: <T>() =>
      Promise.resolve((lite.prepare(sql).get(...values) as T) ?? null),
    run: () => Promise.resolve(lite.prepare(sql).run(...values)),
  });
  db = { prepare: (sql) => statement(sql) };
});
async function ask(
  what: string,
  body?: unknown,
  session?: string,
  now = NOW,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const [method, path] = what.split(' ');
  const reply = await answer(
    new Request(`https://players${path}`, {
      method: method!,
      ...(body !== undefined && { body: JSON.stringify(body) }),
      ...(session && { headers: { Authorization: `Bearer ${session}` } }),
    }),
    db,
    CLIENT,
    () => Promise.resolve([jwk]),
    now,
  );
  return {
    status: reply.status,
    body: (await reply.json()) as Record<string, unknown>,
  };
}
const login = async (claims?: object) =>
  ask('POST /login', { token: await token(claims), nonce: 'n1' });
const SOME = { save: { a: 1 }, keep: { progress: { points: 5 } } };

test('the roll number is in the address of a student of this campus only', () => {
  expect(rollOf('l000000@lhr.nu.edu.pk')).toBe('00L-0000');
  expect(rollOf('L001234@LHR.nu.edu.pk')).toBe('00L-1234');
  for (const no of [
    'some.teacher@lhr.nu.edu.pk',
    'l000000@isb.nu.edu.pk',
    'l000000@lhr.nu.edu.pk.example.com',
    'xl000000@lhr.nu.edu.pk',
    'l00000@lhr.nu.edu.pk',
  ])
    expect(rollOf(no)).toBeUndefined();
});

test('progress saved on one computer is there on the next', async () => {
  const one = (await login()).body;
  expect(one).toMatchObject({ roll: '00L-0000', rev: 0, data: null });
  const put = await ask(
    'PUT /progress',
    { base: 0, data: SOME },
    one.session as string,
  );
  expect(put).toEqual({ status: 200, body: { rev: 1 } });
  expect((await login()).body).toMatchObject({ rev: 1, data: SOME });
});

test('an older computer does not write over newer progress', async () => {
  const one = (await login()).body.session as string;
  const two = (await login()).body.session as string;
  await ask('PUT /progress', { base: 0, data: SOME }, one);
  const late = { base: 0, data: { save: null, keep: {} } };
  expect((await ask('PUT /progress', late, two)).status).toBe(409);
  expect((await ask('GET /progress', undefined, two)).body.data).toEqual(SOME);
});

test('nobody gets in with a wrong, old, foreign or forged word of Google', async () => {
  const no = async (claims: object) => (await login(claims)).body.why;
  expect(await no({ aud: 'another' })).toBe('invalid');
  expect(await no({ iss: 'https://example.com' })).toBe('invalid');
  expect(await no({ exp: NOW / 1000 - 3600 })).toBe('invalid');
  expect(await no({ nonce: 'n2' })).toBe('invalid');
  expect(await no({ hd: undefined })).toBe('foreign');
  expect(await no({ hd: 'example.com' })).toBe('foreign');
  expect(await no({ email_verified: false })).toBe('foreign');
  expect(await no({ email: 'some.teacher@lhr.nu.edu.pk' })).toBe('foreign');
  const forged = await token({}, other.privateKey);
  expect(
    (await ask('POST /login', { token: forged, nonce: 'n1' })).body.why,
  ).toBe('invalid');
  expect((await ask('POST /login', { token: 'a.b.c', nonce: '' })).status).toBe(
    403,
  );
});

test('a login ends: by itself, by logging out, and with the account', async () => {
  const one = (await login()).body.session as string;
  const two = (await login()).body.session as string;
  const see = async (s: string | undefined, now?: number) =>
    (await ask('GET /progress', undefined, s, now)).status;
  expect(await see(one)).toBe(200);
  expect(await see(undefined)).toBe(401);
  expect(await see('0'.repeat(64))).toBe(401);
  expect(await see(one, NOW + 31 * 86_400_000)).toBe(401);
  await ask('POST /logout', undefined, one);
  expect([await see(one), await see(two)]).toEqual([401, 200]);
  await ask('PUT /progress', { base: 0, data: SOME }, two);
  await ask('DELETE /account', undefined, two);
  expect(await see(two)).toBe(401);
  expect((await login()).body).toMatchObject({ rev: 0, data: null });
});

test('only progress of the game is taken, and nothing of prayer', async () => {
  const s = (await login()).body.session as string;
  const put = async (data: unknown) =>
    (await ask('PUT /progress', { base: 0, data }, s)).status;
  expect(await put({ save: null, keep: { faith: {} } })).toBe(400);
  expect(await put({ save: null, keep: {}, email: 'x' })).toBe(400);
  expect(await put('text')).toBe(400);
  expect(await put({ save: null, keep: { big: 'x'.repeat(300_000) } })).toBe(
    400,
  );
});
