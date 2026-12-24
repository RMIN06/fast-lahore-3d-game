import { beforeAll, describe, expect, test, vi } from 'vitest';
import { Group, Matrix4, Vector3 } from 'three';
import type { Mesh } from 'three';
import { actNames, actSource, actSpec, forgetPacks } from './acts';
import type { HeldSpec } from './acts';
import { CAFE_ACTS, SPREADS } from './acts/cafe';
import { heldMaker, HeldThings } from './held';
import { PersonRig } from './people';
import type { PersonId } from './people';
import { parseMotions } from './people-clips';
import type { ClipSet } from './people-clips';
import { personFile, realClips, standIn } from './people-fixture';
import people from './people.json';

// Does a cup really go from the table to the lips, on every body? The clips are
// made for one body, people-fit.ts bends the arms for the others.

const pack = personFile('acts-cafe');
let clips: ClipSet;
beforeAll(() => {
  clips = realClips();
  forgetPacks();
  actSource.load = () => Promise.resolve(pack.slice(0));
});

/** The real joints of a body, read from its file. */
function jointsOf(id: string): Float32Array {
  const b = Buffer.from(personFile(id));
  const size = b.readUInt32LE(12);
  const gltf = JSON.parse(b.toString('utf8', 20, 20 + size)) as {
    nodes: { name?: string; translation?: number[]; children?: number[] }[];
  };
  const { names } = clips.skeleton;
  const out = new Float32Array(names.length * 3);
  const walk = (i: number, at: number[]) => {
    const node = gltf.nodes[i]!;
    const p = at.map((v, k) => v + (node.translation?.[k] ?? 0));
    const bone = names.indexOf(node.name ?? '');
    if (bone >= 0) out.set(p, bone * 3);
    node.children?.forEach((c) => walk(c, p));
  };
  const child = new Set(gltf.nodes.flatMap((n) => n.children ?? []));
  gltf.nodes.forEach((_, i) => !child.has(i) && walk(i, [0, 0, 0]));
  return out;
}

const STEP = 1 / 30;
const BODIES = (Object.keys(people) as PersonId[]).filter(
  (id) => !['guard', 'gardener'].includes(id),
);

/** Someone sitting still, whose pack is there. */
async function guest(id: PersonId) {
  const rig = new PersonRig(id, 0.3);
  rig.attach({ ...standIn(clips), joints: jointsOf(id) }, clips);
  rig.minLevel = 0;
  rig.level = 0;
  const sit = (act: keyof typeof CAFE_ACTS | undefined, actTime?: number) =>
    rig.move({ state: 'sit', distance: 0, dt: STEP, act, actTime });
  for (let i = 0; i < 30; i += 1) sit(undefined);
  sit('cafe.sip', 0);
  await vi.waitUntil(() => {
    sit('cafe.sip', 0);
    return rig.motion?.clip === 'act:cafe.sip';
  });
  for (let i = 0; i < 40; i += 1) sit(undefined);
  return { rig, sit };
}
const at = new Matrix4(),
  hand = new Vector3(),
  mouth = new Vector3();

test('every act of the pack has its clip, and nothing in the pack is left over', () => {
  const file = parseMotions(pack.slice(0));
  const used = new Set(Object.values(CAFE_ACTS).map((a) => a.clip));
  expect(Object.keys(file.clips).sort()).toEqual([...used].sort());
  expect(actNames()).toEqual(expect.arrayContaining(Object.keys(CAFE_ACTS)));
  expect(pack.byteLength).toBeLessThan(400 * 1024);
});

test('things on the table exist and stand on it, within reach', () => {
  for (const [meal, stages] of Object.entries(SPREADS))
    for (const { thing, hand: where, at: spot, turn } of stages.flat()) {
      expect(heldMaker(thing), `${meal}: ${thing}`).toBeDefined();
      expect(where).toBe('seat');
      const shape = heldMaker(thing)!();
      const [a, b, c] = (turn ?? [0, 0, 0]).map((d) => (d * Math.PI) / 180);
      shape.rotateZ(c!).rotateY(b!).rotateX(a!);
      shape.computeBoundingBox();
      const low = spot![1] + shape.boundingBox!.min.y;
      expect(low, `${meal}: ${thing} stands`).toBeGreaterThan(0.748);
      expect(low, `${meal}: ${thing} stands`).toBeLessThan(0.79);
      expect(Math.hypot(spot![0], spot![2])).toBeLessThan(0.6);
      shape.dispose();
    }
});

describe.each(BODIES)('%s', (id) => {
  test('takes the cup where it stands, drinks at the mouth, puts it back', async () => {
    const { rig, sit } = await guest(id);
    const spec = actSpec('cafe.sip')!.held as HeldSpec[];
    const [table, held] = [spec[0]!, spec[1]!];
    const cup = new Vector3(...table.at!);
    let nearest = Infinity;
    for (let t = 0; t < 7; t += STEP) {
      sit('cafe.sip', t);
      rig.grip('r', at);
      hand.setFromMatrixPosition(at);
      if (Math.abs(t - held.from!) < STEP || Math.abs(t - held.until!) < STEP)
        expect(hand.distanceTo(cup), `at ${t.toFixed(2)} s`).toBeLessThan(
          0.012,
        );
      if (t < held.from! || t > held.until!) continue;
      // The rim of the cup on the side of the face.
      rig.joint('jaw', mouth);
      const middle = new Vector3(0, 0.035, -0.066).applyMatrix4(at);
      nearest = Math.min(nearest, middle.distanceTo(mouth));
    }
    // From the jaw joint to the lips it is about 9 cm, half a cup is 4 cm.
    expect(nearest).toBeGreaterThan(0.08);
    expect(nearest).toBeLessThan(0.15);
    rig.dispose();
  });

  test('eats with the right hand, and no hand goes through the table', async () => {
    const { rig, sit } = await guest(id);
    for (const act of [
      'cafe.samosa',
      'cafe.rice',
      'cafe.roti',
      'cafe.warm',
    ] as const) {
      const { duration } = parseMotions(pack.slice(0)).clips[
        CAFE_ACTS[act].clip
      ]!;
      let nearest = Infinity;
      const before = { l: 0, r: 0 };
      for (let t = 0; t < duration - 0.4; t += STEP) {
        sit(act, t);
        rig.joint('jaw', mouth);
        for (const side of ['l', 'r'] as const) {
          rig.grip(side, at);
          hand.setFromMatrixPosition(at);
          const eats = side === 'r';
          if (eats) nearest = Math.min(nearest, hand.distanceTo(mouth));
          else if (act !== 'cafe.warm')
            expect(hand.distanceTo(mouth)).toBeGreaterThan(0.2);
          // Up and down before the edge of the table (0.29 m ahead), not through it.
          const { y } = hand;
          if ((y - 0.755) * (before[side] - 0.755) < 0)
            expect(-hand.z, `${act}, ${side}, ${t}`).toBeLessThan(0.33);
          before[side] = y;
        }
      }
      expect(nearest, act).toBeLessThan(0.26);
      for (let i = 0; i < 30; i += 1) sit(undefined);
    }
    rig.dispose();
  });
});

test('everything is eaten and drunk with the right hand', async () => {
  const { rig } = await guest('student_m1' as PersonId);
  /** Nothing goes to the mouth in these. */
  const talks = ['cafe.tell', 'cafe.stir', 'cafe.paper', 'cafe.paper-talk'];
  for (const [act, spec] of Object.entries(CAFE_ACTS)) {
    const held: readonly HeldSpec[] = [spec.held].flat();
    expect(held.length, act).toBeGreaterThan(0);
    // On the table or in the right hand, never in the left.
    for (const h of held) expect(['seat', 'r'], act).toContain(h.hand);
    expect(
      held.some((h) => h.hand === 'r'),
      act,
    ).toBe(true);
    const state = spec.posture === 'sit' ? 'sit' : 'idle';
    const move = (name?: string, actTime?: number) =>
      rig.move({
        state,
        distance: 0,
        dt: STEP,
        act: name as keyof typeof CAFE_ACTS | undefined,
        actTime,
      });
    for (let i = 0; i < 40; i += 1) move();
    const { duration } = parseMotions(pack.slice(0)).clips[spec.clip]!;
    const nearest = { l: Infinity, r: Infinity };
    for (let t = 0; t < duration - 0.4; t += STEP) {
      move(act, t);
      if (t < 0.5) continue;
      rig.joint('jaw', mouth);
      for (const side of ['l', 'r'] as const) {
        rig.grip(side, at);
        nearest[side] = Math.min(
          nearest[side],
          hand.setFromMatrixPosition(at).distanceTo(mouth),
        );
      }
    }
    if (!talks.includes(act)) expect(nearest.r, act).toBeLessThan(0.26);
    // Both hands warm themselves on one cup; the right one holds it.
    if (act === 'cafe.warm') continue;
    expect(nearest.l, act).toBeGreaterThan(0.25);
    expect(nearest.r, act).toBeLessThan(nearest.l);
  }
  rig.dispose();
});

test('an act for a body is made once and quickly', async () => {
  const { rig, sit } = await guest('student_f1' as PersonId);
  const begin = performance.now();
  sit('cafe.rice', 0);
  expect(performance.now() - begin).toBeLessThan(60);
  rig.dispose();
});

test('things are plain meshes that share one shape, with nothing to upload each frame', async () => {
  const { rig, sit } = await guest('student_f1' as PersonId);
  const parent = new Group();
  const things = new HeldThings(parent);
  const frame = (guests: number) => {
    sit(undefined);
    things.begin();
    for (let i = 0; i < guests; i += 1) things.add(rig, SPREADS.rice[0]);
    things.end();
    parent.updateMatrixWorld();
    return parent.children.filter(
      (c) => c.visible && c.name === 'held:cafe.rice',
    ) as Mesh[];
  };
  const [one, two] = frame(2);
  expect(two!.geometry).toBe(one!.geometry);
  expect(two!.material).toBe(one!.material);
  expect('isInstancedMesh' in one!).toBe(false);
  const x = one!.getWorldPosition(new Vector3()).x;
  rig.group.position.x += 0.4;
  expect(frame(1)).toEqual([one]);
  expect(one!.getWorldPosition(new Vector3()).x).toBeCloseTo(x + 0.4);
  expect(frame(0)).toEqual([]);
  // A place that is free again is used again.
  expect(frame(2)).toEqual([one, two]);
  // However many people: no more than 24 of a kind.
  expect(frame(40)).toHaveLength(24);
  things.dispose();
  expect(parent.children).toEqual([]);
  rig.dispose();
});
