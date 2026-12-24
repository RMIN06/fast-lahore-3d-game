import { Color, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { createPose, mixClip } from './people-clips';
import { realClips, standIn, installStandIns } from './people-fixture';
import { PersonMotion } from './people-motion';
import type { MotionInput } from './people-motion';
import {
  isFolded,
  isUpright,
  joiningFrame,
  PRAYER_FRAMES,
  PRAYER_POSES,
  prayerFrame,
  waitingFrame,
} from './people-prayer';
import { PersonRig } from './people';
import type { PersonId } from './people';

const clips = realClips();
installStandIns(clips);

const P = PRAYER_POSES;
const ALL = PRAYER_FRAMES;

/** A rig of this size whose pose is one frame of the prayer. */
function posed(person: PersonId, size: number) {
  const rig = new PersonRig(person, 0.2);
  rig.attach(standIn(clips, size), clips);
  const inner = rig as unknown as {
    pose: ReturnType<typeof createPose>;
    solve: () => void;
  };
  const clip = rig.prayer();
  return {
    clip,
    at(frame: number) {
      mixClip(inner.pose, clip, frame, 1);
      inner.solve();
      return (name: string) => {
        const out = new Vector3();
        expect(rig.joint(name, out), name).toBe(true);
        return out;
      };
    },
  };
}

describe('the poses touch the floor and stay above it', () => {
  test.each([
    ['student_m3', 1],
    ['student_m3', 1.07],
    ['student_m1', 0.94],
    ['student_f4', 0.9],
    ['student_f4', 1],
  ] as const)('%s at %s', (person, size) => {
    const { clip, at } = posed(person, size);
    expect(clip.frames).toBe(ALL);
    expect(clip.rotations.every(Number.isFinite)).toBe(true);
    const ball = at(P.folded)('ball_r');
    let wide = 0;
    for (let frame = 0; frame < ALL; frame += 1) {
      const joint = at(frame);
      for (const name of clips.skeleton.names)
        expect(joint(name).y, `${name} in frame ${frame}`).toBeGreaterThan(
          name === 'root' ? -0.001 : 0,
        );
      // The right foot never slides, and both halves of the body do the same.
      expect(joint('ball_r').distanceTo(ball)).toBeLessThan(0.005);
      for (const name of ['calf', 'lowerarm']) {
        const l = joint(`${name}_l`),
          r = joint(`${name}_r`);
        expect(l.y).toBeCloseTo(r.y, 1);
        expect(l.x).toBeLessThan(0);
        expect(r.x).toBeGreaterThan(0);
      }
      // The mats of a row lie 0.66 to 0.83 m apart: elbows stay on their own.
      wide = Math.max(wide, joint('lowerarm_r').x, joint('hand_r').x);
      // Nobody bends a knee backwards.
      const [hip, knee, ankle] = ['thigh_l', 'calf_l', 'foot_l'].map(joint);
      const line = hip!.clone().lerp(ankle!, 0.5);
      if (hip!.y - ankle!.y > 0.3) expect(knee!.z).toBeLessThan(line.z + 0.02);
    }

    expect(wide).toBeLessThan(0.355 * Math.max(size, 1));

    const ready = at(P.ready);
    const bent = (a: Vector3, b: Vector3, c: Vector3) =>
      b.clone().sub(a).angleTo(c.clone().sub(b));
    const straightest = bent(
      ready('spine_01'),
      ready('spine_03'),
      ready('neck_01'),
    );
    expect(ready('hand_l').y).toBeLessThan(1 * size);
    const raised = at(P.raised);
    // Men to the ears, women to the shoulders.
    const high = raised('middle_02_r').y - raised('upperarm_r').y;
    if (person === 'student_m3') expect(high).toBeGreaterThan(0.2 * size);
    expect(high).toBeGreaterThan(-0.02);
    expect(raised('middle_01_r').y).toBeGreaterThan(raised('hand_r').y + 0.05);

    const stands = at(P.folded);
    expect(stands('head').y).toBeGreaterThan(1.5 * size);
    expect(stands('hand_r').distanceTo(stands('hand_l'))).toBeLessThan(0.2);
    expect(stands('hand_r').z).toBeLessThan(stands('spine_03').z - 0.1);

    // Bowing: back and head in one line, near level, hands on the knees, legs straight.
    const bows = at(P.bowed);
    const [low, middle, top, crown] = [
      'spine_01',
      'spine_03',
      'neck_01',
      'head',
    ].map(bows) as [Vector3, Vector3, Vector3, Vector3];
    const back = top.clone().sub(low);
    expect(Math.abs(back.y) / back.length()).toBeLessThan(0.3);
    // The spine is as straight as when standing.
    expect(bent(low, middle, top)).toBeLessThan(straightest + 0.08);
    expect(Math.abs(crown.y - top.y)).toBeLessThan(0.06 * size);
    expect(bows('hand_l').distanceTo(bows('calf_l'))).toBeLessThan(0.2 * size);
    expect(bows('calf_l').y).toBeGreaterThan(0.45 * size);
    const leg = (j: typeof bows) =>
      j('thigh_l').distanceTo(j('foot_l')) /
      (j('thigh_l').distanceTo(j('calf_l')) +
        j('calf_l').distanceTo(j('foot_l')));
    expect(leg(bows)).toBeGreaterThan(0.985);

    expect(at(P.upright)('hand_l').y).toBeLessThan(1 * size);

    // Prostration: knees, hands and toes on the floor, the seat higher than the head.
    const down = at(P.prostrate);
    expect(down('calf_l').y).toBeLessThan(0.07);
    expect(down('hand_l').y).toBeLessThan(0.06);
    expect(down('ball_l').y).toBeLessThan(0.03);
    // Elbows off the floor, men's more than women's.
    expect(down('lowerarm_l').y).toBeGreaterThan(
      person === 'student_f4' ? 0.036 : 0.06,
    );
    expect(down('head').y).toBeLessThan(0.17);
    expect(down('pelvis').y).toBeGreaterThan(down('neck_01').y + 0.1);
    // From heels to forehead it fits on a mat of 1.15 m.
    expect(down('foot_l').z - down('head').z).toBeLessThan(1.09);

    // Sitting: on the left foot, which lies flat; the right one stands on its toes.
    const sits = at(P.sitting);
    expect(sits('calf_l').y).toBeLessThan(0.07);
    expect(sits('foot_l').y).toBeLessThan(0.09 * Math.max(size, 1));
    expect(sits('ball_l').y).toBeLessThan(0.075 * Math.max(size, 1));
    expect(sits('ball_l').z).toBeGreaterThan(sits('foot_l').z + 0.08);
    expect(sits('foot_r').y).toBeGreaterThan(0.12 * size);
    expect(sits('pelvis').x).toBeLessThan(-0.03 * size);
    expect(sits('pelvis').y).toBeLessThan(0.4 * size);
    expect(sits('pelvis').y).toBeGreaterThan(sits('foot_l').y + 0.08);
    expect(sits('head').y - sits('pelvis').y).toBeGreaterThan(0.6 * size);
    expect(sits('hand_l').z).toBeLessThan(sits('pelvis').z - 0.15);

    // The finger: only the right index is straight.
    const points = at(P.finger);
    const straight = (finger: string, side: string) =>
      points(`${finger}_01_${side}`).distanceTo(
        points(`${finger}_03_${side}`),
      ) /
      (points(`${finger}_01_${side}`).distanceTo(
        points(`${finger}_02_${side}`),
      ) +
        points(`${finger}_02_${side}`).distanceTo(
          points(`${finger}_03_${side}`),
        ));
    expect(straight('index', 'r')).toBeGreaterThan(0.97);
    expect(straight('middle', 'r')).toBeLessThan(0.9);
    expect(straight('middle', 'l')).toBeGreaterThan(0.95);
    expect(points('index_03_r').z).toBeLessThan(points('hand_r').z - 0.1);

    const lap = at(P.sitting)('hand_l');
    // The greeting: the face to the right, then to the left; the body stays.
    for (const [pose, side] of [
      [P.right, 1],
      [P.left, -1],
    ] as const) {
      const turned = at(pose);
      const face = turned('eye_l')
        .add(turned('eye_r'))
        .multiplyScalar(0.5)
        .sub(turned('head'));
      expect(Math.atan2(face.x * side, -face.z)).toBeGreaterThan(1.1);
      expect(turned('hand_l').distanceTo(lap)).toBeLessThan(0.03);
    }
  });
});

describe('the course of a prayer', () => {
  test('begins and ends standing, with everything in between', () => {
    const poses = Object.values(P).filter((f) => f !== P.raised);
    for (const total of [34, 40, 59, 100, 170, 720, 1080]) {
      expect(isUpright(prayerFrame(0, total))).toBe(true);
      expect(isUpright(prayerFrame(total, total))).toBe(true);
      expect(isUpright(prayerFrame(total + 50, total))).toBe(true);
      const seen = new Set<number>();
      let last = prayerFrame(0, total),
        highest = 0,
        step = 0;
      for (let t = 0; t < total; t += 1 / 30) {
        const frame = prayerFrame(t, total);
        highest = Math.max(highest, frame);
        // Between two movements the pose is the same, though the frame is another.
        if (Math.floor(frame / 17) === Math.floor(last / 17))
          step = Math.max(step, Math.abs(frame - last));
        for (const pose of poses)
          if (Math.abs(frame - pose) < 0.01) seen.add(pose);
        last = frame;
      }
      expect(highest).toBeLessThan(ALL);
      expect(step).toBeLessThan(1);
      expect(
        [...seen].sort((a, b) => a - b),
        `${total} s`,
      ).toEqual(poses.sort((a, b) => a - b));
    }
  });

  test('who has too little time only stands or bows', () => {
    for (let t = 0; t < 9; t += 0.1) expect(prayerFrame(t, 9)).toBe(0);
    for (let t = 0; t < 20; t += 0.1)
      expect(prayerFrame(t, 20)).toBeLessThanOrEqual(P.upright);
    expect(prayerFrame(5, Number.NaN)).toBe(0);
    expect(prayerFrame(-5, 100)).toBe(0);
  });

  test('who is early sits down and is up again when it begins', () => {
    const [sat, stood] = [102, 118];
    expect(waitingFrame(-1, 60)).toBe(stood);
    expect(waitingFrame(10, 60)).toBe(sat);
    expect(waitingFrame(56, 0)).toBe(stood);
    // A slower body takes longer for both.
    expect(waitingFrame(3.4, 60, 1.3)).toBeGreaterThan(sat);
    expect(waitingFrame(50, 4, 1.3)).toBeGreaterThan(sat);
  });

  test('who is late raises the hands too', () => {
    expect(joiningFrame(0)).toBe(P.ready);
    expect(isFolded(joiningFrame(10))).toBe(true);
    expect(isFolded(P.ready)).toBe(false);
  });

  test('every body has its own pace, but all begin and hold together', () => {
    for (const total of [34, 170, 720]) {
      let apart = 0,
        n = 0,
        behind = 0;
      const last = [0, 0, 0];
      for (let t = 0; t < total; t += 1 / 30) {
        const frames = [0.85, 1, 1.35].map((pace) =>
          prayerFrame(t, total, pace),
        );
        frames.forEach((f, i) => {
          if (Math.floor(f / 17) === Math.floor(last[i]! / 17))
            expect(Math.abs(f - last[i]!)).toBeLessThan(1);
          last[i] = f;
        });
        const same = frames.every(
          (f) => Math.floor(f / 17) === Math.floor(frames[1]! / 17),
        );
        n += 1;
        if (!same) apart += 1;
        else behind = Math.max(behind, Math.abs(frames[2]! - frames[1]!));
      }
      // The order of the prayer is never different, and nobody is left behind.
      expect(apart / n, `${total} s`).toBeLessThan(0.12);
      expect(behind).toBeGreaterThan(2);
      expect(behind).toBeLessThan(6);
    }
  });
});

describe('praying people', () => {
  const praying = (prayed: number, prayer = 40): MotionInput => ({
    state: 'idle',
    distance: 0,
    dt: 1 / 60,
    activity: 'pray',
    prayed,
    prayer,
  });
  const rigOf = (person: PersonId = 'student_m3', seed = 0.5) => {
    const rig = new PersonRig(person, seed);
    rig.forceLevel = 0;
    rig.level = 0;
    rig.attach(standIn(clips), clips);
    return rig;
  };

  test('nothing jumps, from walking up to walking away', () => {
    const rig = rigOf();
    const names = ['head', 'pelvis', 'hand_l', 'hand_r', 'calf_l', 'foot_r'];
    const before = names.map(() => new Vector3());
    const now = new Vector3();
    let lowest = Infinity;
    for (let f = 0; f < 60 * 50; f += 1) {
      const t = f / 60 - 3;
      const walks = t < 0 || t > 41;
      const z = t < 0 ? -(t + 3) * 1.3 : t > 41 ? -3.9 - (t - 41) * 1.3 : -3.9;
      rig.group.position.z = z;
      rig.move(
        walks
          ? { state: 'walk', distance: 1.3 / 60, dt: 1 / 60 }
          : praying(t, 40),
      );
      names.forEach((name, i) => {
        rig.joint(name, now);
        if (f > 1)
          expect(
            now.distanceTo(before[i]!),
            `${name} after ${t.toFixed(2)} s`,
          ).toBeLessThan(0.12);
        before[i]!.copy(now);
        if (name === 'head') lowest = Math.min(lowest, now.y);
      });
    }
    expect(lowest).toBeLessThan(0.2);
    rig.dispose();
  });

  test('two in a row move together, whatever detail they are shown in', () => {
    const a = rigOf('student_m3', 0.1),
      b = rigOf('student_m1', 0.9);
    b.forceLevel = 2;
    b.level = 2;
    const [p, q] = [new Vector3(), new Vector3()];
    let apart = 0,
      steps = 0;
    for (let f = 0; f < 60 * 40; f += 1) {
      a.move(praying(f / 60));
      b.move(praying(f / 60));
      a.joint('head', p);
      b.joint('head', q);
      steps += 1;
      if (Math.abs(p.y - q.y) > 0.35) apart += 1;
    }
    expect(apart / steps).toBeLessThan(0.1);
  });

  test('a latecomer stands until the next round; who is seen later is already in it', () => {
    const at = new Vector3();
    // In the middle of the first prostration of a prayer of 40 s.
    const down = Array.from({ length: 400 }, (_, i) => i / 10).find(
      (t) => Math.abs(prayerFrame(t, 40) - P.prostrate) < 0.5,
    )!;
    const seen = new PersonRig('student_m3', 0.01);
    seen.move(praying(down + 0.5));
    seen.attach(standIn(clips), clips);
    seen.joint('head', at);
    expect(at.y).toBeLessThan(0.3);

    const late = rigOf();
    for (let f = 0; f < 60; f += 1)
      late.move({ state: 'idle', distance: 0, dt: 1 / 60 });
    for (let t = down; t < 39; t += 1 / 60) {
      late.move(praying(t));
      late.joint('head', at);
      expect(at.y).toBeGreaterThan(1.4);
    }
  });

  test('early on Lahore time one sits down on the mat first', () => {
    const at = new Vector3();
    const rig = rigOf();
    for (let f = 0; f < 60; f += 1)
      rig.move({ state: 'idle', distance: 0, dt: 1 / 60 });
    const heights: number[] = [];
    for (let t = -30; t < 1; t += 1 / 60) {
      rig.move(praying(t, 1080));
      rig.joint('head', at);
      heights.push(at.y);
    }
    expect(heights[0]).toBeGreaterThan(1.4);
    expect(heights[60 * 15]).toBeLessThan(1.1);
    expect(heights.at(-1)).toBeGreaterThan(1.4);
  });

  test('a changed clock brings people back to standing, softly', () => {
    const clip = rigOf().prayer();
    const motion = new PersonMotion(clips, 1, 0, () => clip);
    motion.update(praying(0));
    for (let t = 0; t < 14; t += 1 / 60) motion.update(praying(t));
    expect(motion.clip).toBe('Pray');
    motion.update(praying(30));
    expect(motion.clip).toBe('Pray');
    for (let t = 30; t < 32; t += 1 / 60) motion.update(praying(t));
    const pose = createPose(clips.skeleton.names.length);
    motion.pose(pose);
    const standing = createPose(clips.skeleton.names.length);
    mixClip(standing, clip, 0, 1);
    expect(pose.pelvis[1]).toBeCloseTo(standing.pelvis[1]!, 3);
  });

  test('the clip is made once per body and people without one just stand', () => {
    const asset = standIn(clips);
    const [a, b] = ['student_m3', 'student_m3'].map((id) => {
      const rig = new PersonRig(id as PersonId);
      rig.attach(asset, clips);
      return rig;
    });
    expect(a!.prayer()).toBe(b!.prayer());
    a!.tint(new Color('#fff'), new Color('#a86'));
    const motion = new PersonMotion(clips, 1, 0);
    motion.update(praying(5));
    expect(motion.clip).toMatch(/^Idle/);
  });
});
