import { beforeAll, expect, test } from 'vitest';
import type { SkinnedMesh } from 'three';
import { Vector3 } from 'three';
import {
  CharacterRig,
  personFor,
  readPose,
  triangleCount,
} from './character-mesh';
import type { Reading } from './character-mesh';
import { DEFAULT_AVATAR, HAIR_STYLES } from '../systems/save';
import {
  ANIMATIONS,
  CharacterAnimator,
  gaits,
  locomotionPose,
  proportions,
  statePose,
} from '../systems/character';
import { PEOPLE } from '../realism/people';
import { realClips, standIn, installStandIns } from '../realism/people-fixture';
import type { ClipSet } from '../realism/people-clips';

let clips: ClipSet;
beforeAll(() => {
  clips = realClips();
  installStandIns(clips);
});

test.each(['male', 'female'] as const)(
  '%s: three LODs with decreasing detail, known before loading',
  (body) => {
    const rig = new CharacterRig(body, { ...DEFAULT_AVATAR });
    const counts = rig.levels.map((l) => triangleCount(l.geometry));
    expect(counts).toHaveLength(3);
    expect(counts[0]).toBeGreaterThan(counts[1]!);
    expect(counts[1]).toBeGreaterThan(counts[2]!);
    expect(counts[0]).toBeLessThanOrEqual(12_000);
    expect(rig.lod.levels.map((l) => l.distance)).toEqual([0, 7, 22]);
    // Hiding all but one level pins it; showing them all frees it again.
    rig.levels.forEach((l, i) => (l.visible = i === 1));
    expect(rig.forceLevel).toBe(1);
    rig.levels.forEach((l) => (l.visible = true));
    expect(rig.forceLevel).toBeUndefined();
    rig.dispose();
  },
);

test('every saved avatar has a person: hair and body choose, heights fit', () => {
  const used = new Set<string>();
  for (const body of ['male', 'female'] as const)
    for (const hair of HAIR_STYLES) {
      const id = personFor(body, { ...DEFAULT_AVATAR, hair });
      used.add(id);
      expect(id.startsWith(body === 'male' ? 'student_m' : 'student_f')).toBe(
        true,
      );
      expect(
        Math.abs(PEOPLE[id].height - proportions(body).height),
      ).toBeLessThan(0.09);
    }
  expect(used.size).toBe(8);
});

test('outfit and skin tone travel in the bone texture', () => {
  const tints = (look: Partial<typeof DEFAULT_AVATAR>) => {
    const rig = new CharacterRig('female', { ...DEFAULT_AVATAR, ...look });
    rig.attach(standIn(clips), clips);
    const mesh = rig.group.children[0] as SkinnedMesh;
    const data = mesh.skeleton.boneTexture!.image.data as unknown as number[];
    const out = Array.from(data.slice(15 * 64, 15 * 64 + 8));
    rig.dispose();
    return out;
  };
  const base = tints({});
  const outfit = tints({ outfitColor: '#a5473a' });
  const skin = tints({ skinTone: '#7a4e33' });
  expect(outfit.slice(0, 3)).not.toEqual(base.slice(0, 3));
  expect(outfit.slice(4)).toEqual(base.slice(4));
  expect(skin.slice(0, 4)).toEqual(base.slice(0, 4));
  // Darker than the default tone in every channel.
  for (let k = 4; k < 7; k += 1) expect(skin[k]).toBeLessThan(base[k]!);
});

test('computed poses are read back as the state that made them', () => {
  const out: Reading = { state: 'idle', phase: 0 };
  for (const body of ['male', 'female'] as const) {
    const p = proportions(body);
    for (const state of ANIMATIONS.filter((s) => s !== 'walk' && s !== 'run'))
      for (const t of [0.2, 0.35, 0.5, 0.65])
        // A kick is only recognisable once the leg swings forward.
        if (state !== 'kick' || t > 0.35)
          expect(readPose(statePose(p, state, t), out).state).toBe(state);
    for (const gait of ['walk', 'run'] as const)
      for (let phase = 0.02; phase < 1; phase += 0.07) {
        readPose(locomotionPose(p, gaits(p)[gait], phase), out);
        expect(out.state).toBe(gait);
        const off = Math.abs(out.phase - phase);
        expect(Math.min(off, 1 - off)).toBeLessThan(0.15);
      }
  }
});

test.each(['male', 'female'] as const)(
  '%s: a rig driven by poses sits down like one driven by states',
  (body) => {
    const rig = new CharacterRig(body, { ...DEFAULT_AVATAR });
    rig.attach(standIn(clips), clips);
    const head = new Vector3();
    rig.joint('head', head);
    const standing = head.y;
    const animator = new CharacterAnimator(proportions(body));
    const now = performance.now.bind(performance);
    let clock = 1000;
    performance.now = () => clock;
    try {
      for (let i = 0; i < 80; i += 1) {
        clock += 50;
        rig.level = 0;
        rig.applyPose(
          animator.update({
            distance: 0,
            dt: 0.05,
            grounded: true,
            action: 'sit',
          }),
        );
      }
    } finally {
      performance.now = now;
    }
    rig.joint('head', head);
    expect(head.y).toBeLessThan(standing - 0.3);
    expect(head.y).toBeGreaterThan(0.9);
    rig.dispose();
  },
);
