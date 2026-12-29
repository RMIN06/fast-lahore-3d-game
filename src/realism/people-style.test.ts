import { Euler, Quaternion, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { CLIP_NAMES, createPose, mixClip } from './people-clips';
import type { ClipName, PoseBuffer } from './people-clips';
import { realClips } from './people-fixture';
import { applyStyle, buildOf, PLAIN_STYLE, styleOf } from './people-style';
import type { PersonStyle } from './people-style';
import { PersonMotion } from './people-motion';
import type { MotionInput } from './people-motion';

const clips = realClips();
const { names, parents, joints } = clips.skeleton;

/** Where every bone is and how it is turned, in the space of the shared body. */
function place(pose: PoseBuffer) {
  const at = names.map(() => new Vector3());
  const turn = names.map(() => new Quaternion());
  names.forEach((_, i) => {
    turn[i]!.fromArray(pose.rotations, i * 4);
    const p = parents[i]!;
    if (p < 0) return;
    if (i === 1) at[i]!.fromArray(pose.pelvis);
    else
      at[i]!.fromArray(joints, i * 3)
        .sub(new Vector3().fromArray(joints, p * 3))
        .applyQuaternion(turn[p]!)
        .add(at[p]!);
    turn[i]!.premultiply(turn[p]!);
  });
  return {
    at: (name: string) => at[names.indexOf(name)]!,
    turn: (name: string) => turn[names.indexOf(name)]!,
  };
}
const posed = (
  name: ClipName,
  share: number,
  style: PersonStyle,
  walks: number,
  bend = 0,
) => {
  const pose = createPose(names.length);
  const clip = clips.clips[name];
  mixClip(pose, clip, share * clip.duration, 1);
  applyStyle(pose, clips, style, 1, walks, 1, bend);
  return pose;
};

const PEOPLE: [string, number][] = [
  ['student_m3', 1.8],
  ['student_m4', 1.78],
  ['student_m1', 1.76],
  ['student_m5', 1.74],
  ['student_f2', 1.6],
  ['student_f3', 1.69],
  ['teacher', 1.73],
  ['guard', 1.83],
  ['gardener', 1.66],
];
const SEEDS = [0.05, 0.31, 0.5, 0.77, 0.96];
const everyone = PEOPLE.flatMap(([person, height]) =>
  SEEDS.map((seed) => ({
    who: `${person} ${seed}`,
    style: styleOf(buildOf(person), height, seed),
  })),
);
/** Further than any real person of the game. */
const EXTREME = {
  ...PLAIN_STYLE,
  stride: 1.1,
  sway: 1.8,
  arms: 1.3,
  lean: 0.07,
  stance: 0.035,
};

describe('styles', () => {
  test('thin people are quick, heavy ones slow, tall ones take longer steps, old ones are calm', () => {
    const mean = (weight: number, height: number, age = 21, calm = false) => {
      const all = SEEDS.map((s) => styleOf({ weight, age, calm }, height, s));
      return (key: keyof PersonStyle) =>
        all.reduce((n, s) => n + s[key], 0) / all.length;
    };
    const [thin, average, heavy] = [-1, 0, 1].map((w) => mean(w, 1.72)) as [
      ReturnType<typeof mean>,
      ReturnType<typeof mean>,
      ReturnType<typeof mean>,
    ];
    for (const key of ['tempo', 'speed'] as const) {
      expect(thin(key)).toBeGreaterThan(average(key) + 0.03);
      expect(heavy(key)).toBeLessThan(average(key) - 0.05);
    }
    for (const key of ['sway', 'stance', 'sitting', 'praying'] as const)
      expect(heavy(key)).toBeGreaterThan(average(key));
    const tall = mean(0, 1.88);
    expect(tall('stride')).toBeGreaterThan(average('stride') + 0.03);
    // Fewer steps: the legs are longer as well, by about a tenth.
    expect(tall('speed') / tall('stride') / 1.09).toBeLessThan(
      average('speed') / average('stride') - 0.05,
    );
    expect(tall('bow')).toBeGreaterThan(average('bow'));
    const old = mean(0, 1.72, 66);
    const guard = mean(0, 1.72, 42, true);
    for (const calm of [old, guard]) {
      expect(calm('speed')).toBeLessThan(average('speed'));
      expect(calm('arms')).toBeLessThan(average('arms'));
    }
  });

  test('differences are small, and two people with one body are not the same', () => {
    for (const { who, style } of everyone) {
      for (const key of ['tempo', 'stride', 'speed'] as const) {
        expect(style[key], who).toBeGreaterThan(0.77);
        expect(style[key], who).toBeLessThan(1.17);
      }
      expect(style.praying, who).toBeLessThanOrEqual(1.45);
      expect(style.sitting, who).toBeLessThanOrEqual(1.6);
      expect(Math.abs(style.lean), who).toBeLessThan(0.08);
    }
    const [a, b] = [0.31, 0.77].map((s) =>
      styleOf(buildOf('student_m1'), 1.76, s),
    );
    expect(a!.stride).not.toBeCloseTo(b!.stride, 3);
  });

  test('a plain style changes nothing', () => {
    for (const name of ['Idle', 'Walk', 'Run'] as const) {
      const before = createPose(names.length);
      mixClip(before, clips.clips[name], 0.3, 1);
      const after = createPose(names.length);
      mixClip(after, clips.clips[name], 0.3, 1);
      applyStyle(after, clips, PLAIN_STYLE, 1, name === 'Idle' ? 0 : 1, 1);
      const [a, b] = [place(before), place(after)];
      for (const bone of names)
        expect(a.at(bone).distanceTo(b.at(bone)), bone).toBeLessThan(0.004);
    }
  });
});

describe('running hard', () => {
  const HARD = { ...PLAIN_STYLE, drive: 1 };
  const yaw = (q: Quaternion) => new Euler().setFromQuaternion(q, 'YXZ').y;
  const both = (name: ClipName, share: number, runs: number) => {
    const clip = clips.clips[name];
    return [PLAIN_STYLE, HARD].map((style) => {
      const pose = createPose(names.length);
      mixClip(pose, clip, share * clip.duration, 1);
      applyStyle(pose, clips, style, 1, 1, 1, 0, share, runs);
      return place(pose);
    }) as [ReturnType<typeof place>, ReturnType<typeof place>];
  };

  test('shoulders against the hips, knees up, elbows bent; feet on the ground stay and the eyes look ahead', () => {
    let twist = 0,
      knee = 0,
      elbow = 0;
    for (let i = 0; i < 24; i += 1) {
      const [a, b] = both('Run', i / 24, 1);
      const across = (p: typeof a) =>
        yaw(p.turn('spine_03')) - yaw(p.turn('pelvis'));
      twist = Math.max(twist, Math.abs(across(b) - across(a)));
      for (const side of ['l', 'r']) {
        const ball = `ball_${side}`;
        if (a.at(ball).y < 0.022)
          expect(
            a.at(ball).distanceTo(b.at(ball)),
            `${i} ${ball}`,
          ).toBeLessThan(0.004);
        knee = Math.max(knee, b.at(`calf_${side}`).y - a.at(`calf_${side}`).y);
        // The hand is nearer to the shoulder: the elbow is bent further.
        const span = (p: typeof a) =>
          p.at(`hand_${side}`).distanceTo(p.at(`upperarm_${side}`));
        elbow = Math.max(elbow, span(a) - span(b));
      }
      expect(
        Math.abs(yaw(b.turn('head')) - yaw(a.turn('head'))),
        `head ${i}`,
      ).toBeLessThan(0.06);
    }
    expect(twist).toBeGreaterThan(0.15);
    expect(twist).toBeLessThan(0.25);
    expect(knee).toBeGreaterThan(0.05);
    expect(elbow).toBeGreaterThan(0.02);
  });

  test('walking is as recorded, and so is everybody with a plain style', () => {
    for (let i = 0; i < 8; i += 1) {
      const [a, b] = both('Walk', i / 8, 0);
      for (const bone of names)
        expect(a.at(bone).distanceTo(b.at(bone)), bone).toBeLessThan(1e-6);
    }
    for (const { style } of everyone) {
      expect(style.drive).toBeGreaterThanOrEqual(0.2);
      expect(style.drive).toBeLessThanOrEqual(1);
    }
    // The young run harder than the old and those on duty.
    const of = (who: string) => styleOf(buildOf(who), 1.74, 0.5).drive;
    expect(of('student_m1')).toBeGreaterThan(of('gardener') + 0.3);
    expect(of('student_m1')).toBeGreaterThan(of('guard') + 0.2);
  });
});

describe('feet', () => {
  test.each(['Walk', 'Jog', 'Run'] as const)(
    'planted feet do not slide: %s',
    (name) => {
      const clip = clips.clips[name];
      const cycle = clip.speed * clip.duration;
      const STEPS = 60;
      for (const { who, style } of [
        ...everyone,
        { who: 'extreme', style: EXTREME },
      ]) {
        const slide = (s: PersonStyle) => {
          let most = 0;
          for (const side of ['l', 'r'] as const) {
            let last: Vector3 | undefined;
            for (let i = 0; i <= STEPS; i += 1) {
              const ball = place(posed(name, i / STEPS, s, 1)).at(
                `ball_${side}`,
              );
              // On the ground, walking forward (-z) by the length of this step.
              const world = ball.clone();
              world.z -= (i / STEPS) * cycle * s.stride;
              if (last && ball.y < 0.022)
                most = Math.max(
                  most,
                  Math.hypot(world.x - last.x, world.z - last.z),
                );
              last = ball.y < 0.022 ? world : undefined;
            }
          }
          return most;
        };
        // Hardly more than in the plain clip, whose planned feet nearly stand still.
        expect(slide(style), who).toBeLessThan(
          slide({ ...PLAIN_STYLE }) * Math.max(style.stride, 1) + 0.0035,
        );
      }
    },
    60_000,
  );

  test('soles keep their height and direction, knees bend forward, legs keep their length', () => {
    for (const name of ['Walk', 'Run', 'Idle', 'IdleShift', 'Talk'] as const) {
      const walks = name === 'Walk' || name === 'Run' ? 1 : 0;
      for (const { who, style } of [
        ...everyone,
        { who: 'extreme', style: EXTREME },
      ])
        for (let i = 0; i < 12; i += 1) {
          const before = place(posed(name, i / 12, { ...PLAIN_STYLE }, walks));
          const after = place(posed(name, i / 12, style, walks));
          for (const side of ['l', 'r']) {
            const [foot, ball, knee, hip] = ['foot', 'ball', 'calf', 'thigh'];
            expect(
              Math.abs(
                after.at(`${ball}_${side}`).y - before.at(`${ball}_${side}`).y,
              ),
              `${who} ${name} ${i}`,
            ).toBeLessThan(0.004);
            expect(
              after
                .turn(`${foot}_${side}`)
                .angleTo(before.turn(`${foot}_${side}`)),
            ).toBeLessThan(0.004);
            // How far the knee is in front of the line from hip to ankle.
            const bend = (body: typeof after) => {
              const h = body.at(`${hip}_${side}`),
                a = body.at(`${foot}_${side}`),
                k = body.at(`${knee}_${side}`);
              return h.clone().lerp(a, (h.y - k.y) / (h.y - a.y)).z - k.z;
            };
            const h = after.at(`${hip}_${side}`),
              a = after.at(`${foot}_${side}`);
            if (h.y - a.y > 0.5)
              expect(bend(after)).toBeGreaterThan(
                Math.min(bend(before), 0) - 0.02,
              );
          }
          // Heavier people stand wider, never crossed.
          expect(after.at('foot_r').x - after.at('foot_l').x).toBeGreaterThan(
            0.02,
          );
        }
    }
  });

  test('nothing jumps while a style comes in', () => {
    for (const name of CLIP_NAMES.filter((n) => /Idle|Walk/.test(n))) {
      let last = place(posed(name, 0.2, EXTREME, 0));
      for (let i = 1; i <= 20; i += 1) {
        const now = place(posed(name, 0.2, EXTREME, i / 20));
        for (const bone of ['pelvis', 'foot_l', 'foot_r', 'head', 'hand_l'])
          expect(now.at(bone).distanceTo(last.at(bone))).toBeLessThan(0.01);
        last = now;
      }
    }
  });

  test('a bend towards somebody shorter keeps the eyes up', () => {
    const plain = place(posed('Talk', 0.3, { ...PLAIN_STYLE }, 0));
    const bent = place(posed('Talk', 0.3, { ...PLAIN_STYLE }, 0, 0.1));
    expect(bent.at('head').z).toBeLessThan(plain.at('head').z - 0.03);
    expect(bent.at('foot_l').distanceTo(plain.at('foot_l'))).toBeLessThan(
      0.004,
    );
  });
});

describe('people who move in their own style', () => {
  const DT = 1 / 60;
  const step = (
    motion: PersonMotion,
    input: Partial<MotionInput>,
    pose: PoseBuffer,
  ) => {
    motion.update({ state: 'idle', distance: 0, dt: DT, ...input });
    motion.pose(pose);
    return place(pose);
  };

  test('feet that carry weight stay where they are, at the speed of each', () => {
    const pose = createPose(names.length);
    const slide = (style: PersonStyle) => {
      const motion = new PersonMotion(clips, 1, 0.3, undefined, style);
      const speed = 1.3 * style.speed;
      let z = 0,
        most = 0;
      const last: (Vector3 | undefined)[] = [undefined, undefined];
      for (let t = 0; t < 4; t += DT) {
        z -= speed * DT;
        const body = step(
          motion,
          { state: 'walk', distance: speed * DT },
          pose,
        );
        ['ball_l', 'ball_r'].forEach((name, i) => {
          const ball = body.at(name).clone();
          const low = ball.y < 0.02;
          ball.z += z;
          if (low && last[i] && t > 1)
            most = Math.max(most, last[i].distanceTo(ball) / DT);
          last[i] = low ? ball : undefined;
        });
      }
      return most;
    };
    const plain = slide({ ...PLAIN_STYLE });
    // Metres per second, next to about 1.3 of the walk itself.
    for (const { who, style } of everyone)
      expect(slide(style), who).toBeLessThan(plain + 0.1);
  });

  test('nothing jumps from walking to standing, sitting down and getting up', () => {
    const pose = createPose(names.length);
    const most = (style: PersonStyle) => {
      const motion = new PersonMotion(clips, 1, 0.3, undefined, style);
      let far = 0;
      let last: Vector3[] | undefined;
      for (let t = 0; t < 12; t += DT) {
        const state = t < 2 ? 'walk' : t > 4 && t < 8 ? 'sit' : 'idle';
        const body = step(
          motion,
          { state, distance: state === 'walk' ? 1.3 * style.speed * DT : 0 },
          pose,
        );
        const now = ['pelvis', 'head', 'hand_l', 'foot_l', 'foot_r'].map((n) =>
          body.at(n).clone(),
        );
        now.forEach((p, i) => {
          if (last) far = Math.max(far, p.distanceTo(last[i]!));
        });
        last = now;
      }
      return far;
    };
    const plain = most({ ...PLAIN_STYLE });
    for (const { who, style } of everyone.filter((_, i) => i % 5 === 2))
      expect(most(style), who).toBeLessThan(plain * 1.25);
  });

  test('a heavy man takes longer to sit down than a thin one', () => {
    const pose = createPose(names.length);
    const takes = (person: string, height: number) => {
      const style = styleOf(buildOf(person), height, 0.5);
      const motion = new PersonMotion(clips, 1, 0.3, undefined, style);
      for (let t = 0; t < 1; t += DT) step(motion, {}, pose);
      let t = 0;
      while (motion.clip !== 'SitIdle' && t < 9) {
        step(motion, { state: 'sit' }, pose);
        t += DT;
      }
      return t;
    };
    const thin = takes('student_m4', 1.78);
    expect(thin).toBeLessThan(3);
    expect(takes('student_m5', 1.74)).toBeGreaterThan(thin * 1.25);
  });
});
