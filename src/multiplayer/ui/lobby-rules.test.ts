import { describe, expect, it } from 'vitest';
import type { SharedGame } from '../contract';
import type { Match, Offer, Peer } from '../protocol';
import {
  advice,
  doingOf,
  escStops,
  goOf,
  hurry,
  inside,
  listed,
  MODE,
  offerLine,
  rowsFor,
  teamsLine,
  toWatch,
  viewersLine,
  waitsFor,
} from './lobby-rules';
import { CHAT_KEY, isFree, LINE_MS, linesShown, typingKey } from './talk-rules';

const peer = (id: string, away = false) => ({ id, name: id, away }) as Peer;
const offer = (
  joined: string[],
  declined: string[] = [],
  sides: Offer['sides'] = 'two',
) => ({ joined, declined, sides });

describe('who does what', () => {
  it('a no counts first, then the film, then Ready', () => {
    const o = offer(['p1', 'p2'], ['p3']);
    const films = { p2: true, p3: true };
    expect(['p1', 'p2', 'p3', 'p4'].map((id) => doingOf(id, o, films))).toEqual(
      ['ready', 'film', 'no', 'choosing'],
    );
  });
  it('waits for those who choose or look at the film, not for lost ones', () => {
    const peers = ['p2', 'p3', 'p4'].map((id) => peer(id));
    const o = offer(['p1', 'p2', 'p3'], ['p4']);
    const all = [...peers, peer('p5', true), peer('p6')];
    expect(waitsFor(o, all, { p3: true }).map((p) => p.id)).toEqual([
      'p3',
      'p6',
    ]);
  });
  it('names them in one sentence', () => {
    expect(listed([])).toBe('');
    expect(listed(['Ali'])).toBe('Ali');
    expect(listed(['Ali', 'Sara', 'Omar'])).toBe('Ali, Sara and Omar');
  });
});

describe('the big button', () => {
  const go = (
    leads: boolean,
    o: ReturnType<typeof offer>,
    waits: string[] = [],
  ) =>
    goOf({ leads, leader: 'Ali', offer: o, you: leads ? 'p1' : 'p2', waits });
  it('of the leader needs one more, but not everybody', () => {
    expect(go(true, offer(['p1']), ['Sara'])).toEqual({
      label: 'Start',
      note: 'Waiting for Sara',
    });
    expect(go(true, offer(['p1', 'p2']), ['Sara'])).toMatchObject({
      label: 'Start now',
      does: 'begin',
    });
    expect(go(true, offer(['p1', 'p2']))).toMatchObject({
      label: 'Start',
      does: 'begin',
    });
  });
  it('of a friend says Ready once', () => {
    expect(go(false, offer(['p1']))).toMatchObject({ does: 'ready' });
    const ready = go(false, offer(['p1', 'p2']));
    expect(ready.does).toBeUndefined();
    expect(ready.note).toBe('Ali starts the game.');
  });
  it('of a friend who became leader says Ready first, also after a no', () => {
    for (const o of [offer(['p3']), offer(['p3', 'p4'], ['p1'])]) {
      const now = go(true, o, ['Omar']);
      expect(now).toMatchObject({ label: 'Ready', does: 'ready' });
      expect(now.note).toContain('You are the leader now');
    }
    expect(go(true, offer(['p3', 'p1']))).toMatchObject({ does: 'begin' });
  });
  it('tells the time only at the end', () => {
    expect(hurry(90_000)).toBe('');
    expect(hurry(12_300)).toContain('13 s');
    expect(hurry(-5)).toContain('0 s');
  });
});

describe('the line at the edge', () => {
  const line = (
    o: ReturnType<typeof offer>,
    more: Partial<Parameters<typeof offerLine>[0]> = {},
  ) =>
    offerLine({
      title: 'Cricket',
      leads: false,
      leader: 'Ali',
      offer: o,
      you: 'p2',
      waits: [],
      playing: false,
      watching: false,
      ...more,
    });
  it('asks once, says in a game of your own that it ends, and is gone after a no', () => {
    expect(line(offer(['p1']))).toEqual({
      text: 'Ali starts Cricket',
      yes: 'Join',
      no: 'Not now',
    });
    expect(line(offer(['p1']), { playing: true })).toEqual({
      text: 'Ali starts Cricket',
      yes: 'Join (your game ends)',
    });
    expect(line(offer(['p1']), { playing: true, watching: true })).toEqual({
      text: 'Ali starts Cricket',
      yes: 'Join',
    });
    expect(line(offer(['p1'], ['p2']))).toBeUndefined();
  });
  it('never tells a new leader his own name, and finds him also after his no', () => {
    const leads = { leads: true, leader: 'Bilal' };
    const said = {
      text: 'Cricket: you are the leader now',
      yes: 'Start screen',
      no: 'Call it off',
    };
    expect(line(offer(['p3']), leads)).toEqual(said);
    expect(line(offer(['p3'], ['p2']), leads)).toEqual(said);
    expect(line(offer(['p3']), { ...leads, playing: true })).toEqual({
      text: said.text,
      yes: 'Start screen (your game ends)',
    });
  });
  it('says who is waited for while one walks about', () => {
    expect(line(offer(['p1', 'p2']), { waits: ['Sara'] })?.text).toBe(
      'Cricket: waiting for Sara',
    );
    expect(line(offer(['p1', 'p2']))?.text).toBe('Cricket: Ali starts it');
    expect(line(offer(['p2']), { leads: true })?.text).toBe(
      'Cricket: everybody is ready',
    );
  });
});

const game: SharedGame = {
  id: 'cricket',
  modes: ['match', 'quick'],
  sides: 'two',
  setup: [
    {
      id: 'camera',
      label: 'Camera',
      options: ['A', 'B'],
      first: 0,
      mine: true,
    },
    { id: 'overs', label: 'Overs', options: ['2', '5', '10'], first: 0 },
  ],
  start: () => {
    throw new Error('not here');
  },
};
const rows = (
  leads: boolean,
  settings?: { rows: Record<string, number>; names: [string, string] },
  own = {},
) =>
  rowsFor({
    game,
    mode: 'quick',
    modeLabel: (m) => m,
    settings,
    own,
    leads,
  });

describe('the rows', () => {
  it('has the way to play first and the own rows last', () => {
    expect(rows(true).map((r) => [r.id, r.at, r.locked])).toEqual([
      [MODE, 1, false],
      ['overs', 0, false],
      ['camera', 0, false],
    ]);
    expect(rows(false).map((r) => r.locked)).toEqual([true, true, false]);
  });
  it('shows what the leader chose and what you chose, never an option that is not there', () => {
    const names: [string, string] = ['A', 'B'];
    const own = { 'cricket camera': 1 };
    const seen = rows(false, { rows: { overs: 2 }, names }, own);
    expect(seen.map((r) => r.at)).toEqual([1, 2, 1]);
    expect(rows(false, { rows: { overs: 9 }, names })[1]!.at).toBe(0);
  });
  it('advises 5 overs to eight players who have fewer', () => {
    expect(advice('cricket', rows(true), 7)).toBe('');
    expect(advice('futsal', rows(true), 8)).toBe('');
    expect(advice('cricket', rows(true), 8)).toContain('5 overs');
    const five = rows(true, { rows: { overs: 1 }, names: ['A', 'B'] });
    expect(advice('cricket', five, 8)).toBe('');
  });
});

const match = (a: Match['teams'][0], b: Match['teams'][0]): Match => ({
  id: 1,
  game: 'cricket',
  mode: 'match',
  sides: 'two',
  seed: 1,
  teams: [a, b],
  captains: [null, null],
  host: 'p1',
});
const nameOf = (id: string) => (id === 'p1' ? 'You' : `N${id}`);

describe('the match', () => {
  const m = match([{ id: 'p1' }, { id: 'p2' }], [{ id: 'p3' }, { bot: 1 }]);
  it('names both teams in one line, also on the second court', () => {
    expect(teamsLine(m, 'p1', ['CS', 'EE'], nameOf)).toBe(
      'CS: You and Np2 · EE: Np3 and computer',
    );
    const two: Match = { ...m, second: [[{ id: 'p5' }], [{ bot: 1 }]] };
    expect(teamsLine(two, 'p5', ['CS', 'EE'], nameOf)).toBe(
      'Court 2 · CS: Np5 · EE: computer',
    );
    expect(teamsLine(m, 'p9', ['CS', 'EE'], nameOf)).toBe('');
    expect(teamsLine({ ...m, sides: 'each' }, 'p1', ['A', 'B'], nameOf)).toBe(
      '',
    );
  });
  it('can be watched by those who are not in it', () => {
    const watch = (you: string) =>
      toWatch({
        you,
        match: m,
        solos: { p7: { match: m } },
        nameOf,
        titleOf: () => 'Table tennis',
      });
    expect(watch('p9')).toEqual([
      { whom: 'room', text: 'Watch the table tennis game' },
      { whom: 'p7', text: 'Watch Np7’s table tennis game' },
    ]);
    expect(watch('p1').map((w) => w.whom)).toEqual(['p7']);
    for (const game of ['afterdark', 'bombfblock', 'fogfriend'])
      expect(
        toWatch({
          you: 'p9',
          match: { ...m, game },
          solos: { p7: { match: { ...m, game } } },
          nameOf,
          titleOf: () => 'x',
        }),
      ).toEqual([]);
    expect(inside('Bomb F Block')).toBe('Bomb F Block');
    expect(inside('Final-year project demo')).toBe('Final-year project demo');
    expect([0, 1, 2].map(viewersLine)).toEqual([
      '',
      '1 friend watches',
      '2 friends watch',
    ]);
  });
});

it('Esc closes what lies over the game first, and only then stops watching', () => {
  // The friends' own screens, the menus and the phone, the start screen, a tutorial.
  expect(escStops([undefined, null, false, undefined])).toBe(true);
  expect(escStops(['panel', null, false, undefined])).toBe(false);
  expect(escStops([undefined, 'phone', false, undefined])).toBe(false);
  expect(escStops([undefined, 'pause', false, undefined])).toBe(false);
  expect(escStops([undefined, null, true, undefined])).toBe(false);
  expect(escStops([undefined, null, false, 'cricket'])).toBe(false);
});

describe('the talk', () => {
  const said = (from: string, at: number) => ({
    key: `${from}${at}`,
    from,
    name: from,
    text: 'x',
    at,
  });
  const chat = [
    said('p2', 0),
    ...[1, 2, 3, 4, 5].map((i) => said('p3', 5000 + i)),
  ];
  it('shows the last lines for some seconds, all while it is open, none of a muted friend', () => {
    expect(linesShown(chat, {}, 6000, false)).toHaveLength(4);
    expect(linesShown(chat, {}, 5003 + LINE_MS, false)).toHaveLength(2);
    expect(linesShown(chat, {}, 99_999, false)).toHaveLength(0);
    expect(linesShown(chat, {}, 99_999, true)).toHaveLength(6);
    expect(linesShown(chat, { p3: true }, 6000, true)).toHaveLength(1);
  });
  it('gives its key back to a game that needs it', () => {
    expect(isFree(CHAT_KEY, undefined)).toBe(true);
    expect(isFree(CHAT_KEY, 'cricket')).toBe(true);
    expect(isFree(CHAT_KEY, 'chairush')).toBe(false);
    expect(isFree('KeyO', 'chess')).toBe(false);
  });
  it('sends with Enter, but not in the middle of a composed letter', () => {
    const key = (code: string, isComposing = false) =>
      typingKey({ code, isComposing });
    expect(key('Enter')).toBe('send');
    expect(key('Enter', true)).toBeUndefined();
    expect(key('Escape')).toBe('close');
    expect(key('KeyW')).toBeUndefined();
  });
});
