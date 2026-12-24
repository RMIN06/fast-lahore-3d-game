import { beforeEach, expect, test, vi } from 'vitest';
import { useAppStore } from '../state/app-store';
import { extras, useExtrasStore } from '../state/extras-store';
import { CASES, ITEMS, STORY } from './data';
import { contradictions } from './detective';
import { helperLine } from './helpers';
import { codeOf, HINT_AFTER } from './hunt';
import { positionOf } from './spots';
import {
  firstTab,
  huntById,
  messages,
  targetNow,
  today,
  TRIES,
  useMysteryStore,
} from './store';

const s = () => useMysteryStore.getState();

beforeEach(() => {
  useMysteryStore.setState({
    told: false,
    hunt: undefined,
    won: {},
    items: [],
    cases: {},
    caseId: undefined,
    diary: [],
    view: undefined,
    prize: undefined,
    last: undefined,
    knocks: 0,
  });
  useAppStore.setState({ overlay: null });
  useExtrasStore.setState({ circles: [], messages: [] });
});

test('a whole hunt: four clues, the right code only, and a badge', () => {
  s().start('story');
  const hunt = huntById('story')!;
  for (let i = 0; i < 4; i += 1) {
    expect(targetNow(s().hunt)).toMatchObject({
      id: hunt.steps[i]!.clue,
      box: false,
    });
    expect(s().tryCode(codeOf(hunt))).toBe(false);
    s().solve();
    expect(s().view).toMatchObject({
      kind: 'found',
      digit: hunt.steps[i]!.digit,
      last: i === 3,
    });
    expect(useAppStore.getState().overlay).toBe('mystery');
    s().close();
  }
  expect(targetNow(s().hunt)).toMatchObject({ id: hunt.box, box: true });
  // The last area is on the map, and the box is inside but not in the middle.
  const [c] = useExtrasStore.getState().circles;
  const [x, , z] = positionOf(hunt.box);
  const off = Math.hypot(c!.x - x, c!.z - z);
  expect(off).toBeLessThan(c!.r);
  expect(off).toBeGreaterThan(2);
  expect(s().tryCode('9999')).toBe(false);
  expect(s().tryCode(codeOf(hunt))).toBe(true);
  expect(s().hunt).toBeUndefined();
  expect(s().won.story).toMatchObject({ badge: 'gold' });
  expect(useExtrasStore.getState().circles).toEqual([]);
  // Esc closes the box while its lid opens: the prize comes all the same, once.
  useAppStore.setState({ overlay: null });
  s().showPrize();
  expect(useAppStore.getState().overlay).toBe('mystery');
  expect(s().view).toMatchObject({ kind: 'prize', badge: 'gold' });
  s().close();
  s().showPrize();
  expect(useAppStore.getState().overlay).toBeNull();
});

test('the app opens on what was done last', () => {
  s().openCase(CASES[0]!.id);
  expect(firstTab()).toBe('Cases');
  s().start('story');
  expect(firstTab()).toBe('Hunt');
  const hunt = huntById('story')!;
  for (let i = 0; i < 4; i += 1) s().solve();
  expect(s().tryCode(codeOf(hunt))).toBe(true);
  // The case is still open, but the hunt was the last thing.
  expect(s().caseId).toBe(CASES[0]!.id);
  expect(firstTab()).toBe('Hunt');
  // After the game was opened again nobody knows: the open case is on the table.
  useMysteryStore.setState({ last: undefined });
  expect(firstTab()).toBe('Cases');
});

test('the third hint draws the circle; hints cost the gold badge', () => {
  s().start(`daily:${today()}`);
  s().hint();
  expect(s().hunt!.hints).toBe(0);
  s().tick(HINT_AFTER[2]);
  s().hint();
  s().hint();
  expect(useExtrasStore.getState().circles).toHaveLength(0);
  s().hint();
  expect(useExtrasStore.getState().circles).toHaveLength(1);
  expect(s().hunt!.used).toBe(3);
  s().giveUp();
  expect(s().hunt).toBeUndefined();
  expect(s().won).toEqual({});
  expect(useExtrasStore.getState().circles).toHaveLength(0);
});

test('one hunt at a time; three knocks solve a hollow place', () => {
  s().start('story');
  s().start(`daily:${today()}`);
  expect(s().hunt!.id).toBe('story');
  s().knock();
  s().knock();
  expect(s().hunt!.step).toBe(0);
  s().knock();
  expect(s().hunt!.step).toBe(1);
});

test('all twenty things bring the last message', () => {
  s().tell();
  messages();
  expect(useExtrasStore.getState().messages).toHaveLength(1);
  for (const item of ITEMS) s().find(item.id);
  s().find(ITEMS[0]!.id);
  expect(s().items).toHaveLength(20);
  expect(useExtrasStore.getState().messages[0]!.text).toBe(STORY.final.message);
});

test('a case: notes, wrong tries, and the right pair', () => {
  const c = CASES[0]!;
  s().openCase(c.id);
  expect(useExtrasStore.getState().circles).toHaveLength(
    c.facts.length + c.suspects.length,
  );
  s().note(c.suspects[0]!.says[0]!.id);
  s().note(c.suspects[0]!.says[0]!.id);
  expect(s().cases[c.id]!.notes).toHaveLength(1);
  const [a, b] = contradictions(c)[0]!;
  const innocent = c.suspects.find((p) => p.id !== c.culprit)!.id;
  expect(s().accuse(innocent, [a.id, b.id])).toBe('wrong-person');
  expect(s().cases[c.id]!.tries).toBe(1);
  expect(s().accuse(c.culprit, [a.id, b.id])).toBe('right');
  expect(s().cases[c.id]!.done).toBe('solved');
  // Too many wrong tries, and the case is told.
  const d = CASES[1]!;
  s().openCase(d.id);
  for (let i = 0; i < TRIES; i += 1) s().accuse(d.culprit, ['x', 'y']);
  expect(s().cases[d.id]!.done).toBe('told');
});

test('a record from when there was ludo loses that note and nothing else', async () => {
  const old = {
    told: true,
    won: { story: { badge: 'gold', seconds: 300 } },
    items: [ITEMS[0]!.id],
    hunt: { id: 'story', step: 2, seconds: 5, hints: 0, used: 1, total: 90 },
    caseId: 'drone',
    cases: {
      drone: { notes: ['ludo', 'fahad-1', 'gatebook'], tries: 1 },
      'paper-bridge': { notes: [], tries: 0, done: 'solved' },
    },
    diary: [{ day: 5, place: 'log' }],
  };
  const box = new Map([['fast-lahore.keep.mystery.v1', JSON.stringify(old)]]);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => box.get(k) ?? null,
    setItem: (k: string, v: string) => box.set(k, v),
  });
  vi.resetModules();
  try {
    const fresh = await import('./store');
    const now = () => fresh.useMysteryStore.getState();
    expect(now()).toMatchObject({
      ...old,
      cases: {
        ...old.cases,
        drone: { notes: ['fahad-1', 'gatebook'], tries: 1 },
      },
    });
    // The score sheet can be found again, and is written down with the rest.
    now().note('score-sheet');
    expect(now().cases.drone!.notes).toEqual([
      'fahad-1',
      'gatebook',
      'score-sheet',
    ]);
    expect(box.get('fast-lahore.keep.mystery.v1')).not.toContain('ludo');
  } finally {
    vi.unstubAllGlobals();
    vi.resetModules();
  }
});

test('three friends tell the truth, Danish never does', () => {
  const hunts = Array.from({ length: 40 }, (_, i) =>
    huntById(`daily:${today() + i}`)!,
  );
  for (const helper of STORY.helpers)
    for (const hunt of hunts)
      hunt.steps.forEach((step, i) => {
        const line = helperLine(helper, hunt, step.clue, i);
        expect(line).not.toMatch(/[{}]/);
      });
  const danish = STORY.helpers.find((h) => h.tells === 'wrong')!,
    nimra = STORY.helpers.find((h) => h.tells === 'area')!;
  const hunt = huntById('story')!;
  // The library is right; Danish says something else.
  const area = /: (.+?)\. /.exec(
    helperLine(nimra, hunt, 'upside-down-book', 0),
  );
  expect(area).not.toBeNull();
  expect(helperLine(danish, hunt, 'upside-down-book', 0)).not.toContain(
    area![1]!,
  );
});

test('nothing is there to use before the world is loaded', () => {
  expect(extras.targets).toEqual([]);
});
