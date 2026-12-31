import { beforeEach, describe, expect, it } from 'vitest';
import {
  ASLEEP_MS,
  AWAY_MS,
  MAX_EVENT,
  MAX_TEXT,
  MAX_VOICE,
  OFFER_MS,
  PROTOCOL,
  matchSchema,
  serverMessage,
} from '../protocol';
import type { ClientMessage, GroupSize, ServerMessage, Who } from '../protocol';
import { HELLO_MS, Hub, MAX_ROOMS } from './hub';
import type { Line, Note } from './hub';
import { HOST_SILENT_MS } from './room';
import type { RoomData } from './room';

const LOOK = {
  body: 'female',
  skinTone: '#d9a47c',
  hair: 'covered',
  outfitColor: '#3a6ea5',
} as const;

let now: number;
let hub: Hub;
let stored: Map<string, RoomData>;
let writes: number;
let reports: [guest: string, by: string][];
const newHub = () =>
  new Hub(
    (code, data) => {
      writes += 1;
      if (data) stored.set(code, structuredClone(data));
      else stored.delete(code);
    },
    () => now,
    (...report) => void reports.push(report),
  );

class Player implements Line {
  heard: ServerMessage[] = [];
  sounds: Uint8Array[] = [];
  closedWith?: string;
  note!: Note;
  constructor(who?: Who) {
    hub.open(this, 'K', who);
  }
  send = (data: string | Uint8Array) => {
    if (typeof data === 'string')
      this.heard.push(serverMessage.parse(JSON.parse(data)));
    else this.sounds.push(data);
  };
  close = (_: number, why: string) => (this.closedWith = why);
  keep = (note: Note) => (this.note = structuredClone(note));

  says = (m: ClientMessage) => hub.message(this, JSON.stringify(m));
  welcome = () => this.last('welcome')!;
  get id() {
    return this.welcome().you;
  }
  all = <T extends ServerMessage['t']>(t: T) =>
    this.heard.filter((m) => m.t === t) as Extract<ServerMessage, { t: T }>[];
  last = <T extends ServerMessage['t']>(t: T) => this.all(t).at(-1);
}

const create = (size: GroupSize = 8) => {
  const p = new Player();
  p.says({ t: 'create', v: PROTOCOL, size, name: 'Leader', look: LOOK });
  return p;
};
const join = (code: string, token?: string) => {
  const p = new Player();
  p.says({ t: 'join', v: PROTOCOL, code, name: 'Friend', look: LOOK, token });
  return p;
};
const group = (n: number, size: GroupSize = 8) => {
  const all = [create(size)];
  while (all.length < n) all.push(join(all[0]!.welcome().code));
  return all as [Player, Player, Player, ...Player[]];
};
const pass = (ms: number) => {
  now += ms;
  hub.tick();
};
const offer = (p: Player, sides: 'two' | 'each' = 'each') => {
  p.says({ t: 'offer', game: 'cricket', mode: 'quick', sides, most: 8 });
  return p.last('offer')?.offer?.id ?? 0;
};
/** All of them play. */
const play = (all: Player[], sides: 'two' | 'each' = 'two') => {
  const id = offer(all[0]!, sides);
  for (const p of all.slice(1)) p.says({ t: 'answer', offer: id, yes: true });
  if (sides === 'two') all[0]!.says({ t: 'begin', offer: id });
  return all[0]!.last('match')!.match!;
};

beforeEach(() => {
  now = 1_000_000;
  stored = new Map();
  writes = 0;
  reports = [];
  hub = newHub();
});

describe('coming in', () => {
  it('makes a room with a code of this hub; its maker leads', () => {
    const [a, b] = group(2, 5);
    expect(a.welcome()).toMatchObject({ size: 5, leader: a.id, peers: [] });
    expect(a.welcome().code[0]).toBe('K');
    expect(b.welcome().peers.map((p) => p.id)).toEqual([a.id]);
    expect(a.last('peer')!.peer).toMatchObject({ id: b.id, name: 'Friend' });
  });
  it.each([5, 8] as const)('a group of %i is full', (size) => {
    const [a] = group(size, size);
    const more = join(a.welcome().code);
    expect(more.last('refused')).toMatchObject({ why: 'full', end: true });
    expect(more.closedWith).toBe('full');
  });
  it('refuses wrong codes, old pages and anything else', () => {
    expect(join('KAAAA').last('refused')!.why).toBe('no-room');
    const old = new Player();
    hub.message(old, JSON.stringify({ t: 'create', v: PROTOCOL + 1 }));
    expect(old.last('refused')!.why).toBe('version');
    for (const text of ['', '{', '{"t":"leave"}', '[]', 'null']) {
      const p = new Player();
      hub.message(p, text);
      expect(p.last('refused')!.why).toBe('invalid');
      expect(p.closedWith).toBeDefined();
    }
  });
  it('says when all rooms are taken', () => {
    for (let i = 0; i < MAX_ROOMS; i += 1) create();
    expect(create().last('refused')!.why).toBe('busy');
  });
  it('closes a line that says nothing', () => {
    const p = new Player();
    pass(HELLO_MS - 1);
    expect(p.closedWith).toBeUndefined();
    pass(1);
    expect(p.closedWith).toBeDefined();
  });
});

describe('leader and places', () => {
  it('passes the lead on when the leader leaves', () => {
    const [a, b, c] = group(3);
    hub.closed(b);
    a.says({ t: 'leave' });
    expect(c.last('leader')!.id).toBe(c.id); // b is away
    expect(c.last('gone')).toMatchObject({ id: a.id, why: 'left' });
    expect(a.closedWith).toBeDefined();
  });
  it('gives the lead to somebody else', () => {
    const [a, b, c] = group(3);
    b.says({ t: 'lead', id: c.id });
    expect(a.last('leader')).toBeUndefined();
    a.says({ t: 'lead', id: c.id });
    expect(b.last('leader')!.id).toBe(c.id);
  });
  it('keeps the place of a lost player for a while', () => {
    const [a, b] = group(2);
    const { code, token } = a.welcome();
    hub.closed(a);
    expect(b.last('peer')!.peer).toMatchObject({ id: a.id, away: true });
    pass(AWAY_MS - 1);
    const back = join(code, token);
    expect(back.id).toBe(a.id);
    expect(back.welcome().leader).toBe(a.id);
    expect(b.last('peer')!.peer.away).toBe(false);

    hub.closed(back);
    pass(AWAY_MS);
    expect(b.last('gone')).toMatchObject({ id: a.id, why: 'lost' });
    expect(b.last('leader')!.id).toBe(b.id);
    expect(join(code, token).id).not.toBe(a.id);
  });
  it('a second line of the same player replaces the first', () => {
    const [a, b] = group(2);
    const again = join(b.welcome().code, b.welcome().token);
    expect(again.id).toBe(b.id);
    expect(b.closedWith).toBeDefined();
    hub.closed(b); // reported late
    expect(a.last('peer')!.peer.away).toBe(false);
  });
  it('only the leader removes, and the removed page stays out', () => {
    const [a, b, c] = group(3);
    b.says({ t: 'remove', id: c.id });
    expect(c.closedWith).toBeUndefined();
    a.says({ t: 'remove', id: c.id });
    expect(c.last('refused')).toMatchObject({ why: 'removed', end: true });
    expect(b.last('gone')).toMatchObject({ id: c.id, why: 'removed' });
    const { code, token } = c.welcome();
    expect(join(code, token).last('refused')!.why).toBe('removed');
  });
  it('an empty room waits, then vanishes', () => {
    const [a, b] = group(2);
    const { code } = a.welcome();
    a.says({ t: 'leave' });
    b.says({ t: 'leave' });
    pass(AWAY_MS - 1);
    const c = join(code);
    expect(c.welcome()).toMatchObject({ leader: c.id, peers: [] });
    c.says({ t: 'leave' });
    pass(AWAY_MS);
    expect(join(code).last('refused')!.why).toBe('no-room');
    expect(stored.size).toBe(0);
  });
  it('lets go of players who sleep, not of the others', () => {
    const [a, b] = group(2);
    now += ASLEEP_MS - 1;
    b.says({ t: 'say', phrase: 'yes' });
    pass(1);
    expect(a.last('gone')).toMatchObject({ id: a.id });
    expect(a.closedWith).toBeDefined();
    expect(b.closedWith).toBeUndefined();
  });
  it('knows when it has to wake up', () => {
    expect(hub.next()).toBe(Infinity);
    new Player();
    expect(hub.next()).toBe(now + HELLO_MS);
    const [a] = group(2);
    pass(HELLO_MS);
    offer(a);
    expect(hub.next()).toBe(now + OFFER_MS);
  });
});

describe('moves, phrases and voice', () => {
  it('relays moves to the others and the last one to newcomers', () => {
    const [a, b] = group(2);
    const s = [
      [100, 1, 0, 1, 0, 1],
      [200, 2, 0, 1, 0, 1],
    ] as [number, number, number, number, number, number][];
    a.says({ t: 'move', s });
    expect(b.last('moved')).toEqual({ t: 'moved', id: a.id, s });
    expect(a.last('moved')).toBeUndefined();
    const c = join(a.welcome().code);
    expect(c.welcome().peers[0]!.last).toEqual(s[1]);
  });
  it('two phrases a second, everybody sees them', () => {
    const [a, b] = group(2);
    for (let i = 0; i < 5; i += 1) a.says({ t: 'say', phrase: 'salam' });
    expect(a.all('said')).toHaveLength(2);
    expect(b.all('said')).toHaveLength(2);
    now += 1000;
    a.says({ t: 'say', phrase: 'bye' });
    expect(b.all('said')).toHaveLength(3);
  });
  it('drops what is over the limit and closes what is far over', () => {
    const [a, b] = group(2);
    const s = [[1, 0, 0, 0, 0, 0]] as [
      [number, number, number, number, number, number],
    ];
    for (let i = 0; i < 100; i += 1) a.says({ t: 'move', s });
    expect(b.all('moved').length).toBeLessThanOrEqual(60);
    expect(a.closedWith).toBeUndefined();
    for (let i = 0; i < 300; i += 1) a.says({ t: 'move', s });
    expect(a.closedWith).toBe('too much');
    expect(b.last('peer')!.peer.away).toBe(true);
  });
  it('30 messages a second are fine for ever', () => {
    const [a, b] = group(2);
    for (let i = 0; i < 1800; i += 1) {
      now += 1000 / 30;
      a.says({ t: 'move', s: [[i, 0, 0, 0, 0, 0]] });
    }
    expect(b.all('moved')).toHaveLength(1800);
  });
  it('bears some nonsense, not much', () => {
    const [a, b] = group(2);
    const bad = ['{', '{"t":"x"}', 'x'.repeat(MAX_TEXT + 1)];
    for (const text of bad) hub.message(a, text);
    expect(a.closedWith).toBeUndefined();
    for (let i = 0; i < 10; i += 1) hub.message(a, '{');
    expect(a.closedWith).toBe('nonsense');
    expect(b.heard.every((m) => m.t === 'welcome' || m.t === 'peer')).toBe(
      true,
    );
  });
  it('names the speaker and lets three speak at once', () => {
    const [a, b, c, d, e] = group(5) as unknown as Player[];
    const sound = new Uint8Array([9, 9]);
    for (const p of [a, b, c, d]) hub.message(p!, sound);
    expect(e!.sounds.map((s) => s[0])).toEqual([1, 2, 3]);
    expect([...e!.sounds[0]!]).toEqual([1, 9, 9]);
    expect(a!.sounds).toHaveLength(2);
    now += 1000;
    hub.message(d!, sound);
    expect(e!.sounds.at(-1)![0]).toBe(4);
  });
  it('limits the bytes of a voice', () => {
    const [a, b] = group(2);
    hub.message(a, new Uint8Array(MAX_VOICE + 1));
    expect(b.sounds).toHaveLength(0);
    let bytes = 0;
    for (let i = 0; i < 600; i += 1) {
      now += 100;
      hub.message(a, new Uint8Array(1000));
    }
    for (const s of b.sounds) bytes += s.length - 1;
    expect(bytes / 60).toBeGreaterThan(5500);
    expect(bytes / 60).toBeLessThan(6500);
    expect(a.closedWith).toBeUndefined();
  });
});

describe('games', () => {
  it('starts when all have answered', () => {
    const [a, b, c] = group(3);
    b.says({
      t: 'offer',
      game: 'cricket',
      mode: 'quick',
      sides: 'two',
      most: 8,
    });
    expect(a.last('offer')).toBeUndefined();
    const id = offer(a);
    expect(b.last('offer')!.offer).toMatchObject({
      joined: [a.id],
      left: OFFER_MS,
    });
    b.says({ t: 'answer', offer: id, yes: true });
    expect(b.last('match')).toBeUndefined();
    c.says({ t: 'answer', offer: id, yes: false });
    const { match } = c.last('match')!;
    expect(matchSchema.parse(match).host).toBe(a.id);
    expect(match!.teams.flat()).toHaveLength(2);
    expect(c.last('offer')!.offer).toBeUndefined();
  });
  it('two teams: the leader puts them together and starts', () => {
    const [a, b, c] = group(3);
    const id = offer(a, 'two');
    b.says({ t: 'answer', offer: id, yes: true });
    c.says({ t: 'answer', offer: id, yes: true });
    expect(b.last('match')).toBeUndefined();
    const plan = {
      t: 'teams' as const,
      offer: id,
      teams: [[c.id], [a.id, b.id]] as [string[], string[]],
      captains: [null, b.id] as [null, string],
      spare: [],
    };
    b.says({ ...plan, teams: [[a.id], [b.id, c.id]] });
    a.says(plan);
    expect(c.last('offer')!.offer).toMatchObject({
      teams: [
        [{ id: c.id }, { bot: 1 }],
        [{ id: a.id }, { id: b.id }],
      ],
      captains: [c.id, b.id],
    });
    b.says({ t: 'begin', offer: id });
    expect(b.last('match')).toBeUndefined();
    a.says({ t: 'begin', offer: id });
    const { match } = b.last('match')!;
    expect(matchSchema.parse(match)).toMatchObject({
      teams: [
        [{ id: c.id }, { bot: 1 }],
        [{ id: a.id }, { id: b.id }],
      ],
      captains: [c.id, b.id],
    });
    // The other one of the team is captain when the captain has gone.
    b.says({ t: 'quit', match: id });
    expect(c.last('match')!.match!.captains).toEqual([c.id, a.id]);
  });
  it('starts when the time is up, with those who joined', () => {
    const [a, b] = group(3);
    b.says({ t: 'answer', offer: offer(a), yes: true });
    pass(OFFER_MS - 1);
    expect(a.last('match')).toBeUndefined();
    pass(1);
    expect(a.last('match')!.match!.teams.flat()).toHaveLength(2);
  });
  it('never becomes a game against the computer while friends are there', () => {
    const [a, b] = group(2);
    offer(a);
    pass(OFFER_MS);
    expect(a.last('match')).toBeUndefined();
    expect(a.last('alone')).toBeDefined();
    expect(b.last('alone')).toBeUndefined();
    expect(b.last('offer')!.offer).toBeUndefined();
    const id = offer(a);
    b.says({ t: 'answer', offer: id, yes: false });
    expect(a.last('match')).toBeUndefined();
    expect(a.all('alone')).toHaveLength(2);
  });
  it('tells the leader what a friend would like to play', () => {
    const [a, b, c] = group(3);
    b.says({ t: 'wish', game: 'chess' });
    expect(a.all('wished')).toEqual([{ t: 'wished', id: b.id, game: 'chess' }]);
    expect(c.last('wished')).toBeUndefined();
    a.says({ t: 'wish', game: 'chess' });
    expect(a.all('wished')).toHaveLength(1);
  });
  it('the leader starts at once or calls it off', () => {
    const [a, b] = group(3);
    let id = offer(a);
    b.says({ t: 'begin', offer: id });
    expect(a.last('match')).toBeUndefined();
    a.says({ t: 'answer', offer: id, yes: false });
    expect(b.last('offer')!.offer).toBeUndefined();
    id = offer(a);
    b.says({ t: 'answer', offer: id, yes: true });
    a.says({ t: 'begin', offer: id });
    expect(b.last('match')!.match!.id).toBe(id);
    offer(a);
    expect(a.last('refused')).toMatchObject({ why: 'playing', end: false });
  });
  it('does not wait for somebody who is away', () => {
    const [a, b, c] = group(3);
    const id = offer(a);
    b.says({ t: 'answer', offer: id, yes: true });
    hub.closed(c);
    expect(a.last('match')!.match!.id).toBe(id);
  });
  it('tells newcomers of the offer and the match', () => {
    const [a, b] = group(3);
    b.says({ t: 'answer', offer: offer(a), yes: true });
    now += 5000;
    expect(join(a.welcome().code).welcome().offer!.left).toBe(OFFER_MS - 5000);
    pass(OFFER_MS);
    expect(join(a.welcome().code).welcome().match).toEqual(
      a.last('match')!.match,
    );
  });
  it('relays events between the players only', () => {
    const [a, b, c] = group(3);
    const id = offer(a);
    b.says({ t: 'answer', offer: id, yes: true });
    c.says({ t: 'answer', offer: id, yes: false });
    a.says({ t: 'play', match: id, e: { x: 1 } });
    c.says({ t: 'play', match: id, e: { x: 2 } });
    a.says({ t: 'play', match: id + 1, e: { x: 3 } });
    a.says({ t: 'play', match: id, e: 'x'.repeat(MAX_EVENT) });
    expect(b.all('play')).toEqual([
      { t: 'play', match: id, from: a.id, e: { x: 1 } },
    ]);
    expect(a.last('play')).toBeUndefined();
    expect(c.last('play')).toBeUndefined();
  });
  it('finds a new host when he is away, quits or leaves', () => {
    const all = group(3);
    const [a, b, c] = all;
    const { id } = play(all);
    hub.closed(a);
    expect(c.last('match')!.match).toMatchObject({ id, host: b.id });
    expect(c.last('match')!.match!.teams.flat()).toContainEqual({ id: a.id });
    b.says({ t: 'quit', match: id });
    expect(c.last('match')!.match).toMatchObject({ id, host: c.id });
    expect(c.last('match')!.match!.teams.flat()).not.toContainEqual({
      id: b.id,
    });
    // Everybody away: whoever comes back first decides.
    hub.closed(c);
    const back = join(a.welcome().code, a.welcome().token);
    expect(back.welcome().match).toMatchObject({ id, host: a.id });
  });
  it('does not wait for a host whose computer sleeps', () => {
    const all = group(3);
    const [a, b, c] = all;
    const { id } = play(all);
    const hit = () => b.says({ t: 'play', match: id, e: 1 });
    for (let s = 0; s < 40; s += 4) {
      now += 4000;
      a.says({ t: 'here' }); // quiet, but there
      hit();
    }
    expect(c.last('match')!.match!.host).toBe(a.id);
    now += HOST_SILENT_MS;
    hit();
    expect(c.last('match')!.match).toMatchObject({ id, host: b.id });
    expect(c.last('match')!.match!.teams.flat()).toContainEqual({ id: a.id });
  });
  it('a host who stood still before the match is not a silent one', () => {
    const [a, b] = group(2);
    const id = offer(a);
    now += OFFER_MS - 1;
    b.says({ t: 'answer', offer: id, yes: true });
    b.says({ t: 'play', match: id, e: 1 });
    expect(b.last('match')!.match!.host).toBe(a.id);
  });
  it('the leader can end a match in which nobody plays any more', () => {
    const all = group(3);
    const [a, b, c] = all;
    const { id } = play(all);
    a.says({ t: 'quit', match: id });
    c.says({ t: 'done', match: id });
    expect(b.last('match')!.match).toBeDefined();
    a.says({ t: 'done', match: id });
    expect(b.last('match')!.match).toBeUndefined();
    expect(offer(a)).toBeGreaterThan(id);
  });
  it('ends when the host says so or all are out', () => {
    const all = group(3);
    const [a, b, c] = all;
    let { id } = play(all, 'each');
    b.says({ t: 'done', match: id });
    expect(c.last('match')!.match).toBeDefined();
    a.says({ t: 'done', match: id });
    expect(c.last('match')!.match).toBeUndefined();
    ({ id } = play(all, 'each'));
    a.says({ t: 'quit', match: id });
    b.says({ t: 'quit', match: id });
    expect(c.last('match')!.match!.teams).toEqual([[{ id: c.id }], []]);
    c.says({ t: 'leave' });
    expect(a.last('match')!.match).toBeUndefined();
  });
});

describe('sleep of the server', () => {
  it('writes only when the room changes', () => {
    const [a, b] = group(2);
    const before = writes;
    a.says({ t: 'move', s: [[1, 0, 0, 0, 0, 0]] });
    a.says({ t: 'say', phrase: 'yes' });
    hub.message(b, new Uint8Array([1]));
    expect(writes).toBe(before);
    offer(a);
    expect(writes).toBe(before + 1);
  });
  it('one player cannot make it write all day', () => {
    const [a] = group(2);
    const before = writes;
    for (let i = 0; i < 60 * 14; i += 1) {
      now += 71;
      offer(a);
      a.says({ t: 'done', match: a.last('match')?.match?.id ?? 0 });
    }
    expect(writes - before).toBeLessThan(80);
  });
  it('goes on after it with the same lines', () => {
    const all = group(3);
    const [a, b, c] = all;
    const { id } = play(all);
    a.says({ t: 'move', s: [[50, 7, 0, 7, 0, 0]] });
    hub = newHub();
    hub.restore(
      structuredClone([...stored.values()]),
      all.map((p) => [p, p.note]),
    );
    a.says({ t: 'play', match: id, e: 1 });
    expect(b.last('play')).toMatchObject({ from: a.id, e: 1 });
    const d = join(a.welcome().code);
    expect(d.id).toBe('p4');
    expect(d.welcome().peers[0]!.last).toEqual([50, 7, 0, 7, 0, 0]);
    expect(c.last('peer')!.peer.id).toBe('p4');
  });
  it('forgets a replaced line that is still closing', () => {
    const [a, b] = group(2);
    const again = join(a.welcome().code, a.welcome().token);
    hub = newHub();
    hub.restore(
      structuredClone([...stored.values()]),
      [again, b, a].map((p) => [p, p.note]),
    );
    b.says({ t: 'say', phrase: 'salam' });
    expect(again.last('said')).toBeDefined();
    hub.closed(a);
    expect(b.last('peer')!.peer.away).toBe(false);
  });
  it('after a new start the lines are gone, the places are not', () => {
    const [a] = group(2);
    const { code, token } = a.welcome();
    hub = newHub();
    hub.restore(structuredClone([...stored.values()]), []);
    const back = join(code, token);
    expect(back.id).toBe(a.id);
    expect(back.welcome().peers[0]!.away).toBe(true);
    pass(AWAY_MS);
    expect(back.last('gone')!.why).toBe('lost');
  });
});

describe('guests', () => {
  const comes = (who: Who, code: string) => {
    const p = new Player(who);
    p.says({ t: 'join', v: PROTOCOL, code, name: 'Friend', look: LOOK });
    return p;
  };
  it('cannot make a room and have the name of the accounts', () => {
    const p = new Player('Guest-10001');
    p.says({ t: 'create', v: PROTOCOL, size: 5, name: 'X', look: LOOK });
    expect(p.last('refused')).toMatchObject({ why: 'guest', end: true });
    const leader = create();
    comes('Guest-10001', leader.welcome().code);
    expect(leader.last('peer')!.peer.name).toBe('Guest-10001');
  });
  it('lead only when no student is there', () => {
    const [a] = group(1);
    const { code } = a!.welcome();
    const g = comes('Guest-10001', code);
    const b = comes('student:b', code);
    a!.says({ t: 'leave' });
    expect(b.last('leader')!.id).toBe(b.id);
    b.says({ t: 'leave' });
    expect(g.last('leader')!.id).toBe(g.id);
  });
  it('are reported by students in the same room only, and banned at once', () => {
    const [a] = group(1);
    const { code } = a!.welcome();
    const g = comes('Guest-10001', code),
      h = comes('Guest-10002', code),
      b = comes('student:b', code);
    // Another guest, and somebody without a login; a student is never reported.
    h.says({ t: 'report', id: g.id });
    a!.says({ t: 'report', id: g.id });
    b.says({ t: 'report', id: a!.id });
    expect(reports).toEqual([]);
    b.says({ t: 'report', id: g.id });
    expect(reports).toEqual([['Guest-10001', 'b']]);
    hub.ban('Guest-10001');
    expect(g.last('refused')).toMatchObject({ why: 'banned', end: true });
    expect(b.last('gone')).toMatchObject({ id: g.id });
    expect(comes('banned', code).last('refused')!.why).toBe('banned');
    expect(h.closedWith).toBeUndefined();
  });
});
