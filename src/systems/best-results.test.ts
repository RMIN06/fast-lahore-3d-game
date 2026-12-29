import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { noteFinished, noteResult, resultValue } from './best-results';
import { keepAside } from './keep';
import type { SaveStorage } from './save';

const KEY = 'fast-lahore.keep.sport-best.v1';
const memory = (): SaveStorage => {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  };
};
let page: SaveStorage;
beforeEach(() => {
  page = memory();
  vi.stubGlobal('localStorage', page);
});
afterEach(() => void vi.unstubAllGlobals());

const win = (you: number, them: number) => ({ you, them });
const bat = (runs: number, balls: number, theirs = 0, won = 1) => ({
  runs,
  wickets: 0,
  balls,
  theirs,
  won,
});

test('games against somebody count by how far ahead you were, wins only', () => {
  for (const [game, mode] of [
    ['futsal', '3v3'],
    ['futsal', 'penalties'],
    ['badminton', 'quick'],
    ['tabletennis', 'game'],
    ['basketball', 'duel'],
  ] as const) {
    expect(resultValue(game, mode, win(7, 3))).toEqual({
      value: 4,
      text: '7–3',
    });
    expect(resultValue(game, mode, win(3, 7))).toBeUndefined();
    expect(resultValue(game, mode, win(2, 2))).toBeUndefined();
  }
});

test('basketball alone counts what went in, and says out of how many', () => {
  const score = { made: 7, attempts: 10, points: 9 };
  expect(resultValue('basketball', 'freethrows', score)).toEqual({
    value: 7,
    text: '7 of 10',
  });
  expect(resultValue('basketball', 'shootout', score)).toEqual({
    value: 9,
    text: '9 points',
  });
  const none = { made: 0, attempts: 10, points: 0 };
  expect(resultValue('basketball', 'freethrows', none)).toBeUndefined();
  expect(resultValue('basketball', 'shootout', none)).toBeUndefined();
});

test('cricket counts runs with the bat, and runs given where you only bowl', () => {
  for (const mode of ['batting', 'match'])
    expect(resultValue('cricket', mode, bat(34, 12))).toEqual({
      value: 34,
      text: '34 runs from 12 balls',
    });
  expect(resultValue('cricket', 'match', bat(1, 1, 9, 0))?.text).toBe(
    '1 run from 1 ball',
  );
  expect(resultValue('cricket', 'batting', bat(0, 3))).toBeUndefined();
  const few = resultValue('cricket', 'bowling', bat(0, 0, 8))!,
    many = resultValue('cricket', 'bowling', bat(0, 0, 14))!;
  expect(few.text).toBe('won with 8 runs given');
  expect(few.value).toBeGreaterThan(many.value);
  expect(resultValue('cricket', 'bowling', bat(0, 0, 8, 0))).toBeUndefined();
});

test('other games, and scores that are missing or broken, are not kept', () => {
  expect(resultValue('chess', 'easy', win(1, 0))).toBeUndefined();
  expect(resultValue('futsal', '3v3', {})).toBeUndefined();
  expect(resultValue('futsal', '3v3', win(NaN, 1))).toBeUndefined();
  expect(resultValue('cricket', 'batting', { runs: 5 })).toBeUndefined();
  expect(resultValue('cricket', 'bowling', {})).toBeUndefined();
});

test('first, better, equal, worse and lost, each game and mode for itself', () => {
  const note = (you: number, them: number, mode = '3v3') =>
    noteResult('futsal', mode, win(you, them));
  expect(note(1, 4)).toBeUndefined();
  expect(note(3, 1)).toEqual({ best: { value: 2, text: '3–1' }, isNew: true });
  expect(note(7, 3)).toEqual({ best: { value: 4, text: '7–3' }, isNew: true });
  const kept = { best: { value: 4, text: '7–3' }, isNew: false };
  expect(note(4, 0)).toEqual(kept);
  expect(note(2, 1)).toEqual(kept);
  expect(note(0, 9)).toEqual(kept);
  expect(note(1, 0, '5v5')?.isNew).toBe(true);
  expect(note(0, 1)).toEqual(kept);
});

test('damaged records are dropped', () => {
  for (const text of ['{', '[]', '{"futsal:3v3":{"value":"9","text":1}}']) {
    page.setItem(KEY, text);
    expect(noteResult('futsal', '3v3', win(0, 1))).toBeUndefined();
    expect(noteResult('futsal', '3v3', win(1, 0))?.isNew).toBe(true);
  }
});

test('a browser that keeps nothing never says "New best!"', () => {
  noteResult('futsal', '3v3', win(3, 1));
  page.setItem = () => {
    throw new Error('full');
  };
  expect(noteResult('futsal', '3v3', win(9, 1))).toBeUndefined();
  expect(noteResult('futsal', '3v3', win(2, 1))?.best.text).toBe('3–1');
  vi.stubGlobal('localStorage', undefined);
  expect(noteResult('futsal', '3v3', win(9, 1))).toBeUndefined();
});

test('a futsal match that penalties decided is no win by goals', () => {
  // Its score is then the one of the penalties.
  const penalties = {
    summary: '1–1 after the golden goal. You won the shootout 4–1',
    score: win(4, 1),
  };
  expect(noteFinished('futsal', '3v3', penalties)).toBeUndefined();
  const played = { summary: 'You won 2–1', score: win(2, 1) };
  expect(noteFinished('futsal', '3v3', played)?.isNew).toBe(true);
  expect(noteFinished('futsal', '3v3', penalties)).toEqual({
    best: { value: 1, text: '2–1' },
    isNew: false,
  });
});

test('a game with friends changes nothing that is kept', () => {
  noteResult('futsal', '3v3', win(3, 1));
  const before = page.getItem(KEY);
  const back = keepAside();
  noteResult('futsal', '3v3', win(9, 0));
  back();
  expect(page.getItem(KEY)).toBe(before);
});

test('class games: what counts, and what is not worth keeping', () => {
  const paper = { hits: 3, all: 5, left: 4, out: 0 };
  expect(resultValue('paperthrow', 'round', paper)).toEqual({
    value: 304,
    text: '3 of 5 hit, 4 sheets left',
  });
  expect(
    resultValue('paperthrow', 'round', { ...paper, out: 1 }),
  ).toBeUndefined();
  expect(
    resultValue('paperthrow', 'round', { ...paper, hits: 0 }),
  ).toBeUndefined();
  expect(resultValue('quiz', 'surprise', { correct: 8, total: 10 })?.text).toBe(
    '8 of 10 right',
  );
  expect(resultValue('labdebug', 'lab', { fixed: 1 })?.text).toBe(
    '1 program running',
  );
  const books = { found: 3, total: 3, secondsLeft: 41 };
  expect(resultValue('bookhunt', 'timed', books)).toEqual({
    value: 3041,
    text: 'all 3 books, 41 s to spare',
  });
  expect(
    resultValue('bookhunt', 'timed', { ...books, found: 0 }),
  ).toBeUndefined();
  expect(
    resultValue('presentation', 'talk', { stars: 3, mistakes: 0 })!.value,
  ).toBeGreaterThan(
    resultValue('presentation', 'talk', { stars: 2, mistakes: 1 })!.value,
  );
  expect(
    resultValue('presentation', 'talk', { stars: 0, mistakes: 4 }),
  ).toBeUndefined();
  expect(
    resultValue('attendance', 'arrows', { stars: 1, spare: 0 })?.text,
  ).toBe('late, but present');
  expect(
    resultValue('attendance', 'arrows', { stars: 0, spare: 0 }),
  ).toBeUndefined();
  const counter = { rupees: 900, served: 22 };
  expect(resultValue('chairush', 'friday', counter)?.text).toBe(
    'Rs 900, 22 served',
  );
  expect(resultValue('chairush', 'calm', counter)).toBeUndefined();
});
