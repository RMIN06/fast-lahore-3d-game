import { Group, MeshBasicMaterial, Vector3 } from 'three';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Athlete } from './athlete';
import { CHEER, FUTSAL_READY } from './motion';
import { Net } from './net';
import { Players } from './players';
import {
  COVER,
  lengthOf,
  paceAt,
  Replay,
  replayPick,
  replaysOn,
  setReplays,
} from './replay';
import type { Angle } from './replay';
import type { Stage } from './stage';
import { Tape } from './tape';

const memory = new Map<string, string>();
beforeEach(() => {
  memory.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => void memory.set(k, v),
    removeItem: (k: string) => void memory.delete(k),
  });
});
afterEach(() => void vi.unstubAllGlobals());

const net = () =>
  new Net(
    {
      cols: 4,
      rows: 3,
      at: (c, r, o) => {
        o[0] = 20 + c * 0.3;
        o[1] = 2 - r * 0.4;
        o[2] = -7;
        o[3] = c;
        o[4] = r;
      },
      held: (c, r) => (r === 0 || c === 0 || c === 4 ? 1 : 0),
      pull: 16,
      calm: 2.4,
      tight: 0.7,
    },
    new MeshBasicMaterial(),
  );

/** Two people who run and kick, a ball, a net. */
function scene(longest?: number) {
  const players = new Players();
  const people = ['a', 'b'].map((id) => {
    const who = new Athlete(
      players.figure({ id, body: 'male', shirt: '#fff' }),
      FUTSAL_READY,
    );
    who.holdThing(new Group());
    return who;
  });
  const ball = new Group();
  const goal = net();
  const tape = new Tape(
    { people: () => people, things: [ball], nets: [goal] },
    longest,
  );
  let t = 0;
  const step = (dt: number) => {
    t += dt;
    people.forEach((who, i) => {
      who.go(dt, i * 3, -30, 5);
      if (!who.motion) who.play(CHEER);
      who.update(dt);
    });
    ball.position.set(t * 10, 0.2 + t, -t);
    ball.quaternion.setFromAxisAngle(new Vector3(0, 0, 1), -t * 9);
    goal.poke(20.6, 1.1, -7, 0.5, 0, 0, -8);
    goal.update(dt);
    tape.record(dt);
  };
  return { people, ball, goal, tape, step, time: () => t };
}
/** Everything that is seen, as plain numbers. */
const seen = ({ people, ball, goal }: ReturnType<typeof scene>) => [
  ...ball.position.toArray(),
  ...ball.quaternion.toArray(),
  ...people.flatMap(({ root, solver }) => [
    ...root.position.toArray(),
    root.rotation.y,
    ...[...solver.joints.values()].flatMap((j) => j.bone.quaternion.toArray()),
    ...root.children[1]!.children[0]!.position.toArray(),
  ]),
  ...goal.p,
];
const near = (a: number[], b: number[], by: number) =>
  expect(Math.max(...a.map((v, i) => Math.abs(v - b[i]!)))).toBeLessThan(by);

test('a moment comes back as it was: bodies, hands, ball and net', () => {
  const s = scene();
  const was = new Map<number, number[]>();
  for (let i = 0; i < 90; i += 1) {
    s.step(1 / 60);
    was.set(i, seen(s));
  }
  const { tape } = s;
  for (const i of [3, 40, 88]) {
    tape.show((i + 1) / 60);
    near(seen(s), was.get(i)!, 0.0006);
  }
  // Between two pictures it lies between them.
  tape.show(40.5 / 60 + 1 / 60);
  expect(s.ball.position.x).toBeCloseTo((41.5 / 60) * 10, 3);
  tape.release();
});

test('uneven pictures of a slow laptop keep their own times', () => {
  const s = scene();
  const steps = [0.02, 0.05, 0.017, 0.09, 0.033];
  for (let i = 0; i < 60; i += 1) s.step(steps[i % steps.length]!);
  const { tape, ball } = s;
  for (let t = tape.from; t < tape.to; t += 0.031) {
    tape.show(t);
    expect(ball.position.x).toBeCloseTo(t * 10, 2);
  }
});

test('the ring keeps the last seconds and takes no new memory', () => {
  const s = scene(2);
  for (let i = 0; i < 30; i += 1) s.step(1 / 60);
  const { tape } = s;
  const { bytes } = tape;
  // A fast screen does not fill it sooner.
  for (let i = 0; i < 1440; i += 1) s.step(1 / 144);
  expect(tape.bytes).toBe(bytes);
  expect(tape.seconds).toBeGreaterThan(1.9);
  expect(tape.seconds).toBeLessThan(2.6);
  expect(tape.to).toBeGreaterThan(s.time() - 0.03);
  expect(tape.thingAt(tape.to - 1, 0, new Vector3()).x).toBeCloseTo(
    (tape.to - 1) * 10,
    1,
  );
  tape.clear();
  expect(tape.seconds).toBe(0);
});

test('hold and release put everything back', () => {
  const s = scene();
  for (let i = 0; i < 60; i += 1) s.step(1 / 60);
  const now = seen(s);
  s.tape.hold();
  s.tape.show(0.3);
  expect(s.ball.position.x).toBeCloseTo(3, 1);
  s.tape.release();
  near(seen(s), now, 0.0006);
});

test('somebody else on the court: the tape begins anew', () => {
  const s = scene();
  for (let i = 0; i < 30; i += 1) s.step(1 / 60);
  s.people.pop();
  s.step(1 / 60);
  expect(s.tape.seconds).toBe(0);
});

// ------------------------------------------------------------------- the show

const stage = {
  ctx: {},
  film: vi.fn(),
  readable: vi.fn(),
} as unknown as Stage;
const angle = (from: number, to: number, speed = 0.5): Angle => ({
  from,
  to,
  speed,
  view: () => 40,
});
function shown() {
  const s = scene();
  for (let i = 0; i < 120; i += 1) s.step(1 / 60);
  return { ...s, replay: new Replay(s.tape, stage, s.ball) };
}
/** Real seconds until it is over; and what it said on the way. */
const run = (replay: Replay, key?: number) => {
  let t = 0;
  const said = new Set<string>();
  for (; t < 30; t += 1 / 60) {
    const now = replay.update(1 / 60, key !== undefined && t > key);
    said.add(now);
    if (now === 'over') break;
  }
  return { t, said };
};

test('slow motion: slower round the great moment, and its length is known', () => {
  const a = {
    from: 1,
    to: 2,
    speed: 0.6,
    slow: { at: 1.5, speed: 0.2, round: 0.3 },
  };
  expect(paceAt(a, 1)).toBeCloseTo(0.6);
  expect(paceAt(a, 1.5)).toBeCloseTo(0.2);
  expect(lengthOf([{ from: 0, to: 1, speed: 0.5 }])).toBeCloseTo(2, 1);
  expect(lengthOf([a])).toBeGreaterThan(1 / 0.6);
});

test('band, two angles, band, and the match has everything back', () => {
  const s = shown();
  const cue = vi.fn();
  const angles = [angle(0.5, 1), angle(1, 1.6)];
  const now = seen(s);
  expect(
    s.replay.begin('Goal', angles, { cues: [{ at: 0.8, play: cue }] }),
  ).toBe(true);
  expect(s.replay.shows).toBe(false);
  const { t, said } = run(s.replay);
  expect([...said]).toEqual(['covers', 'shows', 'over']);
  expect(t).toBeCloseTo(lengthOf(angles) + 2 * COVER, 0);
  expect(cue).toHaveBeenCalledOnce();
  expect(s.replay.skipped).toBe(false);
  near(seen(s), now, 0.0006);
});

test('a key ends it at once, but not when friends watch together', () => {
  const s = shown();
  s.replay.begin('Goal', [angle(0.2, 1.8, 0.3)]);
  expect(run(s.replay, 1).t).toBeCloseTo(1, 1);
  expect(s.replay.skipped).toBe(true);
  s.replay.begin('Goal', [angle(0.2, 1.8, 0.3)], { shared: true });
  expect(run(s.replay, 1).t).toBeGreaterThan(5);
});

test('nothing to see, or not wanted: the match goes on', () => {
  const s = shown();
  expect(s.replay.begin('Goal', [angle(5, 9)])).toBe(false);
  expect(s.replay.begin('Goal', [])).toBe(false);
  const again = vi.fn();
  expect(replayPick(again)[0]).toBe('Replays: On');
  replayPick(again)[1]();
  expect(again).toHaveBeenCalledOnce();
  expect(replaysOn()).toBe(false);
  expect(s.replay.begin('Goal', [angle(0.5, 1.5)])).toBe(false);
  expect(s.replay.update(1 / 60)).toBe('off');
  setReplays(true);
  expect(s.replay.begin('Goal', [angle(0.5, 1.5)])).toBe(true);
  s.replay.stop();
  expect(s.replay.update(1 / 60)).toBe('off');
});
