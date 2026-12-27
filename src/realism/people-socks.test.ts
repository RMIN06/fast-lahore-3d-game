import { beforeAll, describe, expect, test } from 'vitest';
import type { BufferGeometry, SkinnedMesh } from 'three';
import { PEOPLE, peopleSource, PersonRig, VEILED } from './people';
import type { PersonAsset, PersonId } from './people';
import type { ClipSet } from './people-clips';
import {
  installStandIns,
  openBodies,
  personFile,
  realClips,
} from './people-fixture';
import { parseSocks, shoesOf, withoutShoes } from './people-socks';
import type { SockSet, VeilSet } from './people-socks';
import { HAIR_STYLES, SKIN_TONES } from '../systems/save';
import { personFor } from '../world/character-mesh';
import { WORSHIPPERS } from '../world/npc-meshes';

/** Everybody a player can be, and the students of the campus who pray. */
const WHO = [
  ...new Set([
    ...(['male', 'female'] as const).flatMap((body) =>
      HAIR_STYLES.map((hair) =>
        personFor(body, { hair, skinTone: SKIN_TONES[0], outfitColor: '' }),
      ),
    ),
    ...Object.values(WORSHIPPERS).flat(),
  ]),
];
/** Top of a prayer mat above the floor (m). */
const MAT = 0.015;

let clips: ClipSet;
let socks: SockSet;
let veils: VeilSet;
let realPerson: (id: PersonId) => PersonAsset;
const bodies = new Map<PersonId, PersonAsset>();

beforeAll(async () => {
  clips = realClips();
  installStandIns(clips);
  socks = await peopleSource.socks(clips);
  veils = await peopleSource.veils(clips);
  realPerson = await openBodies(clips);
  for (const id of WHO) bodies.set(id, realPerson(id));
}, 60_000);

const corners = (g: BufferGeometry, r: { start: number; count: number }) =>
  Array.from(g.getIndex()!.array.slice(r.start, r.start + r.count));

describe('socks', () => {
  test('every player and everybody who prays has them, in three levels and one small file', () => {
    expect(WHO).toHaveLength(9);
    expect([...socks.keys()].sort()).toEqual([...WHO].sort());
    expect(personFile('socks').byteLength).toBeLessThan(250_000);
    for (const levels of socks.values()) {
      expect(levels).toHaveLength(3);
      const triangles = levels.map((l) => l.index.length / 3);
      expect(triangles[0]).toBeLessThan(1300);
      expect(triangles[1]).toBeLessThan(260);
      expect(triangles[2]).toBeLessThan(90);
      for (const { position, skinWeight } of levels) {
        const y = position.filter((_, i) => i % 3 === 1);
        expect(Math.min(...y)).toBeGreaterThan(MAT - 0.003);
        expect(Math.min(...y)).toBeLessThan(MAT + 0.006);
        expect(Math.max(...y)).toBeLessThan(0.36);
        for (let i = 0; i < skinWeight.length; i += 4)
          expect(skinWeight.slice(i, i + 4).reduce((a, b) => a + b, 0)).toBe(
            255,
          );
      }
    }
  });

  test('a file for another skeleton is refused', () => {
    expect(() => parseSocks(personFile('socks'), ['root'])).toThrow(/bone/);
  });

  test.each(WHO)('%s: only the shoes go, at every distance', (id) => {
    const body = bodies.get(id)!;
    const levels = socks.get(id)!;
    const isShoe = shoesOf(body.geometry);
    const { geometry, ranges } = withoutShoes(body, levels);
    const old = body.geometry.getAttribute('position').count;
    const mask = geometry.getAttribute('mask').array;
    ranges.forEach((range, level) => {
      const before = corners(body.geometry, body.ranges[level]!);
      const after = corners(geometry, range);
      const { shoes, index } = levels[level]!;
      const gone = before.length / 3 - (after.length - index.length) / 3;
      // The body has not been built anew since the socks were fitted to it.
      expect(Math.abs(gone - shoes), `shoes, level ${level}`).toBeLessThan(6);
      const kept = after.filter((v) => v < old);
      expect(kept).toEqual(
        before.filter((_, i) => {
          const t = i - (i % 3);
          return ![0, 1, 2].every((k) => isShoe(before[t + k]!));
        }),
      );
      expect(kept.some((v) => isShoe(v))).toBe(false);
      expect(after.filter((v) => v >= old)).toHaveLength(index.length);
      for (const v of after) expect(mask[v * 4 + 3]).toBe(v < old ? 0 : 255);
    });
  });

  test.each(WHO)('%s: feet rest on the mat through the whole prayer', (id) => {
    const body = bodies.get(id)!;
    const rig = new PersonRig(id, 0.4);
    rig.attach(body, clips);
    rig.level = 0;
    const { position, skinIndex, skinWeight } = socks.get(id)![0]!;
    const m = (rig.group.children[0] as SkinnedMesh).skeleton.boneMatrices;
    const lowest = () => {
      let low = 9;
      for (let v = 0; v < position.length / 3; v += 1) {
        let y = 0;
        for (let k = 0; k < 4; k += 1) {
          const b = skinIndex[v * 4 + k]! * 16;
          y +=
            (skinWeight[v * 4 + k]! / 255) *
            (m[b + 1]! * position[v * 3]! +
              m[b + 5]! * position[v * 3 + 1]! +
              m[b + 9]! * position[v * 3 + 2]! +
              m[b + 13]!);
        }
        low = Math.min(low, y);
      }
      return low;
    };
    const length = 60;
    const seen: number[] = [];
    for (let t = 0; t < length; t += 1 / 30) {
      rig.move({
        state: 'idle',
        activity: 'pray',
        distance: 0,
        dt: 1 / 30,
        prayed: t,
        prayer: length,
      });
      if (t > 2 && Math.round(t * 30) % 5 === 0) seen.push(lowest());
    }
    expect(rig.motion!.clip).toBe('Pray');
    expect(Math.min(...seen)).toBeGreaterThan(-0.005);
    expect(Math.max(...seen)).toBeLessThan(MAT + 0.012);
    rig.dispose();
  });
});

describe('a dupatta over the head', () => {
  test('for every woman without a scarf, in one small file', () => {
    expect([...veils.keys()].sort()).toEqual([...VEILED].sort());
    for (const id of WHO.filter((w) => w.startsWith('student_f')))
      expect(VEILED.has(id) || id === 'student_f4', id).toBe(true);
    expect(personFile('veils').byteLength).toBeLessThan(220_000);
  });

  test.each([...VEILED])('%s: hair, bag and neck go, the face stays', (id) => {
    const body = bodies.get(id)!;
    const isHair = (mask: ArrayLike<number>, v: number) =>
      Math.abs(mask[v * 4]! - 0.68 * 255) < 3 && mask[v * 4 + 1]! < 128;
    const { geometry, ranges } = withoutShoes(
      body,
      socks.get(id)!,
      veils.get(id)!,
    );
    const mask = geometry.getAttribute('mask').array;
    const position = geometry.getAttribute('position').array;
    ranges.forEach((range, level) => {
      const all = corners(geometry, range);
      expect(all.some((v) => isHair(mask, v))).toBe(false);
      const veil = all.filter(
        (v) => mask[v * 4 + 3] === 255 && mask[v * 4 + 2]! > 0,
      );
      expect(veil).toHaveLength(veils.get(id)![level]!.index.length);
      const y = veil.map((v) => position[v * 3 + 1]!);
      const { height } = PEOPLE[id];
      expect(Math.max(...y)).toBeGreaterThan(height - 0.02);
      expect(Math.max(...y)).toBeLessThan(height + 0.06);
      expect(Math.min(...y)).toBeLessThan(height * 0.76);
      const face = all.filter(
        (v) =>
          mask[v * 4 + 1]! > 127 &&
          position[v * 3 + 1]! > height - 0.25 &&
          position[v * 3 + 2]! < -0.05,
      );
      expect(face.length).toBeGreaterThan([600, 200, 40][level]!);
    });
  });

  test('she draws it on for the prayer and takes it off again', async () => {
    const rig = new PersonRig('student_f2', 0.3);
    const body = realPerson('student_f2');
    rig.attach(body, clips);
    rig.shoesOff = true;
    await new Promise((done) => setTimeout(done, 20));
    const mesh = rig.group.children[0] as SkinnedMesh;
    const before = body.geometry.getAttribute('position').count;
    const extra = [...socks.get('student_f2')!, ...veils.get('student_f2')!];
    expect(mesh.geometry.getAttribute('position').count).toBe(
      before + extra.reduce((n, p) => n + p.position.length / 3, 0),
    );
    rig.shoesOff = false;
    expect(mesh.geometry).toBe(body.geometry);
    rig.dispose();
  });
});

describe('taking the shoes off', () => {
  const settle = () => new Promise((done) => setTimeout(done, 20));
  const meshOf = (rig: PersonRig) => rig.group.children[0] as SkinnedMesh;

  test('socks for the prayer, shoes before and after; shared by everyone alike', async () => {
    const body = realPerson('student_m1');
    const [a, b] = [0.1, 0.2].map((seed) => new PersonRig('student_m1', seed));
    a!.shoesOff = true; // still loading
    a!.attach(body, clips);
    b!.attach(body, clips);
    expect(a!.shoesOff).toBe(false);
    await settle();
    expect(a!.shoesOff).toBe(true);
    expect(meshOf(a!).geometry).toBe(body.barefoot!.geometry);
    expect(meshOf(b!).geometry).toBe(body.geometry);
    b!.shoesOff = true;
    expect(meshOf(b!).geometry).toBe(meshOf(a!).geometry);
    a!.shoesOff = false;
    expect(meshOf(a!).geometry).toBe(body.geometry);
    let freed = 0;
    body.barefoot!.geometry.addEventListener('dispose', () => (freed += 1));
    a!.dispose();
    expect(freed).toBe(0);
    b!.dispose();
    expect(freed).toBe(1);
  });

  test('people without socks keep their shoes on, and a short prayer leaves no socks behind', async () => {
    const guard = new PersonRig('guard', 0.3);
    guard.attach(realPerson('student_m1'), clips);
    guard.shoesOff = true;
    await settle();
    expect(guard.shoesOff).toBe(false);
    const quick = new PersonRig('student_m3', 0.3);
    const body = realPerson('student_m3');
    quick.attach(body, clips);
    quick.shoesOff = true;
    quick.shoesOff = false;
    await settle();
    expect(meshOf(quick).geometry).toBe(body.geometry);
    guard.dispose();
    quick.dispose();
  });
});
