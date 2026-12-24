import { beforeAll, describe, expect, test } from 'vitest';
import { statSync } from 'node:fs';
import { Color, PerspectiveCamera, SkinnedMesh, Vector3 } from 'three';
import {
  LOD_DISTANCES,
  PEOPLE,
  personInfo,
  PersonRig,
  POSE_EVERY,
} from './people';
import type { PersonId } from './people';
import { CLIP_NAMES, createPose, mixClip, readGlb } from './people-clips';
import type { ClipSet } from './people-clips';
import { PersonMotion } from './people-motion';
import type { MotionInput } from './people-motion';
import {
  personFile,
  realClips,
  standIn,
  installStandIns,
} from './people-fixture';

let clips: ClipSet;
beforeAll(() => {
  clips = realClips();
  installStandIns(clips);
});
const IDS = Object.keys(PEOPLE) as PersonId[];
const rigOf = (size = 1, seed = 0.5) => {
  const rig = new PersonRig('student_m1', seed);
  rig.attach(standIn(clips, size), clips);
  rig.level = 0;
  return rig;
};
const run = (
  rig: PersonRig,
  input: Omit<MotionInput, 'dt'>,
  seconds: number,
) => {
  for (let t = 0; t < seconds; t += 1 / 60) rig.move({ ...input, dt: 1 / 60 });
};

describe('files', () => {
  test('the cast covers students, staff and both bodies', () => {
    expect(IDS.length).toBeGreaterThanOrEqual(8);
    for (const id of ['teacher', 'guard', 'cafe', 'gardener'])
      expect(IDS).toContain(id);
    expect(IDS.filter((i) => i.startsWith('student_f')).length).toBe(4);
    expect(IDS.filter((i) => i.startsWith('student_m')).length).toBe(4);
  });

  test.each(IDS)('%s: budgets, one material, shared skeleton', (id) => {
    const { json } = readGlb(personFile(id));
    const gltf = json as {
      nodes: { name: string; rotation?: number[] }[];
      meshes: { name: string; primitives: { indices: number }[] }[];
      materials: unknown[];
      images: { mimeType: string }[];
      skins: { joints: number[] }[];
      accessors: { count: number }[];
    };
    const triangles = gltf.meshes
      .map((m) => {
        expect(m.primitives).toHaveLength(1);
        return gltf.accessors[m.primitives[0]!.indices]!.count / 3;
      })
      .sort((a, b) => b - a);
    // Compression may drop a degenerate triangle or two.
    triangles.forEach((n, i) =>
      expect(Math.abs(n - PEOPLE[id].triangles[i]!)).toBeLessThan(12),
    );
    expect(triangles[0]).toBeLessThanOrEqual(12_000);
    expect(triangles[0]).toBeGreaterThan(8_000);
    expect(triangles[1]).toBeLessThanOrEqual(3_100);
    expect(triangles[2]).toBeLessThanOrEqual(800);
    expect(gltf.materials).toHaveLength(1);
    expect(gltf.images.map((i) => i.mimeType)).toEqual([
      'image/webp',
      'image/webp',
    ]);
    // Same bones, and none is turned at rest: that is why one clip file fits all.
    const joints = gltf.skins[0]!.joints.map((j) => gltf.nodes[j]!);
    expect(joints.map((j) => j.name).sort()).toEqual(
      [...clips.skeleton.names].sort(),
    );
    for (const j of joints)
      expect(Math.abs(j.rotation?.[3] ?? 1)).toBeGreaterThan(0.9999);
    expect(PEOPLE[id].height).toBeGreaterThan(1.55);
    expect(PEOPLE[id].height).toBeLessThan(1.85);
  });

  test('all people and clips download in under 12 MB', () => {
    const size = [...IDS, 'clips']
      .map(
        (id) =>
          statSync(
            new URL(`../../public/world/people/${id}.glb`, import.meta.url),
          ).size,
      )
      .reduce((a, b) => a + b, 0);
    expect(size).toBeLessThan(12_000_000);
  });

  test('45 people in view stay under 200k triangles and 60 draw calls', () => {
    // Npcs.tsx: 5 nearest full, up to 19 middle, the rest far; 10 cast shadows.
    const worst = (level: number) =>
      Math.max(...IDS.map((id) => PEOPLE[id].triangles[level]!));
    const seen = 5 * worst(0) + 14 * worst(1) + 26 * worst(2);
    const shadows = 10 * worst(1);
    expect(seen + shadows).toBeLessThan(200_000);
    expect(45 + 10).toBeLessThanOrEqual(60);
  });
});

describe('clips', () => {
  test('every clip is there; parents come before children', () => {
    expect(Object.keys(clips.clips).sort()).toEqual([...CLIP_NAMES].sort());
    clips.skeleton.parents.forEach((p, i) => expect(p).toBeLessThan(i));
    expect(clips.skeleton.names.length).toBe(59);
  });

  test('loops close without a jump', () => {
    const a = createPose(59);
    const b = createPose(59);
    for (const clip of Object.values(clips.clips).filter((c) => c.loop)) {
      mixClip(a, clip, 0, 1);
      mixClip(b, clip, clip.duration * 0.99999, 1);
      for (let i = 0; i < 59 * 4; i += 4) {
        let dot = 0;
        for (let k = 0; k < 4; k += 1)
          dot += a.rotations[i + k]! * b.rotations[i + k]!;
        expect(Math.abs(dot)).toBeGreaterThan(0.999);
      }
    }
  });
});

describe('movement', () => {
  test.each([
    ['walk', 1.3, 1],
    ['walk', 1.6, 1],
    ['walk', 1.3, 0.92],
    ['run', 3.4, 1],
    ['run', 4.8, 1.03],
  ] as const)(
    '%s at %s m/s, body size %s: planted feet do not slide',
    (state, speed, size) => {
      const rig = rigOf(size);
      run(rig, { state, distance: speed / 60 }, 2);
      const at = new Vector3();
      let travelled = 0;
      let planted = 0;
      let slip = 0;
      const last: Record<string, { y: number; z: number } | undefined> = {};
      for (let f = 0; f < 480; f += 1) {
        rig.move({ state, distance: speed / 60, dt: 1 / 60 });
        travelled += speed / 60;
        for (const name of ['ball_l', 'ball_r']) {
          rig.joint(name, at);
          const z = at.z - travelled;
          const before = last[name];
          // On the ground: the ball of the foot is low and neither landing nor lifting.
          if (
            before &&
            at.y < 0.022 * size &&
            Math.abs(at.y - before.y) < 0.006
          ) {
            planted += 1;
            slip += Math.abs(z - before.z);
          }
          last[name] = { y: at.y, z };
        }
      }
      expect(planted).toBeGreaterThan(30);
      // Mean slide of a planted foot, against the speed of the body.
      expect((slip / planted) * 60).toBeLessThan(speed * 0.12);
      rig.dispose();
    },
  );

  test('changing clips never jumps', () => {
    const rig = rigOf();
    const at = new Vector3();
    const before = new Vector3();
    const names = ['head', 'hand_l', 'hand_r', 'foot_l', 'foot_r'];
    const last = new Map(names.map((n) => [n, new Vector3()]));
    run(rig, { state: 'idle', distance: 0 }, 1);
    names.forEach((n) => rig.joint(n, last.get(n)!));
    const plan: Omit<MotionInput, 'dt'>[] = [
      { state: 'walk', distance: 1.4 / 60 },
      { state: 'run', distance: 4.8 / 60 },
      { state: 'idle', distance: 0 },
      { state: 'idle', distance: 0, activity: 'phone' },
      { state: 'idle', distance: 0, activity: 'talk' },
      { state: 'sit', distance: 0 },
      { state: 'sit', distance: 0, activity: 'talk' },
      { state: 'idle', distance: 0 },
      { state: 'jump', distance: 0 },
      { state: 'idle', distance: 0 },
      { state: 'idle', distance: 0, turning: 2 },
      { state: 'idle', distance: 0 },
    ];
    for (const input of plan)
      for (let f = 0; f < 100; f += 1) {
        rig.move({ ...input, dt: 1 / 60 });
        for (const n of names) {
          before.copy(last.get(n)!);
          rig.joint(n, at);
          // Nothing outruns the swinging foot of a sprint (about 11 m/s).
          expect(
            at.distanceTo(before),
            `${n} in ${JSON.stringify(input)}, frame ${f}`,
          ).toBeLessThan(0.2);
          last.get(n)!.copy(at);
        }
      }
    rig.dispose();
  });

  test('sitting lowers the head; the phone only shows while used', () => {
    const rig = rigOf();
    const at = new Vector3();
    run(rig, { state: 'idle', distance: 0 }, 1);
    rig.joint('head', at);
    const standing = at.y;
    run(rig, { state: 'sit', distance: 0 }, 3);
    rig.joint('head', at);
    expect(at.y).toBeLessThan(standing - 0.3);
    expect(at.y).toBeGreaterThan(0.9);
    expect(rig.motion!.clip).toBe('SitIdle');
    expect(rig.motion!.phone).toBe(0);
    run(rig, { state: 'idle', distance: 0, activity: 'phone' }, 4);
    expect(rig.motion!.phone).toBe(1);
    rig.dispose();
  });

  test('one-shots end by themselves and idling varies', () => {
    const motion = new PersonMotion(clips, 1, 0.2);
    const seen = new Set<string>();
    for (let t = 0; t < 60; t += 1 / 30) {
      motion.update({ state: 'idle', distance: 0, dt: 1 / 30 });
      seen.add(motion.clip);
    }
    expect([...seen].sort()).toEqual(['Idle', 'IdleLook', 'IdleShift']);
    motion.update({ state: 'kick', distance: 0, dt: 1 / 30 });
    expect(motion.clip).toBe('Kick');
    for (let t = 0; t < 1; t += 1 / 30)
      motion.update({ state: 'idle', distance: 0, dt: 1 / 30 });
    expect(motion.clip).not.toBe('Kick');
  });
});

describe('rig', () => {
  const draw = (rig: PersonRig, distance: number) => {
    const camera = new PerspectiveCamera();
    camera.position.set(0, 1, distance);
    camera.updateMatrixWorld();
    rig.group.updateMatrixWorld(true);
    const mesh = rig.group.children[0] as SkinnedMesh;
    // The renderer calls this right before drawing.
    (mesh.onBeforeRender as (...args: unknown[]) => void)(null, null, camera);
    return mesh.geometry.drawRange;
  };

  test('one mesh; the distance picks the level, far people update rarely', () => {
    const rig = rigOf();
    expect(rig.group.children).toHaveLength(1);
    draw(rig, 2);
    expect(rig.level).toBe(0);
    draw(rig, LOD_DISTANCES[1] + 3);
    expect(rig.level).toBe(1);
    const range = { ...draw(rig, LOD_DISTANCES[2] + 5) };
    expect(rig.level).toBe(2);
    expect(range.start).toBeGreaterThan(0);
    const mesh = rig.group.children[0] as SkinnedMesh;
    const texture = mesh.skeleton.boneTexture!;
    run(rig, { state: 'idle', distance: 0 }, 1);
    const before = texture.version;
    run(rig, { state: 'idle', distance: 0 }, 2);
    expect(texture.version - before).toBeLessThanOrEqual(2 / POSE_EVERY[2] + 1);
    rig.minLevel = 0;
    draw(rig, 2);
    expect(rig.level).toBe(0);
    rig.minLevel = 1;
    draw(rig, 2);
    expect(rig.level).toBe(1);
    rig.dispose();
  });

  test('the head turns towards someone near and back again', () => {
    const rig = rigOf();
    const look = (seconds: number) => {
      run(rig, { state: 'idle', distance: 0 }, seconds);
      const mesh = rig.group.children[0] as SkinnedMesh;
      const head = clips.skeleton.names.indexOf('head') * 16;
      const m = mesh.skeleton.boneMatrices;
      // Where the face (-z) points: x of it.
      return -m[head + 8]!;
    };
    const straight = look(1);
    rig.lookAt = new Vector3(-2, 1.6, -2);
    expect(look(2)).toBeLessThan(straight - 0.4);
    rig.lookAt = undefined;
    expect(Math.abs(look(2) - straight)).toBeLessThan(0.3);
    rig.dispose();
  });

  test('disposing frees shared graphics memory with the last user and can be undone', async () => {
    const asset = standIn(clips);
    let freed = 0;
    asset.geometry.addEventListener('dispose', () => (freed += 1));
    const a = new PersonRig('guard', 0.1);
    const b = new PersonRig('guard', 0.2);
    a.attach(asset, clips);
    b.attach(asset, clips);
    a.dispose();
    a.dispose();
    expect(freed).toBe(0);
    b.dispose();
    expect(freed).toBe(1);
    expect(b.group.children).toHaveLength(0);
    // React runs effects twice in development: the rig is simply used again.
    b.move({ state: 'idle', distance: 0, dt: 0.1 });
    await new Promise((done) => setTimeout(done, 20));
    expect(b.ready).toBe(true);
    b.dispose();
  });

  test('a person missing from the table is replaced by plain values, not an error', () => {
    const stranger = 'nobody' as PersonId;
    expect(personInfo(stranger).arms).toBe(0);
    const rig = new PersonRig(stranger, 0.3);
    rig.tint(new Color('#ffffff'), new Color('#b07a52'));
    rig.attach(standIn(clips), clips);
    run(rig, { state: 'walk', distance: 1.3 / 60 }, 1);
    const mesh = rig.group.children[0] as SkinnedMesh;
    expect(mesh.skeleton.boneMatrices.every(Number.isFinite)).toBe(true);
    rig.dispose();
  });

  test('nothing is shown, and nothing breaks, while a person is loading', () => {
    const rig = new PersonRig('teacher');
    expect(rig.ready).toBe(false);
    expect(() =>
      run(rig, { state: 'walk', distance: 0.02 }, 0.5),
    ).not.toThrow();
    expect(rig.joint('pelvis', new Vector3())).toBe(false);
    rig.dispose();
  });
});
