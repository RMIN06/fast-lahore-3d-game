import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { fineHands } from './fine-hands';

/** A round finger (bone 1) that grows out of an arm (bone 0). */
function arm() {
  const RING = 6,
    ROWS = 5;
  const at: number[] = [],
    n: number[] = [],
    uv: number[] = [],
    si: number[] = [],
    sw: number[] = [],
    index: number[] = [];
  for (let y = 0; y < ROWS; y += 1)
    for (let i = 0; i < RING; i += 1) {
      const a = (i / RING) * Math.PI * 2;
      at.push(Math.cos(a) * 0.01, y * 0.01, Math.sin(a) * 0.01);
      n.push(Math.cos(a), 0, Math.sin(a));
      uv.push(i / RING, y / ROWS);
      const hand = y >= 2 ? 1 : 0;
      si.push(0, 1, 0, 0);
      sw.push(1 - hand, hand, 0, 0);
      if (y < ROWS - 1) {
        const p = y * RING + i,
          q = y * RING + ((i + 1) % RING);
        index.push(p, q, p + RING, q, q + RING, p + RING);
      }
    }
  const g = new BufferGeometry();
  const set = (name: string, a: number[], size: number) =>
    g.setAttribute(name, new BufferAttribute(new Float32Array(a), size));
  set('position', at, 3);
  set('normal', n, 3);
  set('uv', uv, 2);
  set('skinWeight', sw, 4);
  g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(si), 4));
  g.setIndex(index);
  return g;
}

describe('hands from close up', () => {
  const g = arm();
  const range = { start: 0, count: g.index!.count };
  const fine = fineHands(g, range, ['lowerarm_r', 'index_01_r']);

  it('cuts only the hand into small triangles', () => {
    // Rows 2 to 4 are hand: 24 triangles of 48, nine for each.
    expect(fine.index!.count / 3).toBe(24 + 24 * 9);
  });

  it('makes the finger rounder and leaves the arm alone', () => {
    const p = new Vector3(),
      pos = fine.getAttribute('position');
    let least = 1;
    for (let v = g.getAttribute('position').count; v < pos.count; v += 1) {
      p.fromBufferAttribute(pos, v);
      // Above the row that is joined to the straight edge of the arm.
      if (p.y > 0.0299) least = Math.min(least, Math.hypot(p.x, p.z));
    }
    // The middle of a side of a hexagon is at 0.866 of the radius.
    expect(least).toBeGreaterThan(0.0095);
    for (let v = 0; v < 12; v += 1)
      expect(pos.getX(v)).toBe(g.getAttribute('position').getX(v));
  });

  it('has no gap where the hand meets the arm', () => {
    const pos = fine.getAttribute('position'),
      p = new Vector3();
    let seen = 0;
    for (let v = 30; v < pos.count; v += 1) {
      p.fromBufferAttribute(pos, v);
      if (p.y > 0.02001) continue;
      seen += 1;
      // On the straight side between two corners of the hexagon.
      const a = Math.atan2(p.z, p.x),
        third = Math.PI / 3,
        off = ((((a % third) + third) % third) - third / 2) as number;
      expect(Math.hypot(p.x, p.z) * Math.cos(off)).toBeCloseTo(0.00866, 5);
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('keeps whole bone shares and corners that exist', () => {
    const w = fine.getAttribute('skinWeight'),
      count = fine.getAttribute('position').count;
    for (let v = 0; v < count; v += 1)
      expect(w.getX(v) + w.getY(v) + w.getZ(v) + w.getW(v)).toBeCloseTo(1, 5);
    for (const i of fine.index!.array) expect(i).toBeLessThan(count);
  });

  it('turns every small triangle outwards like the big one', () => {
    const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()],
      pos = fine.getAttribute('position'),
      way = (i: number, geo: BufferGeometry) => {
        const q = geo.getAttribute('position');
        a.fromBufferAttribute(q, geo.index!.getX(i));
        b.fromBufferAttribute(q, geo.index!.getX(i + 1)).sub(a);
        c.fromBufferAttribute(q, geo.index!.getX(i + 2)).sub(a);
        const out = b.cross(c);
        return Math.sign(out.x * a.x + out.z * a.z);
      };
    expect(pos.count).toBeGreaterThan(30);
    const first = way(0, g);
    for (let i = 0; i < fine.index!.count; i += 3)
      expect(way(i, fine)).toBe(first);
  });
});
