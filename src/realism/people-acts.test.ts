import { existsSync, readFileSync } from 'node:fs';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from 'vitest';
import { BoxGeometry, Group, Matrix4, Vector3 } from 'three';
import type { Mesh } from 'three';
import {
  actNames,
  actSource,
  actSpec,
  forgetPacks,
  packOf,
  PACKS,
  registerActs,
} from './acts';
import type { ActRecord } from './acts';
import { HeldThings, heldMaker, heldNames, registerHeld } from './held';
import { PersonRig } from './people';
import {
  createPose,
  mixClip,
  parseMotions,
  sameSkeleton,
} from './people-clips';
import type { ClipSet } from './people-clips';
import { installStandIns, realClips, standIn } from './people-fixture';
import { PersonMotion, PLAIN_STYLE } from './people-motion';
import type { MotionInput } from './people-motion';
import { EXAMPLE_ACTS } from '../../tests/fixtures/acts-example';

const EXAMPLE: ActRecord = {
  ...EXAMPLE_ACTS,
  'example.lost': { clip: 'NotThere', posture: 'stand', loop: true },
  'missing.act': { clip: 'Wave', posture: 'stand', loop: true },
};
const read = (path: string): ArrayBuffer =>
  new Uint8Array(readFileSync(new URL(`../../${path}`, import.meta.url)))
    .buffer;

let clips: ClipSet;
const own = actNames();
const ownHeld = heldNames();
beforeAll(() => {
  clips = realClips();
  installStandIns(clips);
  registerActs(EXAMPLE);
  registerHeld({ 'example.glass': () => new BoxGeometry(0.06, 0.12, 0.06) });
});
let loads: string[] = [];
beforeEach(() => {
  loads = [];
  forgetPacks();
  actSource.load = (pack) => {
    loads.push(pack);
    return pack === 'example'
      ? Promise.resolve(read('tests/fixtures/acts-example.glb'))
      : Promise.reject(new Error('not there'));
  };
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const STEP = 1 / 30;
const still: MotionInput = { state: 'idle', distance: 0, dt: STEP };
const settle = () => new Promise((done) => setTimeout(done, 0));
const play = (
  motion: PersonMotion,
  input: Partial<MotionInput>,
  seconds: number,
) => {
  for (let i = 0; i < Math.round(seconds / STEP); i += 1)
    motion.update({ ...still, ...input });
};
/** Someone whose packs are there already. */
async function person(seed = 0.3) {
  const motion = new PersonMotion(clips, 1, seed);
  motion.update({ ...still, act: 'example.wave' });
  await settle();
  const fresh = new PersonMotion(clips, 1, seed);
  play(fresh, {}, 1);
  return fresh;
}

describe('the acts of the game', () => {
  test('every act, clip and thing held is where it should be', () => {
    for (const name of own) {
      const pack = packOf(name);
      const spec = actSpec(name)!;
      expect(PACKS as readonly string[], name).toContain(pack);
      const path = `public/world/people/acts-${pack}.glb`;
      expect(existsSync(new URL(`../../${path}`, import.meta.url))).toBe(true);
      const file = parseMotions(read(path));
      expect(sameSkeleton(file.skeleton, clips.skeleton), path).toBe(true);
      const clip = file.clips[spec.clip];
      expect(clip, `${name}: ${spec.clip}`).toBeDefined();
      expect(clip!.loop, `${name} loops`).toBe(spec.loop);
      for (const h of spec.held ? [spec.held].flat() : [])
        expect(heldMaker(h.thing), `${name} holds ${h.thing}`).toBeDefined();
    }
  });

  test('things held are light and have vertex colours', () => {
    for (const name of ownHeld) {
      expect(PACKS as readonly string[], name).toContain(packOf(name));
      const shape = heldMaker(name)!();
      const points = shape.getAttribute('position').count;
      expect(shape.getAttribute('color')?.count, name).toBe(points);
      expect((shape.getIndex()?.count ?? points) / 3, name).toBeLessThan(800);
      shape.computeBoundingSphere();
      expect(shape.boundingSphere!.radius, name).toBeLessThan(0.6);
      shape.dispose();
    }
  });
});

describe('packs', () => {
  test('nothing is fetched before an act is wanted, then once', async () => {
    const motion = new PersonMotion(clips, 1, 0.3);
    play(motion, {}, 1);
    expect(loads).toEqual([]);
    play(motion, { act: 'example.wave' }, 1);
    expect(motion.clip).toMatch(/^Idle/);
    await settle();
    play(motion, { act: 'example.wave' }, 0.5);
    expect(motion.act).toBe('example.wave');
    expect(loads).toEqual(['example']);
  });

  test('a pack that never comes: people go on, and it is not asked for all the time', async () => {
    vi.useFakeTimers();
    const motion = new PersonMotion(clips, 1, 0.3);
    const wanted = { act: 'missing.act', activity: 'talk' } as const;
    play(motion, wanted, 1);
    await vi.advanceTimersByTimeAsync(8000);
    play(motion, wanted, 2);
    expect(motion.clip).toBe('Talk');
    expect(loads).toHaveLength(3); // patiently: three tries
    await vi.advanceTimersByTimeAsync(61_000);
    play(motion, wanted, 1);
    expect(loads).toHaveLength(4);
  });

  test('an unknown act, or one without its clip, is said once and ignored', async () => {
    const motion = await person();
    play(motion, { act: 'example.nothing' }, 1);
    play(motion, { act: 'example.lost' }, 1);
    expect(motion.clip).toMatch(/^Idle/);
    expect(console.warn).toHaveBeenCalledTimes(2);
  });

  test('a file for another skeleton is refused', async () => {
    const other = {
      ...clips,
      skeleton: {
        ...clips.skeleton,
        joints: clips.skeleton.joints.map((v) => v * 1.1),
      },
    };
    const motion = new PersonMotion(other, 1, 0.3);
    play(motion, { act: 'example.wave' }, 0.1);
    await settle();
    play(motion, { act: 'example.wave' }, 0.5);
    expect(motion.act).toBeUndefined();
  });
});

describe('performing', () => {
  test('a one-shot plays once, ends by itself and can be asked for again', async () => {
    const motion = await person();
    play(motion, { act: 'example.wave' }, 1);
    expect(motion.clip).toBe('act:example.wave');
    expect(motion.actEnded).toBeUndefined();
    play(motion, { act: 'example.wave' }, 2);
    expect(motion.actEnded).toBe('example.wave');
    expect(motion.clip).toMatch(/^Idle/);
    play(motion, { act: 'example.wave' }, 3);
    expect(motion.clip).toMatch(/^Idle/);
    play(motion, {}, 0.1);
    expect(motion.actEnded).toBeUndefined();
    play(motion, { act: 'example.wave' }, 1);
    expect(motion.act).toBe('example.wave');
  });

  test('two people with one start move together, whoever was drawn first', async () => {
    const a = await person(0.2);
    const b = new PersonMotion(clips, 1, 0.9);
    const act = 'example.shake';
    let clock = -1;
    const poses = [createPose(59), createPose(59)];
    for (; clock < 0; clock += STEP)
      a.update({ ...still, act, actTime: clock });
    expect(a.clip).toMatch(/^Idle/); // it has not begun
    for (; clock < 1.2; clock += STEP) {
      a.update({ ...still, act, actTime: clock });
      if (clock > 0.5) b.update({ ...still, act, actTime: clock });
    }
    a.pose(poses[0]!);
    b.pose(poses[1]!);
    poses[0]!.rotations.forEach((v, i) =>
      expect(Math.abs(v - poses[1]!.rotations[i]!)).toBeLessThan(1e-4),
    );
    for (; clock < 3; clock += STEP)
      a.update({ ...still, act, actTime: clock });
    expect(a.actEnded).toBe(act);
    // A new start: once more.
    for (clock = 0; clock < 0.5; clock += STEP)
      a.update({ ...still, act, actTime: clock });
    expect(a.act).toBe(act);
  });

  test('sitting acts wait for the chair and are left by standing up', async () => {
    const motion = await person();
    play(motion, { act: 'example.glass' }, 1);
    expect(motion.act).toBeUndefined(); // standing
    play(motion, { state: 'sit', act: 'example.glass' }, 0.5);
    expect(motion.clip).toBe('SitDown');
    play(motion, { state: 'sit', act: 'example.glass' }, 2);
    expect(motion.act).toBe('example.glass');
    play(motion, { state: 'sit', act: 'example.wave' }, 1);
    expect(motion.clip).toBe('SitIdle'); // one does not wave like that on a chair
    play(motion, { state: 'sit', act: 'example.glass' }, 2);
    play(motion, { act: 'example.glass' }, 0.3);
    expect(motion.clip).toBe('StandUp');
  });

  test('somebody who jumps up to applaud does not bow over the knees', async () => {
    const lowest = async (lively: boolean) => {
      await person();
      const rig = new PersonRig('student_m1', 0.4);
      rig.attach(standIn(clips), clips);
      rig.level = 0;
      const head = new Vector3();
      let low = Infinity;
      const go = (state: 'sit' | 'idle', seconds: number) => {
        for (let t = 0; t < seconds; t += STEP) {
          rig.move({ ...still, state, dt: STEP, seat: 0.45, lively });
          rig.group.updateMatrixWorld(true);
          if (rig.joint('head', head)) low = Math.min(low, head.y);
        }
      };
      go('sit', 1);
      const sat = low;
      go('idle', 3);
      expect(head.y).toBeGreaterThan(sat + 0.3); // on the feet at the end
      rig.dispose();
      return sat - low;
    };
    expect(await lowest(true)).toBeLessThan(0.05);
    expect(await lowest(false)).toBeGreaterThan(0.1);
  });

  test('walking and praying win; a turn comes before an act but does not break it off', async () => {
    const motion = await person();
    play(motion, { act: 'example.wave', turning: 2 }, 0.5);
    expect(motion.clip).toBe('Turn');
    play(motion, { act: 'example.wave' }, 1.2);
    expect(motion.act).toBe('example.wave');
    play(motion, { act: 'example.wave', turning: 2 }, 0.1);
    expect(motion.act).toBe('example.wave');
    play(motion, { act: 'example.wave', state: 'walk', distance: 0.04 }, 0.5);
    expect(motion.clip).toBe('Walk');
    expect(motion.act).toBeUndefined();
  });

  test('nothing jumps while acts begin, change and end', async () => {
    await person();
    const rig = new PersonRig('student_m1', 0.4);
    rig.attach(standIn(clips), clips);
    rig.level = 0;
    const names = ['head', 'hand_l', 'hand_r', 'foot_l', 'foot_r'];
    const last = names.map(() => new Vector3());
    const at = new Vector3();
    let first = true;
    const plan: Partial<MotionInput>[] = [
      {},
      { act: 'example.wave' },
      { act: 'example.shake' },
      { state: 'sit', act: 'example.glass' },
      { state: 'sit' },
      {},
      { act: 'example.wave' },
      { state: 'walk', distance: 1.3 / 60, act: 'example.wave' },
    ];
    for (const input of plan)
      for (let f = 0; f < 90; f += 1) {
        rig.move({ ...still, ...input, dt: 1 / 60 });
        names.forEach((n, i) => {
          rig.joint(n, at);
          if (!first)
            expect(at.distanceTo(last[i]!), JSON.stringify(input)).toBeLessThan(
              0.2,
            );
          last[i]!.copy(at);
        });
        first = false;
      }
    rig.dispose();
  });

  test('a style changes pace and stride, and the plain one nothing', () => {
    const slow = new PersonMotion(clips, 1, 0.3, undefined, {
      ...PLAIN_STYLE,
      tempo: 0.5,
      stride: 0.95,
      sway: 1,
    });
    const plain = new PersonMotion(clips, 1, 0.3);
    expect(slow.stride()).toBeCloseTo(plain.stride() * 0.95);
    // Half the pace: after twice the time the same picture.
    const a = createPose(59);
    const b = createPose(59);
    play(slow, {}, 2);
    play(plain, {}, 1);
    slow.pose(a);
    plain.pose(b);
    a.rotations.forEach((v, i) => expect(v).toBeCloseTo(b.rotations[i]!, 2));
  });
});

describe('hands', () => {
  test('a glass is in the right hand, upright, only between its seconds', async () => {
    await person();
    const parent = new Group();
    const things = new HeldThings(parent);
    const rig = new PersonRig('student_m1', 0.001);
    rig.attach(standIn(clips), clips);
    rig.level = 0;
    rig.group.position.set(5, 0, 3);
    parent.add(rig.group);
    const frame = (input: Partial<MotionInput>) => {
      rig.move({ ...still, ...input });
      things.begin();
      things.add(rig);
      things.end();
      return parent.children.find((c) => c.name === 'held:example.glass') as
        Mesh | undefined;
    };
    for (let i = 0; i < 30; i += 1) frame({ state: 'sit' });
    expect(frame({ state: 'sit' })).toBeUndefined();
    const seen = new Set<boolean>();
    const m = new Matrix4();
    const up = new Vector3();
    const hand = new Vector3();
    const glass = new Vector3();
    for (let i = 0; i < 300; i += 1) {
      const mesh = frame({ state: 'sit', act: 'example.glass' });
      seen.add(Boolean(mesh?.visible));
      if (!mesh?.visible) continue;
      m.copy(mesh.matrix);
      m.extractBasis(new Vector3(), up, new Vector3());
      expect(up.y).toBeGreaterThan(0.85);
      rig.joint('hand_r', hand);
      expect(glass.setFromMatrixPosition(m).distanceTo(hand)).toBeLessThan(
        0.13,
      );
    }
    expect([...seen].sort()).toEqual([false, true]);
    expect(frame({})?.visible).toBe(false);
    things.dispose();
    expect(parent.children).toEqual([rig.group]);
    rig.dispose();
  });

  test('in the pair of the example both right hands meet', () => {
    const { clips: made } = parseMotions(
      read('tests/fixtures/acts-example.glb'),
    );
    const rig = new PersonRig('student_m1', 0.4);
    rig.attach(standIn(clips), clips);
    const inner = rig as unknown as {
      pose: Parameters<typeof mixClip>[0];
      solve: () => void;
    };
    mixClip(inner.pose, made.Shake!, 1.2, 1);
    inner.solve();
    const m = new Matrix4();
    expect(rig.grip('r', m)).toBe(true);
    const grip = new Vector3().setFromMatrixPosition(m);
    // Halfway to the partner, 0.95 m away; the game looks along -z.
    expect(grip.z).toBeCloseTo(-0.475, 1);
    expect(Math.abs(grip.x)).toBeLessThan(0.06);
    rig.dispose();
  });
});
