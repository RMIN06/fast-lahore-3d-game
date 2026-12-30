import { Group } from 'three';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { FIGHT_ACTS } from '../../realism/acts/fight';
import { fighting } from '../../fight/hook';
import { useHealthStore } from '../../state/health-store';
import { crowd } from '../../state/salam-store';
import type { MotionInput } from '../../realism/people-motion';
import { noteSchema } from '../net/notes';
import type { Note } from '../net/notes';
import type { Peer } from '../protocol';
import { useRoomStore, wire } from '../store';
import { Harm, rowOf, wellOf } from './harm';

let now = 0,
  sent: Note[] = [],
  tell: (from: string, note: Note) => void = () => undefined;
let harm: Harm;
const motion = (): MotionInput => ({ state: 'idle', distance: 0, dt: 0 });
const pose = () => {
  const m = motion();
  return harm.pose('p2', m) ? [m.act, m.actTime] : undefined;
};
const start = useHealthStore.getState();

beforeEach(() => {
  now = 10_000;
  sent = [];
  vi.spyOn(wire, 'sendNote').mockImplementation((n) => void sent.push(n));
  vi.spyOn(wire, 'onNote').mockImplementation((f) => {
    tell = f;
    return () => undefined;
  });
  useHealthStore.setState({ ...start, health: 100, down: undefined });
  useRoomStore.setState({
    status: 'in',
    you: 'p1',
    peers: [{ id: 'p2' } as unknown as Peer],
  });
  harm = new Harm(new Group(), () => now);
});
afterEach(() => {
  harm.dispose();
  fighting.own = undefined;
  fighting.cast = undefined;
  (crowd.people as Map<string, unknown>).clear();
  useHealthStore.setState({ ...start, health: 100, down: undefined });
  useRoomStore.setState({ status: 'off', you: undefined, peers: [] });
  vi.restoreAllMocks();
});

test('health is told in steps, and nobody who is well says anything', () => {
  expect(wellOf(99.4, false)).toEqual({ health: 95, down: false });
  expect(wellOf(100, false).health).toBe(100);
  expect(wellOf(12, true)).toEqual({ health: 0, down: true });
  harm.update(0.016);
  now += 5000;
  harm.update(0.016);
  expect(sent).toEqual([]);

  useHealthStore.setState({ health: 62 });
  harm.update(0.016);
  expect(sent).toEqual([{ k: 'well', h: 60, down: false }]);
  // Coming back: not in every picture.
  useHealthStore.setState({ health: 66 });
  now += 100;
  harm.update(0.016);
  expect(sent).toHaveLength(1);
  now += 500;
  harm.update(0.016);
  useHealthStore.setState({ health: 100 });
  now += 600;
  harm.update(0.016);
  expect(sent.map((n) => n.k === 'well' && n.h)).toEqual([60, 65, 100]);
  now += 5000;
  harm.update(0.016);
  expect(sent).toHaveLength(3);
});

test('a friend who is hurt has a bar, flinches once, and lies when he is down', () => {
  expect(harm.health('p2')).toBeUndefined();
  tell('p2', { k: 'well', h: 70, down: false });
  expect(harm.health('p2')).toBe(70);
  expect(pose()?.[0]).toBe('fight.hit');
  harm.update(0.5);
  expect(pose()).toBeUndefined();
  tell('p2', { k: 'well', h: 0, down: true });
  harm.update(5);
  expect(pose()).toEqual(['fight.down', 1.6]);
  // He wakes at the Medical Centre.
  tell('p2', { k: 'well', h: 100, down: false });
  expect(pose()).toBeUndefined();
  expect(harm.health('p2')).toBeUndefined();
});

test('when no word comes any more, he is well again', () => {
  tell('p2', { k: 'well', h: 0, down: true });
  tell('p2', { k: 'act', a: 'fight.ready', t: 0 });
  now += 6100;
  harm.update(0.016);
  expect(harm.health('p2')).toBeUndefined();
  expect(pose()).toBeUndefined();
});

test('each blow is told once, and the end of the fight', () => {
  const own = { act: 'fight.ready', time: 0.2 };
  fighting.own = own as never;
  harm.update(0.016);
  own.act = 'fight.jab';
  own.time = 0;
  harm.update(0.016);
  own.time = 0.1;
  harm.update(0.016);
  // The same blow once more.
  own.time = 0;
  harm.update(0.016);
  fighting.own = undefined;
  harm.update(0.016);
  expect(sent).toEqual([
    { k: 'act', a: 'fight.ready', t: 0.2 },
    { k: 'act', a: 'fight.jab', t: 0 },
    { k: 'act', a: 'fight.jab', t: 0 },
    { k: 'act', a: '', t: 0 },
  ]);
  for (const n of sent) expect(noteSchema.safeParse(n).success).toBe(true);
});

test('every act of a fight may be sent', () => {
  for (const a of Object.keys(FIGHT_ACTS))
    expect(noteSchema.safeParse({ k: 'act', a, t: 0 }).success).toBe(true);
});

test('the man he fights with stands there for all, and goes back afterwards', () => {
  (crowd.people as Map<string, unknown>).set('student-4', {
    npc: { position: [10, 0, 20] },
  });
  const man = {
    id: 'student-4',
    x: 12,
    y: 0,
    z: 20,
    yaw: 7,
    state: 'idle' as const,
    moved: 0,
    act: 'fight.warn' as const,
    actTime: 0.1,
  };
  fighting.cast = () => [man];
  harm.update(0.016);
  const note = sent[0]!;
  expect(note).toEqual({ k: 'bout', v: [rowOf(man)] });
  expect(noteSchema.safeParse(note).success).toBe(true);
  // Five times a second, not in every picture.
  now += 50;
  harm.update(0.016);
  expect(sent).toHaveLength(1);
  fighting.cast = () => [];
  harm.update(0.016);
  expect(sent[1]).toEqual({ k: 'bout', v: [] });

  tell('p2', note);
  harm.update(0.016);
  expect(fighting.guests!('student-4')).toMatchObject({
    x: 2,
    z: 0,
    act: 'fight.warn',
  });
  expect(fighting.guests!('student-5')).toBeUndefined();
  tell('p2', { k: 'bout', v: [] });
  expect(fighting.guests!('student-4')).toBeUndefined();
});
