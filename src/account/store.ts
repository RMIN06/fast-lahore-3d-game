import { z } from 'zod';
import { create } from 'zustand';
import { useAppStore } from '../state/app-store';
import { askGoogle } from './google';
import {
  apply,
  browser,
  clear,
  collect,
  isEmpty,
  progressSchema,
  worth,
} from './progress';
import type { AllProgress } from './progress';

// The account of a player: progress is kept under the roll number and follows him to
// any computer (docs/ACCOUNTS.md). The browser stays the first place of everything:
// without a login, without internet or when the server is down the game is as always.

const env = import.meta.env as Record<string, string | undefined>;
/** Ways to the same server, with commas between them, as with the rooms. */
const servers = (env.VITE_PLAYERS_URL ?? '').split(',').filter(Boolean);
const client = env.VITE_GOOGLE_CLIENT_ID ?? '';
/** Without both the game shows nothing of accounts. */
export const accountsOpen = servers.length > 0 && client !== '';

const KEY = 'fast-lahore.account.v1';
const EVERY_MS = 5 * 60_000;
/** A browser sends no more than this after the page is gone (bytes). */
const LAST_WORDS = 60_000;

const accountSchema = z.object({
  session: z.string(),
  roll: z.string(),
  /** The state of the account this browser goes on from. */
  rev: z.number(),
  /** `worth` of it. */
  sent: z.string(),
});
type Account = z.infer<typeof accountSchema>;
const answerSchema = z.object({
  roll: z.string(),
  rev: z.number(),
  data: progressSchema.nullable(),
});

const readAccount = (): Account | undefined => {
  try {
    const read = accountSchema.safeParse(
      JSON.parse(localStorage.getItem(KEY) ?? 'null'),
    );
    return read.success ? read.data : undefined;
  } catch {
    return undefined;
  }
};
/** For the rooms: they ask the accounts who this is. */
export const pass = (): string | undefined =>
  accountsOpen ? readAccount()?.session : undefined;
const keep = (a: Account) => localStorage.setItem(KEY, JSON.stringify(a));

interface AccountState {
  roll: string | undefined;
  /** Something is on its way. */
  busy: boolean;
  /** Said on the title screen. */
  note: string | undefined;
  /** Both this browser and the account have progress, and it is not the same. */
  ask: { rev: number; theirs: AllProgress } | undefined;
}
export const useAccountStore = create<AccountState>(() => ({
  roll: accountsOpen ? readAccount()?.roll : undefined,
  busy: false,
  note: undefined,
  ask: undefined,
}));
const set = useAccountStore.setState;
/** The whole text that went out last; also where he stands counts here. */
let last = '';

class Refused extends Error {
  constructor(readonly why: string) {
    super(why);
  }
}
async function call(
  method: string,
  path: string,
  body?: unknown,
  session?: string,
  keepalive = false,
): Promise<unknown> {
  let lost: unknown;
  for (const server of servers) {
    let reply: Response;
    try {
      reply = await fetch(server + path, {
        method,
        keepalive,
        headers: {
          'Content-Type': 'application/json',
          ...(session && { Authorization: `Bearer ${session}` }),
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
    } catch (e) {
      lost = e;
      continue;
    }
    const said: unknown = await reply.json().catch(() => ({}));
    if (reply.ok) return said;
    throw new Refused((said as { why?: string }).why ?? 'busy');
  }
  throw lost;
}
const WORDS: Record<string, string> = {
  foreign:
    'This is no student account of the Lahore campus. Take that one, or choose "Play as guest".',
  banned:
    'This guest is banned: three students have reported that the rules were broken.',
  invalid: 'Google did not confirm the account. Try again.',
  login: 'Your login has ended. Sign in again; your progress is still here.',
};
/** After these he is no longer signed in. */
const ENDS = new Set(['login', 'banned']);
const wordsFor = (e: unknown) =>
  e instanceof Refused
    ? (WORDS[e.why] ?? 'The accounts are busy. Try again later.')
    : 'No connection to the accounts. Your progress stays in this browser.';

/** The login is no longer good. */
const forget = (note?: string) => {
  localStorage.removeItem(KEY);
  last = '';
  set({ roll: undefined, ask: undefined, note });
};

/** The account says what it has: who goes on from whom? */
function meet(
  account: Account,
  theirs: AllProgress | null,
  rev: number,
): 'load' | 'send' | 'ask' | 'same' {
  const mine = collect(browser(), account.roll);
  const empty = isEmpty(mine) || !mine.save;
  if (!theirs || isEmpty(theirs)) {
    // Somebody else's card in this browser: it is not taken along without a word.
    const card = useAppStore.getState().peekSave();
    if (card?.ok && card.save.profile.rollNumber !== account.roll) return 'ask';
    return empty ? 'same' : 'send';
  }
  if (empty) return 'load';
  const here = worth(mine);
  if (here === worth(theirs)) return rev === account.rev ? 'same' : 'load';
  if (rev === account.rev) return 'send';
  return here === account.sent ? 'load' : 'ask';
}
const NOTHING: AllProgress = { save: null, keep: {} };
function follow(account: Account, theirs: AllProgress | null, rev: number) {
  switch (meet(account, theirs, rev)) {
    case 'load':
      return load(account, theirs!, rev);
    case 'ask':
      keep(account);
      return set({ ask: { rev, theirs: theirs ?? NOTHING } });
    case 'send':
      keep({ ...account, rev });
      return void upload();
    case 'same':
      keep({ ...account, rev, sent: worth(theirs ?? NOTHING) });
  }
}
function load(account: Account, theirs: AllProgress, rev: number) {
  apply(browser(), theirs);
  keep({ ...account, rev, sent: worth(theirs) });
  // Every feature reads what it has kept when the page is loaded.
  location.reload();
}

/**
 * Call it in the click itself.
 * @param guest he has agreed to the rules, and any Google account will do
 */
export async function signIn(guest = false) {
  const word = askGoogle(client);
  set({
    busy: true,
    note: guest
      ? 'Choose a Google account in the new window.'
      : 'Choose your university account in the new window.',
  });
  try {
    const said = await call('POST', '/login', {
      ...(await word),
      ...(guest && { guest }),
    });
    const { roll, rev, data } = answerSchema.parse(said);
    const { session } = z.object({ session: z.string() }).parse(said);
    set({ roll, note: undefined });
    follow({ session, roll, rev: -1, sent: '' }, data, rev);
  } catch (e) {
    // Pressed once more: the newer window counts.
    if (e instanceof Error && e.message === '') return;
    set({
      note:
        e instanceof Refused || e instanceof TypeError
          ? wordsFor(e)
          : (e as Error).message,
    });
  }
  set({ busy: false });
}

/** The answer to `ask`. */
export function choose(whose: 'account' | 'browser') {
  const { ask } = useAccountStore.getState();
  const account = readAccount();
  if (!ask || !account) return;
  set({ ask: undefined });
  if (whose === 'account') return load(account, ask.theirs, ask.rev);
  const mine = collect(browser(), account.roll);
  apply(browser(), mine);
  keep({ ...account, rev: ask.rev });
  void upload();
}

let sending: Promise<boolean> | undefined;
/** @returns whether the account has everything now */
export async function upload(leaving = false): Promise<boolean> {
  // Two at once would both go on from the same state, and one would be refused.
  await sending;
  sending = send(leaving);
  return sending;
}
async function send(leaving: boolean): Promise<boolean> {
  const account = readAccount();
  if (!account || useAccountStore.getState().ask) return false;
  const data = collect(browser(), account.roll);
  const text = JSON.stringify(data);
  const sent = worth(data);
  if (text === last || (!data.save && sent === account.sent)) return true;
  try {
    const body = { base: account.rev, data };
    const { rev } = z
      .object({ rev: z.number() })
      .parse(
        await call(
          'PUT',
          '/progress',
          body,
          account.session,
          leaving && text.length < LAST_WORDS,
        ),
      );
    last = text;
    // He may have logged out meanwhile.
    if (readAccount()?.session === account.session)
      keep({ ...account, rev, sent });
    return true;
  } catch (e) {
    if (e instanceof Refused && ENDS.has(e.why)) forget(WORDS[e.why]);
    if (e instanceof Refused && e.why === 'newer') void look();
    return false;
  }
}

/** Is there something newer from another computer? Only asked on the title screen. */
export async function look() {
  const account = readAccount();
  const { screen } = useAppStore.getState();
  if (!account || screen !== 'title') return;
  try {
    const { rev, data } = answerSchema.parse(
      await call('GET', '/progress', undefined, account.session),
    );
    if (useAppStore.getState().screen === 'title') follow(account, data, rev);
  } catch (e) {
    if (e instanceof Refused && ENDS.has(e.why)) forget(WORDS[e.why]);
  }
}

/** `anyway`: also when the last progress could not be sent. False: it could not. */
export async function signOut(anyway: boolean): Promise<boolean> {
  const account = readAccount();
  if (!account) return true;
  set({ busy: true });
  const safe = await upload();
  set({ busy: false });
  if (!safe && !anyway) {
    set({ note: 'Your last progress is not saved in your account yet.' });
    return false;
  }
  void call('POST', '/logout', {}, account.session).catch(() => undefined);
  clear(browser());
  forget();
  // The request to log out has to leave first.
  setTimeout(() => location.reload(), 300);
  return true;
}
/** The account and everything in it; the progress in this browser stays. */
export async function deleteAccount() {
  const account = readAccount();
  if (!account) return;
  set({ busy: true });
  try {
    await call('DELETE', '/account', undefined, account.session);
    forget('Your account is deleted. Your progress is still in this browser.');
  } catch (e) {
    set({ note: wordsFor(e) });
  }
  set({ busy: false });
}

if (accountsOpen && typeof window !== 'undefined') {
  setInterval(() => void upload(), EVERY_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    useAppStore.getState().saveNow();
    void upload(true);
  });
  // Back on the title screen: what was done goes out, and what is new comes in.
  useAppStore.subscribe((s, was) => {
    if (s.screen === 'title' && was.screen === 'game') void upload();
  });
  void look();
}

/** The ID of a guest: he is called so everywhere. Undefined for students. */
export const guestOf = (roll: string | undefined) =>
  roll?.startsWith('Guest-') ? roll : undefined;
export const guestName = () => guestOf(useAccountStore.getState().roll);
