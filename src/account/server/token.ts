// The word of Google that somebody has a university account (an ID token), and the
// roll number in its address. Checked here, never in the browser.

/** Google signs with one of these; it changes them now and then. */
export const GOOGLE_KEYS = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
/** The organisation behind the account: the university, or its Lahore campus. */
const HOMES = ['nu.edu.pk', 'lhr.nu.edu.pk'];
/** Clocks differ a little (s). */
const SLACK = 60;

type Key = JsonWebKey & { kid?: string };
export type Keys = () => Promise<Key[]>;

/** `l250000@lhr.nu.edu.pk` is 25L-0000. */
export function rollOf(address: string): string | undefined {
  const m = /^l(\d{2})(\d{4})@lhr\.nu\.edu\.pk$/i.exec(address.trim());
  return m ? `${m[1]}L-${m[2]}` : undefined;
}

const bytes = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) =>
    c.charCodeAt(0),
  );
const read = (part: string): Record<string, unknown> => {
  const data: unknown = JSON.parse(new TextDecoder().decode(bytes(part)));
  if (typeof data !== 'object' || data === null) throw new Error('no object');
  return data as Record<string, unknown>;
};

/** `foreign`: a real account, but not one of a student of this campus; `sub` is its number at Google. */
export type Checked =
  { roll: string } | { why: 'invalid' } | { why: 'foreign'; sub: string };

export async function check(
  token: string,
  nonce: string,
  client: string,
  keys: Keys,
  now: number,
): Promise<Checked> {
  try {
    const parts = token.split('.');
    const [head, body, sign] = parts;
    if (parts.length !== 3 || !head || !body || !sign)
      return { why: 'invalid' };
    const { alg, kid } = read(head);
    if (alg !== 'RS256') return { why: 'invalid' };
    const jwk = (await keys()).find((k) => k.kid === kid);
    if (!jwk) return { why: 'invalid' };
    const rsa = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
    const key = await crypto.subtle.importKey('jwk', jwk, rsa, false, [
      'verify',
    ]);
    const signed = new TextEncoder().encode(`${head}.${body}`);
    if (!(await crypto.subtle.verify(rsa, key, bytes(sign), signed)))
      return { why: 'invalid' };
    const c = read(body);
    const s = now / 1000;
    if (
      !ISSUERS.includes(c.iss as string) ||
      c.aud !== client ||
      !nonce ||
      typeof c.sub !== 'string' ||
      !c.sub ||
      c.nonce !== nonce ||
      typeof c.exp !== 'number' ||
      c.exp + SLACK < s
    )
      return { why: 'invalid' };
    const sure = c.email_verified === true || c.email_verified === 'true';
    const roll =
      sure && HOMES.includes(c.hd as string) && typeof c.email === 'string'
        ? rollOf(c.email)
        : undefined;
    return roll ? { roll } : { why: 'foreign', sub: c.sub };
  } catch {
    return { why: 'invalid' };
  }
}
