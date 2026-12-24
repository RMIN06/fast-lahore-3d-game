import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import { Vector3 } from 'three';
import { actSpec } from './acts';
import type { ActName } from './acts';
import { STUDY_ACTS } from './acts/study';
import { PersonRig } from './people';
import { mixClip, parseMotions } from './people-clips';
import type { Clip, ClipSet } from './people-clips';
import { installStandIns, realClips, standIn } from './people-fixture';
import { TABLE_TOP } from './people-reach';

let clips: ClipSet;
let pack: Readonly<Record<string, Clip>>;
beforeAll(() => {
  clips = realClips();
  installStandIns(clips);
  const file = readFileSync(
    new URL('../../public/world/people/acts-study.glb', import.meta.url),
  );
  pack = parseMotions(new Uint8Array(file).buffer).clips;
});

/** Everything PersonRig keeps to itself that a picture of one moment needs. */
interface Inner {
  pose: Parameters<typeof mixClip>[0];
  lift: number;
  reach: {
    apply: (
      pose: Inner['pose'],
      side: 'l' | 'r',
      amount: number,
      lift: number,
    ) => void;
  };
  solve: () => void;
}

function sitter(size: number, person = 'student_m1') {
  const rig = new PersonRig(person as 'student_m1', 0.4);
  rig.attach(standIn(clips, size), clips);
  const inner = rig as unknown as Inner;
  return {
    rig,
    /** Where a hand is at this second of an act. */
    hand(act: ActName, second: number, side: 'l' | 'r', lift = 0, amount = 1) {
      mixClip(inner.pose, pack[actSpec(act)!.clip]!, second, 1);
      inner.reach.apply(inner.pose, side, amount, lift);
      inner.solve();
      const at = new Vector3();
      expect(rig.joint(`hand_${side}`, at)).toBe(true);
      return at;
    },
  };
}

const atTable = Object.entries(STUDY_ACTS).filter(([, spec]) => spec.reach);

describe('hands at a table', () => {
  test('small and tall people have their wrists where the clip has them', () => {
    const usual = sitter(1);
    for (const size of [0.91, 0.96, 1.04]) {
      const other = sitter(size);
      let apart = 0;
      for (const [name, { reach }] of atTable)
        for (const side of ['l', 'r'] as const)
          if (reach!.includes(side))
            for (const second of [0.3, 1.7, 3.1]) {
              const act = name as ActName;
              const a = usual.hand(act, second, side);
              const b = other.hand(act, second, side);
              apart = Math.max(apart, a.distanceTo(b));
              expect(
                a.distanceTo(b),
                `${name} ${side} ${second}, body ${size}`,
              ).toBeLessThan(0.05);
              // Without it they are further off, or as good.
              const c = other.hand(act, second, side, 0, 0);
              expect(c.distanceTo(a)).toBeGreaterThan(b.distanceTo(a) - 0.01);
            }
      expect(apart).toBeLessThan(0.05);
      other.rig.dispose();
    }
    usual.rig.dispose();
  });

  test('a lower table takes the hands down with it', () => {
    const { rig, hand } = sitter(0.95);
    const before = hand('study.write', 1, 'r').y;
    expect(before).toBeGreaterThan(TABLE_TOP);
    const after = hand('study.write', 1, 'r', -0.045).y;
    expect(before - after).toBeCloseTo(0.045, 2);
    rig.dispose();
  });

  test('the fingers that type are over the keys, never in the table', () => {
    const { rig, hand } = sitter(0.94);
    const tip = new Vector3();
    for (const act of ['study.type', 'study.typeTwo', 'study.typeOne'] as const)
      for (let second = 0; second < 5; second += 0.1) {
        hand(act, second, 'r');
        rig.joint('index_03_r', tip);
        expect(tip.y, `${act} ${second}`).toBeGreaterThan(TABLE_TOP + 0.015);
        expect(tip.y, `${act} ${second}`).toBeLessThan(TABLE_TOP + 0.13);
        expect(-tip.z, `${act} ${second}`).toBeGreaterThan(0.36);
        expect(-tip.z, `${act} ${second}`).toBeLessThan(0.53);
      }
    rig.dispose();
  });
});
