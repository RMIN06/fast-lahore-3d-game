import { beforeEach, describe, expect, it } from 'vitest';
import { LOBBY, lobbyServerMessage } from '../lobby/protocol';
import type { LobbyMessage, LobbyServerMessage } from '../lobby/protocol';
import {
  FIRST_MS,
  Lobby,
  MOST_OF_ONE,
  REPORTER_MS,
  SAYS,
  SAYS_MS,
  SILENT_MS,
  dayOf,
  idOf,
} from './lobby';
import type { LobbyNote, LobbySocket, LobbyStore } from './lobby';
import { badName, hasAddress, hasBadWord } from './words';

let now: number;
let lobby: Lobby;
let stored: LobbyStore | undefined;
let writes: number;
const newLobby = () =>
  new Lobby(
    (s) => {
      stored = structuredClone(s);
      writes += 1;
    },
    () => now,
  );

class Player implements LobbySocket {
  heard: LobbyServerMessage[] = [];
  closedWith?: string;
  note: LobbyNote | null = null;
  signed = 0;
  constructor(from = 'home') {
    lobby.open(this, from);
  }
  send = (data: string) =>
    void this.heard.push(lobbyServerMessage.parse(JSON.parse(data)));
  close = (_: number, why: string) => {
    this.closedWith ??= why;
  };
  keep = (note: LobbyNote) => {
    this.note = structuredClone(note);
  };
  sign = () => this.signed;

  says = (m: LobbyMessage) => lobby.message(this, JSON.stringify(m));
  last = <T extends LobbyServerMessage['t']>(t: T) =>
    this.heard.filter((m) => m.t === t).at(-1) as
      Extract<LobbyServerMessage, { t: T }> | undefined;
  get id() {
    return this.last('welcome')!.you;
  }
  get lines() {
    return this.heard.flatMap((m) => (m.t === 'line' ? [m.line.text] : []));
  }
}
let keys = 0;
const come = (
  name: string,
  key = `key-of-a-tab-${String((keys += 1)).padStart(6, '0')}`,
) => {
  const p = new Player();
  p.says({ t: 'here', v: LOBBY, first: true });
  p.says({ t: 'enter', name, key });
  return p;
};
const later = (ms: number) => (now += ms);

beforeEach(() => {
  now = Date.UTC(2026, 11, 29, 8);
  stored = undefined;
  writes = 0;
  lobby = newLobby();
});

describe('who is online', () => {
  it('counts everybody and lists only who has typed a name', () => {
    const quiet = new Player();
    quiet.says({ t: 'here', v: LOBBY, first: true });
    const a = come('Ayesha');
    const b = come('Bilal');
    expect(quiet.last('count')).toEqual({ t: 'count', now: 3, today: 3 });
    // Who is only counted learns no names.
    expect(quiet.heard.every((m) => m.t === 'count')).toBe(true);
    expect(b.last('welcome')!.people.map((p) => p.name)).toEqual([
      'Ayesha',
      'Bilal',
    ]);
    expect(a.last('come')!.who.name).toBe('Bilal');
    b.says({ t: 'quit' });
    expect(a.last('gone')!.id).toBe(b.id);
    lobby.closed(b);
    expect(a.last('count')!.now).toBe(2);
    expect(a.last('count')!.today).toBe(3);
  });
  it('counts a browser once a day and begins again at midnight in Lahore', () => {
    const a = new Player();
    a.says({ t: 'here', v: LOBBY, first: true });
    lobby.closed(a);
    const again = new Player();
    again.says({ t: 'here', v: LOBBY, first: false });
    expect(again.last('count')!.today).toBe(1);
    expect(dayOf(Date.UTC(2026, 11, 29, 19, 30))).toBe('2026-12-30');
    later(24 * 3_600_000);
    const next = new Player();
    next.says({ t: 'here', v: LOBBY, first: true });
    expect(next.last('count')!.today).toBe(1);
  });
  it('sends no address, key or time to anybody', () => {
    const a = come('Ayesha');
    come('Bilal', 'secret-key-of-bilal');
    const all = JSON.stringify(a.heard);
    expect(all).not.toContain('home');
    expect(all).not.toContain('secret');
  });
  it('refuses names that are links, roll numbers, bad words or an office', () => {
    for (const name of [
      '23L-1234',
      'l231234',
      'a.com',
      'Admin',
      'a@b',
      'bitch',
    ])
      expect(badName(name), name).toBe(true);
    for (const name of ['Ayesha', 'علی', 'Hassan 7', 'Chaudhry', 'Asad'])
      expect(badName(name), name).toBe(false);
    expect(come('23L-1234').last('no')!.why).toBe('name');
    come('Bilal');
    expect(come('bi lal').last('no')!.why).toBe('taken');
  });
  it('gives the place to the same tab that comes again', () => {
    const old = come('Ayesha', 'one-and-the-same-tab');
    const back = come('Ayesha', 'one-and-the-same-tab');
    expect(old.closedWith).toBe('twice');
    expect(back.last('welcome')!.people).toHaveLength(1);
    expect(back.id).toBe(idOf('one-and-the-same-tab'));
  });
  it('closes lines without a sign of life', () => {
    const dead = come('Ayesha');
    const alive = come('Bilal');
    later(300_000);
    alive.signed = now;
    new Player();
    expect(dead.closedWith).toBe('bye');
    expect(alive.closedWith).toBeUndefined();
  });
  it('does not take any number of connections from one address', () => {
    let refused = 0;
    for (let i = 0; i < MOST_OF_ONE + 30; i += 1) {
      later(1000);
      if (new Player('one').closedWith === 'full') refused += 1;
    }
    expect(refused).toBe(30);
    expect(new Player('other').closedWith).toBeUndefined();
  });
  it('refuses another version and anything that is no message', () => {
    const p = new Player();
    lobby.message(p, '{"t":"here","v":99,"first":true}');
    expect(p.last('no')).toEqual({ t: 'no', why: 'version', end: true });
    const q = come('Ayesha');
    const before = q.heard.length;
    lobby.message(q, 'nonsense');
    lobby.message(q, JSON.stringify({ t: 'say', text: 'x'.repeat(5000) }));
    expect(q.heard.length).toBe(before);
  });
});

describe('the open chat', () => {
  it('reaches everybody in the list, and those who come later', () => {
    const a = come('Ayesha');
    const b = come('Bilal');
    later(FIRST_MS);
    a.says({ t: 'say', text: '  Koi futsal\nkhelega? ' });
    expect(b.lines).toEqual(['Koi futsal khelega?']);
    expect(come('Danish').last('welcome')!.lines[0]!.name).toBe('Ayesha');
  });
  it('lets nobody shout', () => {
    const a = come('Ayesha');
    a.says({ t: 'say', text: 'at once' });
    expect(a.last('no')!.why).toBe('fast');
    later(FIRST_MS);
    a.says({ t: 'say', text: 'hello' });
    a.says({ t: 'say', text: 'Hello' });
    expect(a.last('no')!.why).toBe('same');
    for (let i = 0; i < 6; i += 1) a.says({ t: 'say', text: `line ${i}` });
    expect(a.lines).toHaveLength(SAYS);
    later(SAYS_MS + 1);
    a.says({ t: 'say', text: 'again' });
    expect(a.lines.at(-1)).toBe('again');
    for (let i = 0; i < 40; i += 1) a.says({ t: 'say', text: `flood ${i}` });
    expect(a.closedWith).toBe('bye');
  });
  it('takes no links, addresses and numbers', () => {
    for (const text of [
      'see https://x.y',
      'www.game',
      'join my-site . com now',
      'mysite dot com',
      'me@mail',
      'call 0300 1234567',
      '0-3-0-0-1-2-3-4-5-6-7',
      'i am 23L-1234',
    ])
      expect(hasAddress(text), text).toBe(true);
    for (const text of [
      'I won 3-2 in 12 minutes.',
      'ok.fine',
      'Score 120/4 after 15 overs',
      'Come. In the hall we are 5',
    ])
      expect(hasAddress(text), text).toBe(false);
  });
  it('knows bad words in three languages and leaves good ones alone', () => {
    for (const text of [
      'FUCK you',
      'f u c k',
      'f.u.c.k off',
      'fuuuuck',
      'sh1t',
      'you a$$',
      'tu harami hai',
      'madar chod',
      'chutiya',
      'تم حرامی ہو',
      'رَنڈی',
    ])
      expect(hasBadWord(text), text).toBe(true);
    for (const text of [
      'class assignment pass',
      'chuttiyan kab hain?',
      'ganda pani',
      'Cricket khelte hain',
      'Scunthorpe',
      'کرکٹ کھیلو گے؟',
      'a b c d',
      'as good as you',
      'us ko chot lagi',
      'goal dala',
      'shukriya, Hassan',
    ])
      expect(hasBadWord(text), text).toBe(false);
    const a = come('Ayesha');
    later(FIRST_MS);
    a.says({ t: 'say', text: 'what the fuck' });
    expect(a.last('no')!.why).toBe('words');
    expect(a.lines).toEqual([]);
  });
});

describe('reports', () => {
  const four = () => {
    const bad = come('Bad'),
      others = ['A', 'B', 'C'].map((n) => come(n));
    later(REPORTER_MS);
    bad.says({ t: 'say', text: 'something mean' });
    return { bad, others, line: others[0]!.last('line')!.line.id };
  };
  it('three different people make somebody silent for a while', () => {
    const { bad, others, line } = four();
    const [a, b, c] = others as [Player, Player, Player];
    // One alone can say it as often as he likes.
    for (let i = 0; i < 3; i += 1) a.says({ t: 'report', line });
    b.says({ t: 'report', line });
    bad.says({ t: 'say', text: 'still here' });
    expect(a.lines).toContain('still here');
    c.says({ t: 'report', line });
    expect(bad.last('no')!.why).toBe('silent');
    expect(a.heard.filter((m) => m.t === 'hide')).toHaveLength(2);
    bad.says({ t: 'say', text: 'and now?' });
    bad.says({ t: 'enter', name: 'Good', key: 'another-key-of-the-tab' });
    bad.says({ t: 'say', text: 'and now?' });
    expect(a.lines).not.toContain('and now?');
    expect(come('D').last('welcome')!.lines).toEqual([]);
    later(SILENT_MS + 1);
    bad.says({ t: 'say', text: 'sorry' });
    expect(a.lines).toContain('sorry');
  });
  it('who has just come cannot report, and nobody reports himself', () => {
    const { bad, line } = four();
    const fresh = come('Fresh');
    fresh.says({ t: 'report', line });
    expect(fresh.last('no')!.why).toBe('fast');
    bad.says({ t: 'report', line });
    expect(bad.last('noted')).toBeUndefined();
  });
});

describe('invitations', () => {
  it('go to one person only, and the answer comes back once', () => {
    const [a, b, c] = ['A', 'B', 'C'].map((n) => come(n)) as [
      Player,
      Player,
      Player,
    ];
    a.says({ t: 'invite', to: b.id, code: 'KBCDF' });
    expect(b.last('invite')).toEqual({
      t: 'invite',
      from: { id: a.id, name: 'A' },
      code: 'KBCDF',
    });
    expect(c.last('invite')).toBeUndefined();
    a.says({ t: 'invite', to: b.id, code: 'KBCDF' });
    expect(a.last('no')!.why).toBe('fast');
    b.says({ t: 'answer', to: a.id, yes: true });
    b.says({ t: 'answer', to: a.id, yes: true });
    c.says({ t: 'answer', to: a.id, yes: true });
    expect(a.heard.filter((m) => m.t === 'answer')).toHaveLength(1);
    lobby.closed(b);
    a.says({ t: 'invite', to: b.id, code: 'KBCDF' });
    expect(a.last('no')!.why).toBe('away');
  });
});

describe('sleep', () => {
  it('knows people, their last lines and who is silent, and stores no chat', () => {
    const a = come('Ayesha');
    const b = come('Bilal');
    later(FIRST_MS);
    a.says({ t: 'say', text: 'Salam' });
    expect(JSON.stringify(stored)).not.toContain('Salam');
    expect(JSON.stringify(stored)).not.toContain('Ayesha');
    expect(writes).toBe(2);
    lobby = newLobby();
    lobby.restore(stored, [
      [a, a.note],
      [b, b.note],
    ]);
    const c = come('Danish');
    expect(c.last('welcome')!.people).toHaveLength(3);
    expect(c.last('welcome')!.lines.map((l) => l.text)).toEqual(['Salam']);
    expect(c.last('count')).toEqual({ t: 'count', now: 3, today: 3 });
  });
  it('a full note fits beside a connection (16 KB)', () => {
    const a = come('علی'.repeat(6));
    later(REPORTER_MS);
    for (let i = 0; i < SAYS; i += 1)
      a.says({ t: 'say', text: `${i}${'ی ک '.repeat(39)}` });
    expect(a.lines).toHaveLength(SAYS);
    expect(
      new TextEncoder().encode(JSON.stringify(a.note)).length,
    ).toBeLessThan(8000);
  });
});

describe('looking for players', () => {
  it('shows the sign to the list, also to who comes later and after a sleep', () => {
    const a = come('Ayesha');
    const b = come('Bilal');
    a.says({ t: 'look', game: 'futsal' });
    expect(b.last('look')).toEqual({ t: 'look', id: a.id, game: 'futsal' });
    const looks = (p: Player) =>
      p.last('welcome')!.people.find((x) => x.name === 'Ayesha')?.looks;
    expect(looks(come('Dawood'))).toBe('futsal');
    lobby = newLobby();
    lobby.restore(stored, [
      [a, a.note],
      [b, b.note],
    ]);
    expect(looks(come('Hina'))).toBe('futsal');
    a.says({ t: 'look' });
    expect(b.last('look')).toEqual({ t: 'look', id: a.id });
    expect(looks(come('Omar'))).toBeUndefined();
  });
  it('is not for who is only counted, and not for a flood', () => {
    const a = come('Ayesha');
    const quiet = new Player();
    quiet.says({ t: 'here', v: LOBBY, first: true });
    quiet.says({ t: 'look', game: 'chess' });
    expect(a.last('look')).toBeUndefined();
    for (let i = 0; i < 6; i += 1)
      a.says({ t: 'look', game: i % 2 ? 'chess' : 'futsal' });
    expect(a.last('no')!.why).toBe('fast');
    // Taking it down is always possible.
    a.says({ t: 'look' });
    expect(a.last('look')).toEqual({ t: 'look', id: a.id });
  });
  it('an invitation names the game, and its answer comes also after a sleep', () => {
    const a = come('Ayesha');
    const b = come('Bilal');
    a.says({ t: 'invite', to: b.id, code: 'KBCDF', game: 'chess' });
    expect(b.last('invite')).toMatchObject({ code: 'KBCDF', game: 'chess' });
    const [ida, idb] = [a.id, b.id];
    lobby = newLobby();
    lobby.restore(stored, [
      [a, a.note],
      [b, b.note],
    ]);
    b.says({ t: 'answer', to: ida, yes: true });
    expect(a.last('answer')).toMatchObject({ from: { id: idb }, yes: true });
    // Once only.
    a.heard = [];
    b.says({ t: 'answer', to: ida, yes: true });
    expect(a.last('answer')).toBeUndefined();
  });
});
