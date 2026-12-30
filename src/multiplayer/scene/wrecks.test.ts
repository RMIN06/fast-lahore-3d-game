import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { driveEvents } from '../../driving/events';
import type { Crash } from '../../driving/events';
import type { Sharing, Stand, Wreck } from '../../driving/sharing';
import { noteSchema } from '../net/notes';
import type { Note } from '../net/notes';
import type { Peer } from '../protocol';
import { useRoomStore, wire } from '../store';
import { inPieces, itemsOf, tellsNewcomers, Wrecks } from './wrecks';

const peer = (id: string, away = false) => ({ id, away }) as unknown as Peer;
const wreck: Wreck = {
  id: 'yard:12',
  mine: false,
  damage: 42.5,
  dents: [[2.1, -0.4, 0.081, 0]],
  panes: '1020',
  state: 0,
  boom: false,
};
const stand: Stand = { id: 'yard:3', x: 1, y: 0, z: 2, yaw: 0.5, lean: 1.3 };

let now = 0,
  sent: Note[] = [],
  tell: (from: string, note: Note) => void = () => undefined;
const said = {
  wrecks: [] as Wreck[],
  slide: [] as Stand[],
  rest: [] as Stand[],
};
const sharing = {
  wrecks: vi.fn<(all?: boolean) => Wreck[]>(() => said.wrecks.splice(0)),
  stands: () => ({ slide: said.slide.splice(0), rest: said.rest.splice(0) }),
  moved: () => [stand],
  take: vi.fn(() => true),
  put: vi.fn(() => true),
  home: vi.fn(() => 'done' as 'done' | 'ridden' | 'later'),
};
let part: Wrecks;
beforeEach(() => {
  now = 0;
  sent = [];
  vi.clearAllMocks();
  vi.spyOn(wire, 'sendNote').mockImplementation((n) => void sent.push(n));
  vi.spyOn(wire, 'onNote').mockImplementation((f) => {
    tell = f;
    return () => undefined;
  });
  useRoomStore.setState({ status: 'in', you: 'p1', peers: [peer('p2')] });
  part = new Wrecks(
    () => 100,
    () => sharing as unknown as Sharing,
    () => now,
  );
});
afterEach(() => {
  part.dispose();
  useRoomStore.setState({ status: 'off', you: undefined, peers: [] });
  vi.restoreAllMocks();
});

test('what happened goes out as notes that the others accept', () => {
  said.wrecks = [wreck];
  said.slide = [stand];
  said.rest = [stand];
  part.update();
  expect(sent.map((n) => n.k)).toEqual(['car', 'stand', 'stand']);
  for (const n of sent) expect(noteSchema.safeParse(n).success).toBe(true);
  expect(JSON.stringify(sent[0]).length).toBeLessThan(250);
  expect(itemsOf(sent[0]!)).toEqual([{ k: 'car', w: wreck }]);
  // Nothing new, nothing said.
  now = 300;
  part.update();
  expect(sent).toHaveLength(3);
});

test('it is shown as late as the friend himself, and again until it can be', () => {
  sharing.take.mockReturnValueOnce(false);
  tell('p2', { k: 'car', v: [wreck] });
  part.update();
  expect(sharing.take).not.toHaveBeenCalled();
  now = 120;
  part.update();
  now = 140;
  part.update();
  now = 160;
  part.update();
  expect(sharing.take).toHaveBeenCalledTimes(2);
});

test('news of a sliding one do not wait for the next news', () => {
  tell('p2', { k: 'stand', v: [['yard:3', 1, 0, 2, 0, 0]], r: false });
  now = 90;
  tell('p2', { k: 'stand', v: [['yard:3', 2, 0, 2, 0, 0]], r: true });
  now = 110;
  part.update();
  expect(sharing.put).toHaveBeenCalledTimes(1);
  now = 200;
  part.update();
  expect(sharing.put).toHaveBeenCalledTimes(2);
});

test('one is not sent home before the eyes, nor after somebody has hit it again', () => {
  sharing.home.mockReturnValue('later');
  tell('p2', { k: 'home', id: 'yard:12' });
  now = 200;
  part.update();
  tell('p2', { k: 'car', v: [wreck] });
  now = 400;
  part.update();
  part.update();
  expect(sharing.home).toHaveBeenCalledTimes(1);
});

test('a hard crash is told, once, and never that of a friend', () => {
  const crash: Crash = {
    vehicle: 'yard:1',
    driven: true,
    speed: 11,
    x: 1,
    y: 0,
    z: 2,
    nx: 1,
    nz: 0,
    what: 'wall',
  };
  now = 1000;
  driveEvents.crash(crash);
  driveEvents.crash(crash);
  driveEvents.crash({ ...crash, driven: false });
  expect(sent).toHaveLength(1);
  expect(noteSchema.safeParse(sent[0]).success).toBe(true);
  const seen: Crash[] = [];
  const off = driveEvents.onSeen((c) => seen.push(c));
  tell('p2', sent[0]!);
  now = 1200;
  part.update();
  off();
  expect(seen).toMatchObject([{ speed: 11, what: 'wall', driven: false }]);
  expect(sent).toHaveLength(1);
});

test('the first of those who were there tells a newcomer all', () => {
  const all = [peer('p2'), peer('p3')];
  expect(tellsNewcomers('p1', all, new Set(['p3']))).toBe(true);
  expect(tellsNewcomers('p2', [peer('p1'), all[1]!], new Set(['p3']))).toBe(
    false,
  );
  expect(
    tellsNewcomers('p2', [peer('p1', true), all[1]!], new Set(['p3'])),
  ).toBe(true);
  useRoomStore.setState({ peers: all });
  part.update();
  expect(sharing.wrecks).toHaveBeenCalledWith(true);
  expect(sent).toEqual([
    { k: 'stand', v: [['yard:3', 1, 0, 2, 0.5, 1.3]], r: true },
  ]);
  expect(inPieces([1, 2, 3], 2)).toEqual([[1, 2], [3]]);
});
