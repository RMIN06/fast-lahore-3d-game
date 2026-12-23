import { describe, expect, test } from 'vitest';
import { pieceGeometry, SIZE } from './pieces';
import { BISHOP, KING, KNIGHT, PAWN, QUEEN, ROOK } from './rules';

const ALL = [PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING];

describe('chess pieces', () => {
  test('have the size the board needs, stand on the board and face outwards', () => {
    for (const type of ALL) {
      const g = pieceGeometry(type);
      g.computeBoundingBox();
      const { min, max } = g.boundingBox!;
      const { height, radius } = SIZE[type]!;
      expect(min.y).toBeCloseTo(0, 4);
      expect(Math.abs(max.y * 1000 - height), `height of ${type}`).toBeLessThan(
        2.5,
      );
      expect(Math.abs(max.x * 1000 - radius), `radius of ${type}`).toBeLessThan(
        1,
      );
      // Triangle winding agrees with the normals (nothing is inside out).
      const p = g.getAttribute('position'),
        n = g.getAttribute('normal'),
        index = g.getIndex()!;
      let wrong = 0;
      for (let t = 0; t < index.count; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => index.getX(t + k)) as [
          number,
          number,
          number,
        ];
        const u = [
          p.getX(b) - p.getX(a),
          p.getY(b) - p.getY(a),
          p.getZ(b) - p.getZ(a),
        ];
        const v = [
          p.getX(c) - p.getX(a),
          p.getY(c) - p.getY(a),
          p.getZ(c) - p.getZ(a),
        ];
        const cross = [
          u[1]! * v[2]! - u[2]! * v[1]!,
          u[2]! * v[0]! - u[0]! * v[2]!,
          u[0]! * v[1]! - u[1]! * v[0]!,
        ];
        const m = [0, 1, 2].map((k) =>
          [a, b, c].reduce((s, i) => s + n.getComponent(i, k), 0),
        );
        const dot = cross[0]! * m[0]! + cross[1]! * m[1]! + cross[2]! * m[2]!;
        if (dot < -1e-9) wrong += 1;
      }
      expect(
        wrong / (index.count / 3),
        `inside-out faces of ${type}`,
      ).toBeLessThan(0.004);
    }
  });

  test('a full set stays light', () => {
    const triangles = (t: number) => pieceGeometry(t).getIndex()!.count / 3;
    const [p, n, b, r, q, k] = ALL.map(triangles) as [
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    const total = p * 16 + (n + b + r) * 4 + (q + k) * 2;
    expect(total).toBeLessThan(57_500);
  });
});
