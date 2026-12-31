import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useAppStore } from '../state/app-store';
import { DEFAULT_AVATAR } from '../systems/save';
import {
  ended,
  keptFor,
  mayComeIn,
  onceMore,
  rearrange,
  regroup,
  teamsWith,
  useAgainStore,
} from './again';
import type { Match } from './protocol';
import { useRoomStore } from './store';

class FakeSocket {
  static OPEN = 1;
  static now: FakeSocket;
  readyState = 1;
  bufferedAmount = 0;
  sent: Record<string, unknown>[] = [];
  onopen?: () => void;
  onmessage?: (e: { data: unknown }) => void;
  constructor() {
    FakeSocket.now = this;
    setTimeout(() => this.onopen?.());
  }
  send = (data: string | Uint8Array) =>
    void (typeof data === 'string' && this.sent.push(JSON.parse(data)));
  close = () => undefined;
}
const hear = (m: unknown) =>
  FakeSocket.now.onmessage!({ data: JSON.stringify(m) });
const sent = (t: string) => FakeSocket.now.sent.filter((m) => m.t === t);
const kinds = () =>
  FakeSocket.now.sent
    .map((m) => m.t)
    .filter((t) =>
      ['done', 'offer', 'teams', 'begin', 'answer'].includes(`${t}`),
    );
const room = () => useRoomStore.getState();
const again = () => useAgainStore.getState();

const match = (id: number, b: Match['teams'][1] = [{ id: 'p2' }]): Match => ({
  id,
  game: 'futsal',
  mode: 'quick',
  sides: 'two',
  seed: 5,
  teams: [[{ id: 'p1' }], b],
  captains: ['p1', 'p2'],
  host: 'p1',
});
const peer = (id: string) => ({
  id,
  name: id,
  look: DEFAULT_AVATAR,
  away: false,
});
const enter = (you: string, on?: Match) =>
  hear({
    t: 'welcome',
    you,
    code: 'KAAAA',
    size: 5,
    token: 'x',
    leader: 'p1',
    peers: ['p1', 'p2', 'p3'].filter((id) => id !== you).map(peer),
    match: on,
  });
const offer = (joined: string[], teams: Match['teams']) =>
  hear({
    t: 'offer',
    offer: {
      id: 2,
      game: 'futsal',
      mode: 'quick',
      sides: 'two',
      joined,
      declined: [],
      most: 5,
      teams,
      captains: ['p1', 'p2'],
      left: 40_000,
    },
  });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('document', { hidden: false });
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

const all: Match['teams'] = [[{ id: 'p1' }], [{ id: 'p2' }]];
const withThird: Match['teams'] = [
  [{ id: 'p1' }, { id: 'p3' }],
  [{ id: 'p2' }, { bot: 1 }],
];

test('newcomers go to the smaller team, and nobody into a full one', () => {
  expect(teamsWith({ teams: all }, ['p3', 'p4'], 5)).toEqual([
    ['p1', 'p3'],
    ['p2', 'p4'],
  ]);
  // A player of the computer makes room.
  const m = {
    teams: [
      [{ id: 'p1' }, { id: 'p5' }],
      [{ id: 'p2' }, { bot: 1 }],
    ],
  };
  expect(teamsWith(m as Match, ['p3'], 2)).toEqual([
    ['p1', 'p5'],
    ['p2', 'p3'],
  ]);
  expect(teamsWith(m as Match, ['p3', 'p4'], 2)).toBeUndefined();
});

test('a friend comes in: end, offer, teams and start by themselves, with the score', () => {
  const old = match(1);
  enter('p1', old);
  const kept = { seed: 5, state: { score: [2, 1] } };
  regroup(old, ['p3'], kept);
  expect(again().on).toBe(true);
  expect(kinds()).toEqual(['done']);
  hear({ t: 'match' });
  expect(kinds()).toEqual(['done', 'offer']);
  offer(['p1'], [[{ id: 'p1' }], [{ bot: 1 }]]);
  expect(sent('teams')[0]).toMatchObject({ teams: [['p1', 'p3'], ['p2']] });
  offer(['p1', 'p2'], all);
  expect(sent('begin')).toHaveLength(0);
  offer(['p1', 'p2', 'p3'], withThird);
  expect(sent('begin')).toHaveLength(1);
  hear({ t: 'match', match: { ...match(2), teams: withThird } });
  expect(keptFor(2)).toEqual(kept);
  expect(keptFor(1)).toBeUndefined();
  expect(again().on).toBe(false);
});

test('somebody with an old page does not say yes: it is an offer like any other', () => {
  const old = match(1);
  enter('p1', old);
  regroup(old, ['p3'], { seed: 5, state: {} });
  hear({ t: 'match' });
  offer(['p1'], all);
  offer(['p1', 'p3'], all);
  vi.advanceTimersByTime(8000);
  expect(sent('begin')).toHaveLength(0);
  expect(again().on).toBe(false);
  // He says yes later, and the leader starts: a new match from the beginning.
  hear({ t: 'match', match: match(2) });
  expect(keptFor(2)).toBeUndefined();
});

test('one more match only when all who are still here want it', () => {
  enter('p1', match(1));
  ended(match(1));
  hear({ t: 'match' });
  onceMore();
  expect(kinds()).toEqual([]);
  useAgainStore.setState({ more: ['p2'] });
  onceMore();
  expect(kinds()).toEqual(['offer']);
});

test('who watches may come in as long as there is a place', () => {
  enter('p3', match(1));
  expect(mayComeIn()).toBe(true);
  hear({ t: 'match', match: { ...match(1), game: 'basketball' } });
  expect(mayComeIn()).toBe(false);
});

test('once more also in games where nobody can come in, and where all play for themselves', () => {
  const quiz: Match = {
    ...match(1),
    game: 'quiz',
    mode: 'quick',
    sides: 'each',
    teams: [[{ id: 'p1' }, { id: 'p2' }], []],
    captains: [null, null],
  };
  enter('p1', quiz);
  ended(quiz);
  hear({ t: 'match' });
  useAgainStore.setState({ more: ['p2'] });
  onceMore();
  expect(sent('offer')[0]).toMatchObject({ game: 'quiz', sides: 'each' });
  const says = (joined: string[]) =>
    hear({
      t: 'offer',
      offer: {
        id: 2,
        game: 'quiz',
        mode: 'quick',
        sides: 'each',
        joined,
        declined: [],
        most: 8,
        teams: [[], []],
        captains: [null, null],
        left: 40_000,
      },
    });
  says(['p1']);
  expect(sent('begin')).toHaveLength(0);
  // The third friend was not in it: nobody waits for him.
  says(['p1', 'p2']);
  expect(sent('begin')).toHaveLength(1);
  expect(sent('teams')).toHaveLength(0);
  hear({ t: 'match', match: { ...quiz, id: 2 } });
  expect(again().on).toBe(false);
});

test('two courts: no key for one more match, the others may still play', () => {
  const two = { ...match(1), second: match(1).teams } as Match;
  enter('p1', two);
  ended(two);
  hear({ t: 'match' });
  useAgainStore.setState({ more: ['p2'] });
  onceMore();
  expect(kinds()).toEqual([]);
});

test('the leader changes the teams between two matches, and all want one more', () => {
  const three: Match = { ...match(1), teams: withThird };
  enter('p1', three);
  ended(three);
  hear({ t: 'match' });
  rearrange([['p1'], ['p3', 'p2']]);
  expect(again().teams).toEqual([['p1'], ['p3', 'p2']]);
  // Moving alone begins nothing.
  expect(kinds()).toEqual([]);
  useAgainStore.setState({ more: ['p2', 'p3'] });
  onceMore();
  expect(kinds()).toEqual(['offer']);
  offer(['p1'], [[{ id: 'p1' }], [{ bot: 1 }]]);
  expect(sent('teams')[0]).toMatchObject({
    teams: [['p1'], ['p3', 'p2']],
    captains: ['p1', 'p3'],
  });
  const changed: Match['teams'] = [
    [{ id: 'p1' }, { bot: 1 }],
    [{ id: 'p3' }, { id: 'p2' }],
  ];
  // The server has put the last one who said yes into the smaller team.
  offer(
    ['p1', 'p2', 'p3'],
    [
      [{ id: 'p1' }, { id: 'p2' }],
      [{ id: 'p3' }, { bot: 1 }],
    ],
  );
  expect(sent('begin')).toHaveLength(0);
  expect(sent('teams')).toHaveLength(2);
  offer(['p1', 'p2', 'p3'], changed);
  expect(sent('begin')).toHaveLength(1);
});

test('only the leader moves people', () => {
  enter('p2', match(1));
  ended(match(1));
  rearrange([['p2'], ['p1']]);
  expect(again().teams).toBeUndefined();
});
