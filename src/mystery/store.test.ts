import { beforeEach, expect, test, vi } from 'vitest';
import { useAppStore } from '../state/app-store';
import { useConductStore } from '../state/conduct-store';
import { extras, useExtrasStore } from '../state/extras-store';
import { gameClock } from '../state/clock-store';
import { resetInvites, useInviteStore } from '../state/invite-store';
import { CASES, ITEMS, STORY } from './data';
import { contradictions } from './detective';
import { helperLine } from './helpers';
import { PHOTO_POINTS, PIECES, TOLD_AFTER } from './hunt';
import { stage } from './photo';
import { positionOf } from './spots';
import {
  ALL_POINTS,
  firstTab,
  huntById,
  isOwed,
  messages,
  targetNow,
  FIND_REST_MS,
  THINGS,
  THINGS_POINTS,
  today,
  TRIES,
  useMysteryStore,
} from './store';

const s = () => useMysteryStore.getState();

const points = () => useConductStore.getState().progress;
const NONE = structuredClone(useConductStore.getState().progress);

beforeEach(() => {
  useMysteryStore.setState({
    told: false,
    hunt: undefined,
    resting: undefined,
    seeking: false,
    thing: undefined,
    won: {},
    items: [],
    cases: {},
    caseId: undefined,
    diary: [],
    view: undefined,
    last: undefined,
    caption: undefined,
  });
  useAppStore.setState({ overlay: null });
  useExtrasStore.setState({ circles: [], messages: [] });
  useConductStore.setState({ progress: structuredClone(NONE) });
});

test('a card stands before every photo; nothing runs until Start', () => {
  s().ask('story');
  expect(s().view).toEqual({ kind: 'card', id: 'story' });
  expect(useAppStore.getState().overlay).toBe('mystery');
  expect(s().hunt).toBeUndefined();
  s().tick(40);
  s().close();
  expect(s().hunt).toBeUndefined();
  s().ask('nonsense');
  expect(s().view).toBeUndefined();
});

test('a whole photo: four pieces, the box, points and a bomb', () => {
  s().start('story');
  const hunt = huntById('story')!;
  for (let i = 0; i < PIECES; i += 1) {
    expect(targetNow(s().hunt)).toMatchObject({
      id: hunt.steps[i]!.clue,
      box: false,
    });
    // The box does not open before its time.
    s().finish();
    expect(s().hunt).toBeDefined();
    s().solve();
  }
  expect(targetNow(s().hunt)).toMatchObject({ id: hunt.box, box: true });
  s().solve();
  expect(s().hunt!.step).toBe(PIECES);
  s().finish();
  expect(s().hunt).toBeUndefined();
  expect(s().resting).toBeUndefined();
  expect(s().won.story).toMatchObject({ badge: 'gold' });
  expect(s().view).toMatchObject({
    kind: 'prize',
    badge: 'gold',
    points: PHOTO_POINTS,
  });
  expect(points().missions).toContain('mystery');
  expect(points().bombs).toBe(NONE.bombs + 1);
  expect(points().points).toBe(NONE.points + PHOTO_POINTS);
  expect(useExtrasStore.getState().circles).toEqual([]);
  // The same photo again is for fun: no points a second time.
  s().start('story');
  for (let i = 0; i < PIECES; i += 1) s().solve();
  s().finish();
  expect(points().points).toBe(NONE.points + PHOTO_POINTS);
});

test('leaving keeps every piece; Start goes on, and once more begins anew', () => {
  s().start('story');
  s().solve();
  s().solve();
  s().leave();
  expect(s().hunt).toBeUndefined();
  expect(s().resting).toMatchObject({ id: 'story', step: 2 });
  s().start('story');
  expect(s().hunt).toMatchObject({ id: 'story', step: 2 });
  s().start('story', true);
  expect(s().hunt).toMatchObject({ id: 'story', step: 0 });
});

test('the app opens on what was done last', () => {
  s().openCase(CASES[0]!.id);
  expect(firstTab()).toBe('Cases');
  s().start('story');
  expect(firstTab()).toBe('Hunt');
  for (let i = 0; i < PIECES; i += 1) s().solve();
  s().finish();
  // The case is still open, but the photo was the last thing.
  expect(s().caseId).toBe(CASES[0]!.id);
  expect(firstTab()).toBe('Hunt');
  s().start(THINGS);
  expect(firstTab()).toBe('Shelf');
  s().leave();
  // After the game was opened again nobody knows: the open case is on the table.
  useMysteryStore.setState({ last: undefined });
  expect(firstTab()).toBe('Cases');
});

test('the second H, or patience, draws the area on the map', () => {
  const id = `daily:${today()}`;
  s().start(id);
  s().help();
  expect(useExtrasStore.getState().circles).toHaveLength(0);
  s().help();
  const [c] = useExtrasStore.getState().circles;
  const [x, , z] = positionOf(huntById(id)!.steps[0]!.clue);
  const off = Math.hypot(c!.x - x, c!.z - z);
  // The place is inside, but not in the middle.
  expect(off).toBeLessThan(c!.r);
  expect(off).toBeGreaterThan(2);
  expect(s().hunt!.used).toBe(2);
  s().solve();
  expect(useExtrasStore.getState().circles).toHaveLength(0);
  s().tick(TOLD_AFTER);
  expect(useExtrasStore.getState().circles).toHaveLength(1);
  expect(s().hunt!.used).toBe(2);
  s().leave();
  expect(useExtrasStore.getState().circles).toHaveLength(0);
});

test('hidden things: circles, points for every five, a bomb for all', () => {
  s().tell();
  messages();
  expect(useExtrasStore.getState().messages).toHaveLength(1);
  s().start(THINGS);
  expect(useExtrasStore.getState().circles).toHaveLength(ITEMS.length);
  s().seek(ITEMS[3]!.id);
  expect(useExtrasStore.getState().circles).toHaveLength(1);
  ITEMS.forEach((item, i) => {
    expect(s().find(item.id)).toBe(true);
    if (i === 4) expect(points().points).toBe(NONE.points + THINGS_POINTS);
  });
  expect(s().find(ITEMS[0]!.id)).toBe(false);
  expect(s().items).toHaveLength(20);
  expect(s().thing).toBeUndefined();
  expect(points().missions).toContain('hidden-things');
  expect(points().bombs).toBe(NONE.bombs + 1);
  expect(points().points).toBe(NONE.points + 3 * THINGS_POINTS + ALL_POINTS);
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
    // Nobody is thrown into a hunt: it waits.
    expect(now().hunt).toBeUndefined();
    expect(now().resting).toEqual(old.hunt);
    expect(now()).toMatchObject({
      ...old,
      hunt: undefined,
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

test('only a search that goes on takes the mouse, leaving does not', () => {
  const requestPointerLock = vi.fn();
  stage.current = {
    gl: { domElement: { requestPointerLock } },
  } as unknown as NonNullable<typeof stage.current>;
  s().ask('story');
  s().close();
  expect(requestPointerLock).not.toHaveBeenCalled();
  s().ask('story');
  s().start('story');
  s().close();
  expect(requestPointerLock).toHaveBeenCalledTimes(1);
  s().show({ kind: 'esc' });
  s().leave();
  s().close();
  expect(requestPointerLock).toHaveBeenCalledTimes(1);
  stage.current = undefined;
});

test('no other game calls within 20 s after a hidden thing was found', () => {
  resetInvites();
  useInviteStore.setState({ hushed: false });
  gameClock.day = 0; // not Friday: offers also rest at Jummah
  const { offer } = useInviteStore.getState();
  const card = { id: 'race', title: 'Race', text: 'Race', accept: vi.fn() };
  const found = Date.now();
  expect(s().find(ITEMS[0]!.id)).toBe(true);
  expect(offer(card, found + FIND_REST_MS - 1)).toBe(false);
  expect(offer(card, Date.now() + FIND_REST_MS)).toBe(true);
  resetInvites();
});

test('all things on the shelf without their mission: the reward is owed, once', () => {
  expect(isOwed()).toBe(false);
  for (const i of ITEMS) s().find(i.id);
  expect(points().missions).toContain('hidden-things');
  expect(isOwed()).toBe(false);
  // WASTED takes the mission, but the things stay on the shelf.
  useConductStore.setState({ progress: structuredClone(NONE) });
  expect(s().find(ITEMS[0]!.id)).toBe(false);
  expect(isOwed()).toBe(true);
  s().reap();
  expect(points()).toEqual({
    missions: ['hidden-things'],
    points: ALL_POINTS,
    bombs: 1,
  });
  expect(isOwed()).toBe(false);
});

test('back to the title: the photo goes into the pocket', () => {
  useAppStore.setState({ screen: 'game' });
  s().start('story');
  s().solve();
  useAppStore.getState().exitToTitle();
  expect(s().hunt).toBeUndefined();
  expect(s().resting).toMatchObject({ id: 'story', step: 1 });
});
