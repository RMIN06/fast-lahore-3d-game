import { beforeAll, describe, expect, test } from 'vitest';
import { Vector3 } from 'three';
import { Track, TRACKS } from '../dev/people/tracks';
import { knockAt, newMoment } from '../systems/bodies/knock';
import type { Knock } from '../systems/bodies/knock';
import type { PersonAsset, PersonId } from './people';
import type { ClipSet } from './people-clips';
import { installStandIns, openBodies, realClips } from './people-fixture';
import { Walker } from './run-fixture';

// People who go somewhere: do the feet stay where they stand, does a stop look
// like a stop, and does nobody jump from one picture to the next.

const HZ = 60;
let clips: ClipSet;
const bodies = new Map<PersonId, PersonAsset>();
beforeAll(async () => {
  clips = realClips();
  installStandIns(clips);
  const open = await openBodies(clips);
  for (const id of ['student_m1', 'student_f1'] as const)
    bodies.set(id, open(id));
}, 120_000);
const person = (id: PersonId = 'student_m1') =>
  new Walker(id, bodies.get(id)!, clips);

/** Follow a way; `see` gets the joints in the world. */
function follow(
  w: Walker,
  name: string,
  seconds: number,
  see: (at: (joint: string) => Vector3, t: number, speed: number) => void,
  ground?: (z: number) => number,
): void {
  const track = new Track(TRACKS[name]!, Infinity, (_x, z) => ground?.(z) ?? 0);
  const { group } = w.rig;
  for (let f = 0; f < seconds * HZ; f += 1) {
    const m = track.step(1 / HZ);
    group.position.set(m.x, m.y, m.z);
    group.rotation.y = m.yaw;
    w.rig.move({
      state: m.speed > 3 ? 'run' : m.speed > 0.05 ? 'walk' : 'idle',
      distance: m.speed / HZ,
      dt: 1 / HZ,
    });
    group.updateMatrixWorld(true);
    see((j) => w.joint(j), track.t, m.speed);
  }
}
/** Mean speed over the ground of the balls of the feet that are down (m/s). */
function slide(w: Walker, name: string, from: number, to: number): number {
  const last = [new Vector3(), new Vector3()];
  const rest = ['ball_l', 'ball_r'].map(
    (b) => w.asset.joints[clips.skeleton.names.indexOf(b) * 3 + 1]!,
  );
  let sum = 0,
    n = 0;
  follow(w, name, to, (at, t) => {
    ['ball_l', 'ball_r'].forEach((b, i) => {
      const p = at(b);
      if (t > from && p.y < rest[i]! + 0.012) {
        sum += Math.hypot(p.x - last[i]!.x, p.z - last[i]!.z) * HZ;
        n += 1;
      }
      last[i] = p;
    });
  });
  expect(n).toBeGreaterThan(10);
  return sum / n;
}

describe.each(['student_m1', 'student_f1'] as const)('feet of %s', (id) => {
  test.each([
    ['walk', 1, 3, 0.1],
    ['jog', 1, 3, 0.25],
    ['sprint', 1, 3, 0.45],
    ['curve', 1.5, 3.5, 0.35],
    ['turn', 0.5, 5, 0.12],
    ['stopgo', 0.5, 4.5, 0.15],
  ])('do not slide: %s', (name, from, to, most) => {
    expect(slide(person(id), name, from, to)).toBeLessThan(most);
  });
});

test('nothing jumps when somebody sets off, stops or turns', () => {
  for (const name of ['stopgo', 'dash', 'pace', 'turn']) {
    const w = person();
    const was = new Map<string, Vector3>();
    follow(w, name, 5, (at, t, speed) => {
      for (const j of ['head', 'pelvis', 'hand_l', 'hand_r']) {
        const p = at(j);
        const old = was.get(j);
        // A hand of a runner is fast, and the player turns round in a moment.
        if (old && t > 0.2)
          expect(
            p.distanceTo(old) * HZ,
            `${name} ${j} at ${t.toFixed(2)}`,
          ).toBeLessThan(speed + (name === 'turn' ? 10 : 7));
        was.set(j, p);
      }
    });
  }
});

test('whoever stops stands soon, with the feet together', () => {
  const w = person();
  let gap = 9;
  follow(w, 'stopgo', 4, (at) => {
    gap = Math.abs(at('foot_l').z - at('foot_r').z);
  });
  expect(gap).toBeLessThan(0.2);
});

test('on stairs the feet are on the steps', () => {
  const w = person();
  const tread = 0.3,
    rise = 0.15;
  const n = (z: number) => Math.max(0, Math.min(12, -z / tread - 5));
  w.rig.ground = (_x, z) => Math.ceil(n(z)) * rise;
  const rest = w.asset.joints[clips.skeleton.names.indexOf('ball_l') * 3 + 1]!;
  let lowest = 9;
  follow(
    w,
    'walk',
    3,
    (at, t) => {
      if (t < 1.3) return;
      for (const b of ['ball_l', 'ball_r']) {
        const p = at(b);
        const top = Math.ceil(n(p.z)) * rise;
        // The ball is over the edge for a moment while it rises.
        lowest = Math.min(lowest, p.y - rest - top);
      }
    },
    (z) => n(z) * rise,
  );
  expect(lowest).toBeGreaterThan(-0.1);
});

test('a hand reaches the place it is led to, and comes back', () => {
  const w = person();
  w.go(0, 0.5, HZ);
  const place = new Vector3(0.3, 1.2, -0.4);
  for (let i = 0; i < 40; i += 1) {
    w.rig.reachFor('r', place);
    w.step(0, 1 / HZ);
  }
  expect(w.joint('hand_r').distanceTo(place)).toBeLessThan(0.14);
  w.go(0, 1, HZ);
  expect(w.joint('hand_r').distanceTo(place)).toBeGreaterThan(0.35);
});

test.each<[string, Knock]>([
  ['stumble', { vx: 0, vz: -1.3 }],
  ['feet', { vx: 1, vz: 2.8 }],
  ['roll', { vx: 1, vz: -4.8 }],
  ['roll', { vx: 4.8, vz: 0 }],
])('a push: %s, stands again and is whole', (kind, knock) => {
  const w = person();
  w.go(0, 0.5, HZ);
  const stood = w.joint('head').y;
  const plan = w.rig.knock(knock);
  expect(plan.kind).toBe(kind);
  const m = newMoment();
  let high = 0;
  for (let t = 1 / HZ; t < plan.seconds + 0.6; t += 1 / HZ) {
    knockAt(plan, t, m);
    w.rig.group.position.set(m.x, 0, m.z);
    w.step(0, 1 / HZ);
    for (const j of ['head', 'pelvis', 'foot_l', 'foot_r', 'hand_l']) {
      const p = w.joint(j);
      expect(p.y, `${j} at ${t.toFixed(2)}`).toBeGreaterThan(-0.01);
      expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
    }
    high = Math.max(high, w.joint('pelvis').y);
  }
  expect(w.rig.knocked).toBe(0);
  expect(high).toBeLessThan(2.4);
  expect(Math.abs(w.joint('head').y - stood)).toBeLessThan(0.05);
});
