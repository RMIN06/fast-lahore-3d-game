import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAppStore } from '../state/app-store';
import { DEFAULT_AVATAR } from '../systems/save';
import { NoteReader, packNote } from './net/notes';
import type { Note } from './net/notes';
import type { Match, Offer } from './protocol';
import { ears, firstSettings, HOLD_ON_MS, useSideStore } from './side';
import { useRoomStore } from './store';

class FakeSocket {
  static OPEN = 1;
  static now: FakeSocket;
  readyState = 1;
  bufferedAmount = 0;
  sent: Record<string, unknown>[] = [];
  notes: (Note | undefined)[] = [];
  private readonly reader = new NoteReader();
  onopen?: () => void;
  onmessage?: (e: { data: unknown }) => void;
  constructor() {
    FakeSocket.now = this;
    setTimeout(() => this.onopen?.());
  }
  send = (data: string | Uint8Array) =>
    typeof data === 'string'
      ? this.sent.push(JSON.parse(data))
      : this.notes.push(this.reader.read(data));
  close = () => undefined;
}
const hear = (m: unknown) =>
  FakeSocket.now.onmessage!({ data: JSON.stringify(m) });
let count = 0;
const note = (from: number, n: Note) => {
  for (const p of packNote((count += 1), n)) {
    const data = new Uint8Array(p.length + 1);
    data[0] = from;
    data.set(p, 1);
    FakeSocket.now.onmessage!({ data: data.buffer });
  }
};
const peer = (id: string) => ({
  id,
  name: id,
  look: DEFAULT_AVATAR,
  away: false,
});
const offer = (id: number, joined: string[], left = 60_000): Offer => ({
  id,
  game: 'cricket',
  mode: 'match',
  sides: 'two',
  joined,
  declined: [],
  most: 8,
  teams: [[{ id: 'p1' }], [{ bot: 1 }]],
  captains: ['p1', null],
  left,
});
const match = (id: number, a: string, b: string): Match => ({
  id,
  game: 'cricket',
  mode: 'match',
  sides: 'two',
  seed: 1,
  teams: [[{ id: a }], [{ id: b }]],
  captains: [a, b],
  host: a,
});
const welcome = (leader = 'p1') =>
  hear({
    t: 'welcome',
    you: 'p1',
    code: 'KAAAA',
    size: 5,
    token: 'x',
    leader,
    peers: [peer('p2'), peer('p3')],
  });
/** Those three talk now: no note gets through. */
const talkers = ['p2', 'p3', 'p4'];
const allTalk = (ms: number) => {
  for (let t = 0; t < ms; t += 100) {
    for (const id of talkers)
      FakeSocket.now.onmessage!({
        data: new Uint8Array([Number(id.slice(1)), 0, 0, 1, 0, 1, 9]).buffer,
      });
    vi.advanceTimersByTime(100);
  }
};
const inputs = new Map<string, () => void>();
const side = () => useSideStore.getState();
const notes = (k: Note['k']) => FakeSocket.now.notes.filter((n) => n?.k === k);
const sent = (t: string) => FakeSocket.now.sent.filter((m) => m.t === t);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('document', { hidden: false });
  vi.stubGlobal('addEventListener', (kind: string, fn: () => void) =>
    inputs.set(kind, fn),
  );
  useAppStore.setState({
    profile: { rollNumber: 'x', departmentId: 'cs', avatar: DEFAULT_AVATAR },
  });
  useRoomStore.getState().create(5, 'Ali');
  vi.advanceTimersByTime(1);
});
afterEach(() => {
  useRoomStore.getState().leave();
  ears.muted = () => false;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the start screen', () => {
  it('of the leader is told to all, again and again', () => {
    welcome();
    hear({ t: 'offer', offer: offer(1, ['p1']) });
    side().nameTeam(0, '  CS ');
    vi.advanceTimersByTime(6000);
    expect(side().settings?.s.names).toEqual(['CS', 'Team B']);
    const told = notes('set');
    expect(told.length).toBeGreaterThan(2);
    expect(told.at(-1)).toMatchObject({
      id: 1,
      s: { names: ['CS', 'Team B'] },
    });
  });
  it('is only believed from the leader, and only he can change it', () => {
    welcome('p2');
    hear({ t: 'offer', offer: offer(1, ['p2']) });
    const s = {
      ...firstSettings('cricket'),
      names: ['CS', 'EE'] as [string, string],
    };
    note(3, { k: 'set', id: 1, s });
    expect(side().settings).toBeUndefined();
    note(2, { k: 'set', id: 1, s });
    expect(side().settings).toEqual({ id: 1, s });
    side().nameTeam(0, 'XX');
    expect(side().settings?.s.names[0]).toBe('CS');
  });
  it('stays open while somebody looks at the tutorial, and who was ready stays ready', () => {
    welcome();
    hear({ t: 'offer', offer: offer(1, ['p1', 'p2'], 10_000) });
    note(3, { k: 'film', id: 1, on: true });
    vi.advanceTimersByTime(4000);
    expect(sent('offer')).toHaveLength(0);
    vi.advanceTimersByTime(4000);
    expect(sent('offer')).toHaveLength(1);
    useRoomStore.getState().leave();

    useRoomStore.getState().join('KAAAA', 'Ali');
    vi.advanceTimersByTime(1);
    welcome('p2');
    hear({ t: 'offer', offer: offer(1, ['p2']) });
    hear({ t: 'offer', offer: offer(1, ['p2', 'p1']) });
    hear({ t: 'offer', offer: offer(2, ['p2']) });
    expect(sent('answer')).toEqual([{ t: 'answer', offer: 2, yes: true }]);
  });
  it('does not ask somebody again who said no to the same game', () => {
    welcome('p2');
    hear({ t: 'offer', offer: offer(1, ['p2']) });
    hear({ t: 'offer', offer: { ...offer(1, ['p2']), declined: ['p1'] } });
    hear({ t: 'offer', offer: offer(2, ['p2']) });
    expect(sent('answer')).toEqual([{ t: 'answer', offer: 2, yes: false }]);
    // Offered anew after a while: that is a new question.
    hear({ t: 'offer' });
    hear({ t: 'offer', offer: offer(3, ['p2']) });
    expect(sent('answer')).toHaveLength(1);
  });
  it('an answer counts only for the offer it was given to, not for the same game later', () => {
    welcome('p2');
    hear({ t: 'offer', offer: offer(1, ['p2']) });
    hear({ t: 'offer', offer: offer(1, ['p2', 'p1']) });
    hear({ t: 'offer' });
    hear({ t: 'offer', offer: offer(3, ['p2']) });
    // Only made again while you still think about it.
    hear({ t: 'offer', offer: offer(4, ['p2']) });
    expect(sent('answer')).toEqual([]);
  });
  it('says again that the tutorial is closed, because that word may be lost', () => {
    welcome('p2');
    hear({ t: 'offer', offer: offer(1, ['p2']) });
    side().film(true);
    side().film(false);
    vi.advanceTimersByTime(6000);
    const told = notes('film');
    expect(told.length).toBeGreaterThan(2);
    expect(told.at(-1)).toEqual({ k: 'film', id: 1, on: false });
  });
  it('can be set by the next leader when the first one leaves, whatever he has heard', () => {
    welcome('p2');
    hear({ t: 'offer', offer: offer(1, ['p2', 'p3']) });
    expect(side().settings).toBeUndefined();
    hear({ t: 'leader', id: 'p1' });
    side().nameTeam(0, 'CS');
    expect(side().settings).toMatchObject({
      id: 1,
      s: { names: ['CS', 'Team B'] },
    });
    expect(notes('set').at(-1)).toMatchObject({ id: 1 });
  });
});

describe('names of teams', () => {
  const s = (a: string, b: string) => ({
    rows: {},
    names: [a, b] as [string, string],
  });
  it('are no roll numbers, neither here nor from a friend', () => {
    welcome();
    hear({ t: 'offer', offer: offer(1, ['p1']) });
    side().nameTeam(0, '23L-1234');
    expect(side().settings?.s.names[0]).toBe('Team A');
    hear({ t: 'offer' });
    hear({ t: 'leader', id: 'p2' });
    hear({ t: 'offer', offer: offer(2, ['p2']) });
    note(2, { k: 'set', id: 2, s: s('CS', 'L231234') });
    expect(side().settings?.s.names).toEqual(['CS', 'Team B']);
    note(2, {
      k: 'solo',
      match: match(-5, 'p2', 'p2'),
      s: s('23L-1234', 'EE'),
    });
    expect(side().solos.p2?.settings.names).toEqual(['Team A', 'EE']);
  });
  it('of somebody who is muted are the plain ones, also at once', async () => {
    vi.stubGlobal('window', {});
    const { useVoiceStore } = await import('./voice/store');
    ears.muted = (id) => Boolean(useVoiceStore.getState().muted[id]);
    welcome('p2');
    hear({ t: 'offer', offer: offer(2, ['p2']) });
    note(2, { k: 'set', id: 2, s: s('Rude', 'Words') });
    expect(side().settings?.s.names).toEqual(['Rude', 'Words']);
    useVoiceStore.getState().mute('p2', true);
    expect(side().settings?.s.names).toEqual(['Team A', 'Team B']);
    note(2, { k: 'set', id: 2, s: s('Rude', 'Words') });
    expect(side().settings?.s.names).toEqual(['Team A', 'Team B']);
    useVoiceStore.getState().mute('p2', false);
    note(2, { k: 'set', id: 2, s: s('Rude', 'Words') });
    expect(side().settings?.s.names).toEqual(['Rude', 'Words']);
  });
});

describe('somebody who walked away', () => {
  const MINUTE = 60_000;
  it('is not kept awake by what is said again', () => {
    welcome();
    side().playSolo('cricket', 'match');
    vi.advanceTimersByTime(3 * MINUTE);
    expect(notes('solo').length).toBeGreaterThan(60);
    vi.advanceTimersByTime(6 * MINUTE);
    FakeSocket.now.notes = [];
    vi.advanceTimersByTime(5 * MINUTE);
    expect(FakeSocket.now.notes).toEqual([]);
    inputs.get('pointermove')!();
    vi.advanceTimersByTime(3000);
    expect(notes('solo').length).toBeGreaterThan(0);
  });
  it('does not watch for ever, and a hidden page says nothing', () => {
    welcome();
    const solo = () =>
      note(2, {
        k: 'solo',
        match: match(-5, 'p2', 'p2'),
        s: firstSettings('cricket'),
      });
    solo();
    side().watch('p2');
    for (let t = 0; t < 7 * MINUTE; t += 5000) {
      solo();
      vi.advanceTimersByTime(5000);
    }
    expect(side().watching).toBe('p2');
    vi.stubGlobal('document', { hidden: true });
    FakeSocket.now.notes = [];
    solo();
    vi.advanceTimersByTime(8000);
    expect(FakeSocket.now.notes).toEqual([]);
    vi.stubGlobal('document', { hidden: false });
    for (let t = 0; t < 2 * MINUTE; t += 5000) {
      solo();
      vi.advanceTimersByTime(5000);
    }
    expect(side().watching).toBeUndefined();
  });
  it('still tells the settings to a friend who comes in', () => {
    welcome();
    hear({ t: 'offer', offer: offer(1, ['p1']) });
    vi.stubGlobal('document', { hidden: true });
    vi.advanceTimersByTime(3000);
    FakeSocket.now.notes = [];
    hear({ t: 'peer', peer: peer('p5') });
    vi.advanceTimersByTime(100);
    expect(notes('set')).toHaveLength(1);
  });
  it('tells them at once to a friend who is back after a lost line, and when you are', () => {
    welcome();
    hear({ t: 'offer', offer: offer(1, ['p1']) });
    // Hidden: nothing is said again by the timer.
    vi.stubGlobal('document', { hidden: true });
    hear({ t: 'peer', peer: { ...peer('p2'), away: true } });
    vi.advanceTimersByTime(3000);
    FakeSocket.now.notes = [];
    hear({ t: 'peer', peer: peer('p2') });
    vi.advanceTimersByTime(100);
    expect(notes('set')).toHaveLength(1);
    vi.advanceTimersByTime(3000);
    FakeSocket.now.notes = [];
    useRoomStore.setState({ status: 'lost' });
    useRoomStore.setState({ status: 'in' });
    vi.advanceTimersByTime(100);
    expect(notes('set')).toHaveLength(1);
  });
});

it('a friend can only show his own game', () => {
  welcome();
  const s = firstSettings('cricket');
  note(2, { k: 'solo', match: match(-5, 'p3', 'p3'), s });
  expect(side().solos).toEqual({});
});

describe('chat', () => {
  it('that cannot get through is marked as not sent', () => {
    welcome();
    hear({ t: 'peer', peer: peer('p4') });
    allTalk(200);
    side().say('Salam');
    allTalk(4000);
    expect(side().chat).toMatchObject([{ text: 'Salam' }]);
    expect(side().chat[0]!.unsent).toBeUndefined();
    allTalk(5000);
    expect(notes('chat')).toHaveLength(0);
    expect(side().chat).toMatchObject([{ text: 'Salam', unsent: true }]);
    vi.advanceTimersByTime(3000);
    expect(notes('chat')).toHaveLength(0);
    side().say('now');
    vi.advanceTimersByTime(1000);
    expect(side().chat[1]!.unsent).toBeUndefined();
  });
  it('of one who floods the room is held back, and nothing grows without end', () => {
    welcome();
    for (let n = 0; n < 1000; n += 1)
      note(2, { k: 'chat', n, text: `spam ${n}` });
    note(3, { k: 'chat', n: 1, text: 'Hi' });
    const from = (id: string) => side().chat.filter((c) => c.from === id);
    expect(from('p2').length).toBeLessThanOrEqual(12);
    expect(from('p3')).toHaveLength(1);
    vi.advanceTimersByTime(5000);
    note(2, { k: 'chat', n: 2000, text: 'sorry' });
    expect(from('p2').at(-1)?.text).toBe('sorry');
  });
  it('typed fast is stopped here before the others would drop it', () => {
    welcome();
    let said = 0;
    for (let t = 0; t < 8000; t += 100) {
      if (side().say(`line ${t}`)) said += 1;
      vi.advanceTimersByTime(100);
    }
    expect(said).toBeGreaterThan(5);
    expect(said).toBeLessThanOrEqual(11);
  });
  it('is said and shown once, and not from somebody who is muted', () => {
    welcome();
    expect(side().say('Salam')).toBe(true);
    expect(side().say('too soon')).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(notes('chat')).toHaveLength(1);
    note(2, { k: 'chat', n: 5, text: 'Hi' });
    note(2, { k: 'chat', n: 5, text: 'Hi' });
    ears.muted = (id) => id === 'p3';
    note(3, { k: 'chat', n: 1, text: 'noise' });
    expect(side().chat.map((c) => [c.from, c.text])).toEqual([
      ['p1', 'Salam'],
      ['p2', 'Hi'],
    ]);
  });
  it('has the ready phrases too, each time one is said', () => {
    welcome();
    hear({ t: 'said', id: 'p2', phrase: 'yes' });
    vi.advanceTimersByTime(50);
    hear({ t: 'said', id: 'p2', phrase: 'yes' });
    hear({ t: 'said', id: 'p1', phrase: 'bye' });
    ears.muted = () => true;
    hear({ t: 'said', id: 'p3', phrase: 'no' });
    expect(side().chat.map((c) => [c.from, c.text])).toEqual([
      ['p2', 'Yes'],
      ['p2', 'Yes'],
      ['p1', 'Allah Hafiz'],
    ]);
  });
});

it('a new room does not wait for what was sent in the one before', () => {
  welcome();
  hear({ t: 'offer', offer: offer(1, ['p1']) });
  for (let i = 0; i < 100; i += 1) side().nameTeam(0, `T${i}`);
  useRoomStore.getState().leave();
  // Whatever the clock does in between.
  vi.setSystemTime(Date.now() - 60_000);
  useRoomStore.getState().create(5, 'Ali');
  vi.advanceTimersByTime(1);
  welcome();
  side().playSolo('cricket', 'match');
  expect(notes('solo')).toHaveLength(1);
});

describe('watching', () => {
  it('a friend who plays alone can be watched until nothing is heard of him', () => {
    welcome();
    const solo = match(-5, 'p2', 'p2');
    note(2, { k: 'solo', match: solo, s: firstSettings('cricket') });
    expect(side().solos.p2?.match.id).toBe(-5);
    side().watch('p2');
    expect(notes('view')).toEqual([{ k: 'view', id: -5 }]);
    vi.advanceTimersByTime(12_000);
    expect(side().watching).toBe('p2');
    vi.advanceTimersByTime(25_000);
    expect(side().solos.p2).toBeUndefined();
    expect(side().watching).toBeUndefined();
  });
  /** Friend 2 plays alone and says so every 2.5 s, as well as the line lets him. */
  const goesOn = (ms: number, comes: () => number | undefined) => {
    for (let t = 0; t < ms; t += 2500) {
      const late = comes();
      if (late !== undefined)
        setTimeout(
          () =>
            note(2, {
              k: 'solo',
              match: match(-5, 'p2', 'p2'),
              s: firstSettings('cricket'),
            }),
          late,
        );
      vi.advanceTimersByTime(2500);
    }
  };
  it('lasts for minutes on a bad line', () => {
    welcome();
    goesOn(2500, () => 0);
    side().watch('p2');
    // Four of five are lost, the others are up to 2 s late.
    let i = 0;
    goesOn(5 * 60_000, () => ((i += 1) % 5 ? undefined : (i * 397) % 2000));
    expect(side().watching).toBe('p2');
  });
  it('goes on after the page stood still, before it has read what came meanwhile', () => {
    welcome();
    goesOn(2500, () => 0);
    side().watch('p2');
    for (const still of [9700, 40_000]) {
      vi.setSystemTime(Date.now() + still);
      vi.advanceTimersByTime(2600);
      expect(side().watching).toBe('p2');
      goesOn(5000, () => 0);
    }
    expect(side().watching).toBe('p2');
  });
  it('goes on while three talk and nothing else gets through, and after a lost line', () => {
    welcome();
    hear({ t: 'peer', peer: peer('p4') });
    goesOn(2500, () => 0);
    side().watch('p2');
    allTalk(60_000);
    expect(side().watching).toBe('p2');
    goesOn(5000, () => 0);
    useRoomStore.setState({ status: 'lost' });
    vi.advanceTimersByTime(40_000);
    useRoomStore.setState({ status: 'in' });
    goesOn(5000, () => 0);
    expect(side().watching).toBe('p2');
  });
  it('goes on as long as the game itself is heard', () => {
    welcome();
    goesOn(2500, () => 0);
    side().watch('p2');
    for (let t = 0; t < 60_000; t += 1000) {
      note(2, { k: 'play', m: -5, from: 'p2', e: { k: 's' } });
      vi.advanceTimersByTime(1000);
    }
    expect(side().watching).toBe('p2');
  });
  it('is over with the game: the next one does not pull you in again', () => {
    welcome();
    const s = firstSettings('cricket');
    note(2, { k: 'solo', match: match(-5, 'p2', 'p2'), s });
    side().watch('p2');
    note(2, { k: 'solo' });
    expect(side().watching).toBeUndefined();
    note(2, { k: 'solo', match: match(-6, 'p2', 'p2'), s });
    side().watch('p2');
    hear({ t: 'gone', id: 'p2', why: 'left' });
    expect(side().watching).toBeUndefined();
  });
  it('plays alone with what was chosen on the start screen', () => {
    welcome();
    const s = { rows: {}, names: ['Ali', 'Computer'] as [string, string] };
    side().playSolo('cricket', 'match', s);
    expect(side().solo?.settings).toEqual(s);
  });
  it('keeps the name of a friend with what he said, also when he has left', () => {
    welcome();
    note(2, { k: 'chat', n: 1, text: 'Bye' });
    hear({ t: 'gone', id: 'p2', why: 'left' });
    expect(side().chat).toMatchObject([
      { from: 'p2', name: 'p2', text: 'Bye' },
    ]);
  });
  it('says everything again also when it is fetched in the middle of a room', async () => {
    vi.resetModules();
    const { useRoomStore: room } = await import('./store');
    const { useAppStore: app } = await import('../state/app-store');
    app.setState({ profile: useAppStore.getState().profile });
    room.getState().join('KAAAA', 'Ali');
    vi.advanceTimersByTime(1);
    welcome();
    const { useSideStore: late } = await import('./side');
    late.getState().playSolo('cricket', 'match');
    const before = notes('solo').length;
    vi.advanceTimersByTime(6000);
    expect(notes('solo').length).toBeGreaterThan(before);
    room.getState().leave();
  });
  it('forgets who looks on when nothing is heard of him', () => {
    welcome();
    side().playSolo('cricket', 'match');
    const { id } = side().solo!.match;
    for (let i = 0; i < 4; i += 1) {
      note(2, { k: 'view', id });
      vi.advanceTimersByTime(2500);
    }
    expect(side().viewers).toEqual(['p2']);
    vi.advanceTimersByTime(HOLD_ON_MS + 5000);
    expect(side().viewers).toEqual([]);
  });
  it('who stops watching is not counted any more, and is new when he comes back', () => {
    welcome();
    side().playSolo('cricket', 'match');
    const { id } = side().solo!.match;
    note(2, { k: 'view', id });
    note(3, { k: 'view', id });
    note(2, { k: 'view', id: 0 });
    expect(side().viewers).toEqual(['p3']);
    hear({ t: 'gone', id: 'p3', why: 'left' });
    expect(side().viewers).toEqual([]);
    side().endSolo();

    const solo = match(-5, 'p2', 'p2');
    note(2, { k: 'solo', match: solo, s: firstSettings('cricket') });
    side().watch('p2');
    side().stopWatching();
    expect(notes('view').at(-1)).toEqual({ k: 'view', id: 0 });
  });
  it('who plays alone tells it and knows who looks on; a match of the room ends it', () => {
    welcome();
    side().playSolo('cricket', 'match');
    const { id } = side().solo!.match;
    expect(notes('solo').at(-1)).toMatchObject({ match: { id } });
    note(2, { k: 'view', id });
    note(3, { k: 'view', id: 99 });
    expect(side().viewers).toEqual(['p2']);
    hear({ t: 'match', match: match(4, 'p1', 'p2') });
    expect(side().solo).toBeUndefined();
    expect(side().viewers).toEqual([]);
  });
});
