import { beforeAll, expect, test } from 'vitest';
import type { PersonAsset } from './people';
import { installStandIns, openBodies, realClips } from './people-fixture';

// The tied hair of student_m4 is a piece of its own (art/people.py). It once
// sat behind the hair instead of on it, and floated in the air from the side.
let body: PersonAsset;
beforeAll(async () => {
  const clips = realClips();
  installStandIns(clips);
  body = (await openBodies(clips))('student_m4');
}, 60_000);

/** Loose pieces of one level: vertices that hang together, by place. */
function pieces({ geometry, ranges }: PersonAsset, level: number) {
  const p = geometry.getAttribute('position').array;
  const { start, count } = ranges[level]!;
  const index = geometry.getIndex()!.array.slice(start, start + count);
  const parent = new Map<string, string>();
  const place = (v: number) =>
    [0, 1, 2].map((k) => Math.round(p[v * 3 + k]! * 2000)).join();
  const root = (k: string): string => {
    let at = k;
    while (parent.get(at) !== at) at = parent.get(at)!;
    return at;
  };
  for (const v of index) parent.set(place(v), place(v));
  for (let i = 0; i < index.length; i += 3)
    for (const o of [1, 2])
      parent.set(root(place(index[i + o]!)), root(place(index[i]!)));
  const found = new Map<string, number[][]>();
  for (const v of new Set(index)) {
    const key = root(place(v));
    const list = found.get(key) ?? [];
    list.push([p[v * 3]!, p[v * 3 + 1]!, p[v * 3 + 2]!]);
    found.set(key, list);
  }
  return [...found.values()];
}

test('the knot of hair sits in the hair and not behind it', () => {
  // The face looks along -Z, so the back of the head is +Z.
  for (const level of [0, 1]) {
    const all = pieces(body, level);
    const isKnot = (l: number[][]) =>
      l.every(([x, y, z]) => Math.abs(x!) < 0.04 && y! > 1.6 && z! > 0.02);
    const knot = all.filter(isKnot).flat();
    expect(knot.length, `level ${level}`).toBeGreaterThan(10);
    const front = Math.min(...knot.map((v) => v[2]!));
    const hair = Math.max(
      ...all
        .filter((l) => !isKnot(l))
        .flat()
        .filter(([x, y]) => Math.abs(x!) < 0.04 && y! > 1.6)
        .map((v) => v[2]!),
    );
    expect(hair - front, `level ${level}`).toBeGreaterThan(0.012);
  }
});
