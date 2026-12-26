import { BufferAttribute, BufferGeometry, SkinnedMesh, Vector3 } from 'three';
import type { Athlete } from '../sports/athlete';

// Hands from close up. The bodies have few triangles, which is right for
// somebody who stands in the room, but the own hand on a sheet of paper is
// forty centimetres away and one sees its corners. Here every triangle of the
// hands is bent through its corners and their normals (a "PN triangle") and
// cut into small ones. Bones, colours and pictures stay as they are.

/** Every edge becomes so many. */
const PARTS = 3;
const HAND = /^(hand|index|middle|ring|pinky|thumb)_/;

const P = [new Vector3(), new Vector3(), new Vector3()] as const,
  N = [new Vector3(), new Vector3(), new Vector3()] as const,
  /** Two inner points for each edge: near its beginning and near its end. */
  E = Array.from({ length: 6 }, () => new Vector3()),
  middle = new Vector3(),
  d = new Vector3(),
  p = new Vector3(),
  n = new Vector3();

/** The nearest cut of this body (`range`) with fine hands; the rest is as before. */
export function fineHands(
  geometry: BufferGeometry,
  range: { start: number; count: number },
  bones: readonly string[],
): BufferGeometry {
  const index = geometry.index!,
    pos = geometry.getAttribute('position'),
    normal = geometry.getAttribute('normal'),
    si = geometry.getAttribute('skinIndex'),
    sw = geometry.getAttribute('skinWeight');
  const isHand = bones.map((b) => HAND.test(b));
  const own = new Map<number, boolean>();
  const onHand = (v: number) => {
    let is = own.get(v);
    if (is === undefined) {
      let sum = 0;
      for (let k = 0; k < 4; k += 1)
        if (isHand[si.getComponent(v, k)]) sum += sw.getComponent(v, k);
      own.set(v, (is = sum > 0.5));
    }
    return is;
  };
  const key = (v: number) =>
    `${Math.round(pos.getX(v) * 2e4)},${Math.round(pos.getY(v) * 2e4)},${Math.round(pos.getZ(v) * 2e4)}`;
  const edge = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

  const kept: number[] = [],
    fine: (readonly [number, number, number])[] = [];
  /** Edges that a coarse triangle has as well stay straight: no gap there. */
  const straight = new Set<string>();
  for (let i = range.start; i < range.start + range.count; i += 3) {
    const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)] as const;
    if (t.every(onHand)) fine.push(t);
    else {
      kept.push(...t);
      if (t.some(onHand)) {
        const k = t.map(key);
        for (let e = 0; e < 3; e += 1)
          straight.add(edge(k[e]!, k[(e + 1) % 3]!));
      }
    }
  }

  const old = pos.count,
    each = ((PARTS + 1) * (PARTS + 2)) / 2,
    all = old + fine.length * each;
  const out = new BufferGeometry();
  const to = new Map<string, BufferAttribute>();
  for (const [name, a] of Object.entries(geometry.attributes)) {
    // Shares between two corners need more than eight bits.
    const array =
      name === 'skinIndex'
        ? new Uint16Array(all * a.itemSize)
        : new Float32Array(all * a.itemSize);
    const b = new BufferAttribute(array, a.itemSize);
    for (let v = 0; v < old; v += 1)
      for (let k = 0; k < a.itemSize; k += 1)
        array[v * a.itemSize + k] = a.getComponent(v, k);
    to.set(name, b);
    out.setAttribute(name, b);
  }

  let at = old;
  const shares = new Map<number, number>();
  for (const t of fine) {
    const k = t.map(key);
    t.forEach((v, i) => {
      P[i]!.fromBufferAttribute(pos, v);
      N[i]!.fromBufferAttribute(normal, v).normalize();
    });
    middle.set(0, 0, 0);
    for (let e = 0; e < 3; e += 1) {
      const f = (e + 1) % 3,
        flat = straight.has(edge(k[e]!, k[f]!));
      for (const [slot, a, b] of [
        [e * 2, e, f],
        [e * 2 + 1, f, e],
      ] as const) {
        d.subVectors(P[b]!, P[a]!);
        const c = E[slot]!.copy(P[a]!).addScaledVector(d, 1 / 3);
        if (!flat) c.addScaledVector(N[a]!, -d.dot(N[a]!) / 3);
        middle.addScaledVector(c, 1 / 4);
      }
    }
    // Three halves of the inner points less one half of the corners.
    for (const c of P) middle.addScaledVector(c, -1 / 6);

    const first = at;
    for (let i = 0; i <= PARTS; i += 1)
      for (let j = 0; j <= PARTS - i; j += 1) {
        const v = i / PARTS,
          w = j / PARTS,
          u = 1 - v - w;
        const s = [u, v, w];
        p.set(0, 0, 0)
          .addScaledVector(P[0], u * u * u)
          .addScaledVector(P[1], v * v * v)
          .addScaledVector(P[2], w * w * w)
          .addScaledVector(E[0]!, 3 * u * u * v)
          .addScaledVector(E[1]!, 3 * u * v * v)
          .addScaledVector(E[2]!, 3 * v * v * w)
          .addScaledVector(E[3]!, 3 * v * w * w)
          .addScaledVector(E[4]!, 3 * w * w * u)
          .addScaledVector(E[5]!, 3 * w * u * u)
          .addScaledVector(middle, 6 * u * v * w);
        n.set(0, 0, 0);
        N.forEach((c, m) => n.addScaledVector(c, s[m]!));
        n.normalize();
        for (const [name, b] of to) {
          if (name === 'position') b.setXYZ(at, p.x, p.y, p.z);
          else if (name === 'normal') b.setXYZ(at, n.x, n.y, n.z);
          else if (name !== 'skinIndex' && name !== 'skinWeight') {
            const a = geometry.getAttribute(name);
            for (let c = 0; c < b.itemSize; c += 1)
              b.setComponent(
                at,
                c,
                t.reduce((sum, q, m) => sum + a.getComponent(q, c) * s[m]!, 0),
              );
          }
        }
        // The four strongest bones of the three corners.
        shares.clear();
        t.forEach((q, m) => {
          for (let c = 0; c < 4; c += 1) {
            const x = sw.getComponent(q, c) * s[m]!;
            if (x > 0) {
              const bone = si.getComponent(q, c);
              shares.set(bone, (shares.get(bone) ?? 0) + x);
            }
          }
        });
        const best = [...shares].sort((a, b) => b[1] - a[1]).slice(0, 4),
          sum = best.reduce((x, b) => x + b[1], 0);
        for (let c = 0; c < 4; c += 1) {
          to.get('skinIndex')!.setComponent(at, c, best[c]?.[0] ?? 0);
          to.get('skinWeight')!.setComponent(at, c, (best[c]?.[1] ?? 0) / sum);
        }
        at += 1;
      }
    // Rows get shorter by one.
    let row = first;
    for (let i = 0; i < PARTS; i += 1) {
      const long = PARTS - i + 1,
        next = row + long;
      for (let j = 0; j < long - 1; j += 1) {
        kept.push(row + j, next + j, row + j + 1);
        if (j < long - 2) kept.push(next + j, next + j + 1, row + j + 1);
      }
      row = next;
    }
  }
  out.setIndex(kept);
  return out;
}

/**
 * Gives this body fine hands once it has been loaded. True: done; the shape in
 * `own` has to be freed.
 */
export function closeUp(
  body: Athlete,
  own: (g: BufferGeometry) => void,
): boolean {
  if (!body.here) return false;
  body.root.traverse((o) => {
    if (!(o instanceof SkinnedMesh) || !o.name.startsWith('person:')) return;
    const g = o.geometry as BufferGeometry;
    if (!g.index) return;
    const { skeleton } = o;
    const first = body.figure.nearest;
    if (!first) return;
    const fine = fineHands(
      g,
      first,
      skeleton.bones.map((b) => b.name),
    );
    own(fine);
    o.geometry = fine;
  });
  return true;
}
