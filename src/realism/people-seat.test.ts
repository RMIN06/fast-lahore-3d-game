import { writeFileSync } from 'node:fs';
import { beforeAll, describe, expect, test, vi } from 'vitest';
import { Vector3 } from 'three';
import drawn from '../../data/details/seats.json';
import { dressed, Mannequin, PARTS } from '../dev/people/cloth';
import { SEATS } from '../systems/seats';
import type { FurnitureKind } from '../systems/fixtures';
import { actNames, actSource, actSpec, forgetPacks } from './acts';
import { PEOPLE } from './people';
import type { PersonAsset, PersonId } from './people';
import type { ClipSet } from './people-clips';
import {
  installStandIns,
  openBodies,
  personFile,
  realClips,
} from './people-fixture';
import type { MotionInput } from './people-motion';
import { SITTING } from './people-seat';
import { topAt, trianglesOf } from './seat-fixture';

// Does everybody really sit on every seat? The finished bodies are put on the
// finished furniture and measured: trousers on the seat, soles on the floor.

let clips: ClipSet;
let open: (id: PersonId) => PersonAsset;
beforeAll(async () => {
  clips = realClips();
  installStandIns(clips);
  open = await openBodies(clips);
  forgetPacks();
  actSource.load = (pack) => Promise.resolve(personFile(`acts-${pack}`));
});

const BODIES = Object.keys(PEOPLE) as PersonId[];
const KINDS = Object.keys(SEATS) as FurnitureKind[];
/** Heights of all seats, indoors and out. */
const HEIGHTS = [
  ...new Set([
    ...Object.values(SEATS).map(([top]) => top),
    ...drawn.spots.flatMap((s) =>
      'top' in s && typeof s.top === 'number' ? [s.top] : [],
    ),
  ]),
].sort((a, b) => a - b);

/** Trousers and seat may press into each other this much, and never come apart further (m). */
const DEEPEST = -0.03,
  HIGHEST = 0.01,
  FLOOR = 0.012;

/** One finished body on a chair, with the points that touch seat and floor. */
class Sitter {
  readonly who: Mannequin;
  private readonly points: Float32Array;
  private readonly bottom: number[] = [];
  private readonly shoes: number[] = [];
  constructor(id: PersonId) {
    const asset = open(id);
    this.who = new Mannequin(id, asset, clips);
    const { names } = clips.skeleton;
    this.points = this.who.pose({ name: '', clip: 'SitIdle', at: 0 });
    const P = this.points;
    const { index, part } = dressed(asset.geometry, asset.ranges[0]!, names);
    const bones = asset.geometry.getAttribute('skinIndex').array;
    const weights = asset.geometry.getAttribute('skinWeight').array;
    const on = (v: number, what: RegExp) => {
      let share = 0;
      for (let k = 0; k < 4; k += 1)
        if (what.test(names[bones[v * 4 + k]!]!)) share += weights[v * 4 + k]!;
      return share > 200;
    };
    const legs = new Set([PARTS.indexOf('skin'), PARTS.indexOf('bottom')]);
    const seen = new Set<number>();
    index.forEach((v, i) => {
      if (seen.has(v)) return;
      seen.add(v);
      const x = P[v * 3]!,
        y = P[v * 3 + 1]!,
        z = P[v * 3 + 2]!;
      if (
        legs.has(part[Math.floor(i / 3)]!) &&
        Math.abs(x) < 0.2 &&
        z > -0.12 &&
        z < 0.06 &&
        y > 0.3 &&
        y < 0.6
      )
        this.bottom.push(v);
      else if (on(v, /^(foot|ball)/)) this.shoes.push(v);
    });
  }
  private low(of: number[]) {
    return of.reduce((y, v) => Math.min(y, this.points[v * 3 + 1]!), 9);
  }
  /** Undersides of the trousers and of the shoes, above the floor (m). */
  measure() {
    this.who.now(this.points);
    return { under: this.low(this.bottom), sole: this.low(this.shoes) };
  }
  clip(name: 'SitIdle') {
    this.who.pose({ name: '', clip: name, at: 0 }, this.points);
    return { under: this.low(this.bottom), sole: this.low(this.shoes) };
  }
  move(input: Partial<MotionInput>, dt = 1 / 30) {
    this.who.rig.level = 0;
    this.who.rig.move({ state: 'sit', distance: 0, dt, ...input });
  }
  joint(name: string) {
    const out = new Vector3();
    expect(this.who.rig.joint(name, out)).toBe(true);
    return out;
  }
}

test('the table of seats is what the furniture file shows', async () => {
  const models = await trianglesOf('furniture', (n) =>
    KINDS.includes(n as FurnitureKind),
  );
  for (const kind of KINDS) {
    const [top, half] = SEATS[kind]!;
    for (const x of [0, half, -half]) {
      // Two cushions leave a gap in the middle: nobody sits there.
      if (kind === 'sofa_two' && x === 0) continue;
      const seen = [-0.05, 0, 0.04].map(
        (z) => topAt(models.get(kind)!, x, z, 0.62) ?? 0,
      );
      const most = Math.max(...seen);
      expect(Math.abs(most - top), `${kind} at ${x}`).toBeLessThan(0.008);
    }
  }
});

test('the heights of the outdoor seats are what the ground models show', async () => {
  const parts: Float32Array[] = [];
  for (const file of ['cafe', 'courtyard', 'north', 'south', 'extras'])
    parts.push(
      ...(
        await trianglesOf(file, (n) => /^(paint|bench|terrace|bark)$/.test(n))
      ).values(),
    );
  let count = 0;
  for (const spot of drawn.spots) {
    if (spot.kind !== 'bench' && spot.kind !== 'seat') continue;
    const { x, y, z } = spot;
    const seen = parts.reduce(
      (h, t) => Math.max(h, topAt(t, x, z, y + 0.6) ?? 0),
      0,
    );
    expect(
      Math.abs(seen - y - ('top' in spot ? Number(spot.top) : 0)),
      `${spot.kind} at ${x}, ${z}`,
    ).toBeLessThan(0.01);
    count += 1;
  }
  expect(count).toBeGreaterThan(90);
}, 60_000);

describe.each(BODIES)('%s', (id) => {
  test('is measured right', () => {
    const { under, sole } = new Sitter(id).clip('SitIdle');
    expect(Math.abs(under - SITTING[id]![0]), `under ${under}`).toBeLessThan(
      0.003,
    );
    expect(Math.abs(sole - SITTING[id]![1]), `sole ${sole}`).toBeLessThan(
      0.003,
    );
  });

  test('sits on every seat with the soles on the floor, whatever they do', async () => {
    const s = new Sitter(id);
    const acts = actNames().filter((n) => actSpec(n)?.posture === 'sit');
    expect(acts.length).toBeGreaterThan(30);
    for (let i = 0; i < 30; i += 1) s.move({}, 0.1);
    for (const pack of ['cafe.sip', 'study.read', 'social.sitLaugh'] as const)
      await vi.waitUntil(() => {
        s.move({ act: pack, actTime: 0 });
        return s.who.rig.motion?.clip === `act:${pack}`;
      });
    const misses: string[] = [];
    const check = (seat: number, what: string) => {
      const { under, sole } = s.measure();
      const gap = under - seat;
      if (gap < DEEPEST || gap > HIGHEST || Math.abs(sole) > FLOOR)
        misses.push(
          `${what} on ${seat}: gap ${(gap * 100).toFixed(1)} cm, soles ${(sole * 100).toFixed(1)} cm`,
        );
    };
    for (const seat of HEIGHTS) {
      for (const activity of ['none', 'talk'] as const) {
        for (let i = 0; i < 24; i += 1) s.move({ seat, activity }, 0.1);
        check(seat, activity);
      }
    }
    // Every act on a low and a high seat.
    for (const seat of [HEIGHTS[0]!, HEIGHTS.at(-1)!])
      for (const act of acts) {
        for (let t = 0; t < 2; t += 0.1) s.move({ seat, act, actTime: t }, 0.1);
        check(seat, act);
      }
    expect(misses).toEqual([]);
  }, 30_000);

  test('sits down and gets up without going through the seat or jumping', () => {
    for (const seat of [HEIGHTS[0]!, 0.46, HEIGHTS.at(-1)!]) {
      const s = new Sitter(id);
      const dt = 1 / 30;
      for (let i = 0; i < 30; i += 1) s.move({ state: 'idle', seat }, dt);
      let last = s.joint('pelvis').y;
      for (const [state, frames] of [
        ['sit', 75],
        ['idle', 75],
      ] as const)
        for (let i = 0; i < frames; i += 1) {
          s.move({ state, seat }, dt);
          const hip = s.joint('pelvis');
          expect(Math.abs(hip.y - last), `${state} ${i}`).toBeLessThan(0.075);
          last = hip.y;
          const { under, sole } = s.measure();
          // Over the seat, that is behind its front edge.
          if (hip.z > -0.08)
            expect(under - seat, `${state} ${i} on ${seat}`).toBeGreaterThan(
              -0.035,
            );
          expect(sole, `${state} ${i}: soles`).toBeGreaterThan(-0.03);
        }
    }
  }, 30_000);

  test('keeps the hands on the thighs', () => {
    // Everybody new, so that all are at the same moment of the clip.
    const above = (seat: number) => {
      const s = new Sitter(id);
      for (let i = 0; i < 40; i += 1) s.move({ seat }, 0.1);
      return ['l', 'r'].map((side) => {
        const hip = s.joint(`thigh_${side}`);
        const along = s.joint(`calf_${side}`).sub(hip);
        const hand = s.joint(`hand_${side}`).sub(hip);
        return hand
          .addScaledVector(along, -hand.dot(along) / along.lengthSq())
          .length();
      });
    };
    const usual = above(SITTING[id]![0] + 0.01);
    for (const seat of [HEIGHTS[0]!, 0.46, HEIGHTS.at(-1)!])
      above(seat).forEach((far, k) =>
        expect(Math.abs(far - usual[k]!), `${k} on ${seat}`).toBeLessThan(
          0.015,
        ),
      );
  }, 30_000);
});

test('list of all bodies on all seats', () => {
  const lines = BODIES.map((id) => {
    const [under, sole] = SITTING[id]!;
    return `${id.padEnd(12)}${KINDS.map((k) => `${((under - SEATS[k]![0]) * 100).toFixed(1).padStart(7)}`).join('')}  soles ${(sole * 100).toFixed(1)}`;
  });
  if (process.env.SEAT_LIST)
    writeFileSync(
      process.env.SEAT_LIST,
      [
        'Air (+) or depth (-) in cm of the clips as they are, without people-seat.ts',
        `${' '.repeat(12)}${KINDS.map((k) => k.slice(-6).padStart(7)).join('')}`,
        ...lines,
      ].join('\n'),
    );
  expect(lines).toHaveLength(BODIES.length);
});
