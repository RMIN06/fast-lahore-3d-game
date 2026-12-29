import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAppStore } from '../state/app-store';
import { DEFAULT_AVATAR } from '../systems/save';
import type { Match } from './protocol';
import { useRoomStore } from './store';

class FakeSocket {
  static OPEN = 1;
  static now: FakeSocket;
  readyState = 1;
  bufferedAmount = 0;
  sent: { t: string; match?: number }[] = [];
  onopen?: () => void;
  onclose?: (e: { reason: string }) => void;
  onmessage?: (e: { data: unknown }) => void;
  constructor() {
    FakeSocket.now = this;
    setTimeout(() => this.onopen?.());
  }
  notes: Uint8Array[] = [];
  send = (data: string | Uint8Array) =>
    typeof data === 'string'
      ? this.sent.push(JSON.parse(data))
      : this.notes.push(data);
  close = () => undefined;
}
const hear = (m: unknown) =>
  FakeSocket.now.onmessage!({ data: JSON.stringify(m) });
const sent = (t: string) => FakeSocket.now.sent.filter((m) => m.t === t);

const match = (id: number, host = 'p2', first = 'p1'): Match => ({
  id,
  game: 'cricket',
  mode: 'quick',
  sides: 'two',
  seed: 1,
  teams: [[{ id: first }], [{ id: 'p2' }]],
  captains: [first, 'p2'],
  host,
});
const welcome = (on?: Match) =>
  hear({
    t: 'welcome',
    you: 'p1',
    code: 'KAAAA',
    size: 5,
    token: 'x',
    leader: 'p2',
    peers: [],
    match: on,
  });
const room = () => useRoomStore.getState();
const lose = () => {
  FakeSocket.now.onclose!({ reason: '' });
  vi.advanceTimersByTime(600);
};
const page = { hidden: false };

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('document', page);
  page.hidden = false;
  useAppStore.setState({
    profile: { rollNumber: 'x', departmentId: 'cs', avatar: DEFAULT_AVATAR },
  });
  room().create(5, 'Ali');
  vi.advanceTimersByTime(1);
});
afterEach(() => {
  room().leave();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('out of a match', () => {
  it('says it again when the line was lost', () => {
    welcome(match(1));
    FakeSocket.now.onclose!({ reason: '' });
    room().quitMatch();
    vi.advanceTimersByTime(600);
    welcome(match(1));
    expect(sent('quit')).toEqual([{ t: 'quit', match: 1 }]);
    // The server knows it now; the next match is another one.
    hear({ t: 'match', match: match(1, 'p2', 'p3') });
    hear({ t: 'match', match: match(2) });
    vi.advanceTimersByTime(20_000);
    expect(sent('quit')).toHaveLength(1);
  });
  it('the same for the host who ends it, also when he is host no more', () => {
    welcome(match(1, 'p1'));
    FakeSocket.now.onclose!({ reason: '' });
    room().endMatch();
    vi.advanceTimersByTime(600);
    welcome(match(1, 'p1'));
    expect(sent('done')).toHaveLength(1);
    lose();
    welcome(match(1, 'p2'));
    expect(sent('done')).toHaveLength(0);
    expect(sent('quit')).toHaveLength(1);
  });
  it('a tab that is hidden for long leaves the match to the others', () => {
    welcome(match(1));
    page.hidden = true;
    vi.advanceTimersByTime(50_000);
    expect(sent('quit')).toHaveLength(0);
    vi.advanceTimersByTime(20_000);
    expect(sent('quit').length).toBeGreaterThan(0);
    expect(room().problem).toMatch(/away/);
    expect(room().status).toBe('in');
  });
  it('a host who is there gives signs of life, others do not', () => {
    welcome(match(1));
    vi.advanceTimersByTime(20_000);
    expect(sent('here')).toHaveLength(0);
    hear({ t: 'match', match: match(1, 'p1') });
    vi.advanceTimersByTime(20_000);
    expect(sent('here')).toHaveLength(5);
    page.hidden = true;
    vi.advanceTimersByTime(20_000);
    expect(sent('here')).toHaveLength(5);
  });
});
