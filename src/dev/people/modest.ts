import { Lens, PIXEL, VIEWS } from './cloth';
import type { Mannequin, Moment, View } from './cloth';
import { dressed } from './cloth';

// Dev-only: what of a woman's skin and hair can be seen, in any pose and from any side?
// Face and hands may; nothing else. Used by people-covered.test.ts.

/** Higher and lower than the other tests look: under the chin, and down on the head. */
export const SIDES: readonly View[] = [
  ...VIEWS.slice(0, 8),
  ...[0, 60, 120, 180, 240, 300].map((turn) => ({ turn, up: 40 })),
  ...[0, 45, 315, 180].map((turn) => ({ turn, up: -25 })),
];

/** The face, from the middle between the eyes (m): so far down, back and to the side. */
const FACE = { down: 0.135, back: 0.085, wide: 0.088 };
/** Skin of the arm this far above the wrist belongs to the hand (m). */
const WRIST = 0.045;

export interface Seen {
  /** Skin that is neither face nor hand (cm², average of all sides), and where most of it is. */
  skin: number;
  where: string;
}

export class Modesty {
  private readonly body;
  private readonly lens;
  /** Per triangle: 0 may be seen, 1 hair, 2 skin that has to be covered. */
  private readonly kind: Uint8Array;
  private readonly names: string[] = [];
  /** Triangles of hair in the body at all: it is not enough that they are hidden. */
  readonly hair: number;

  constructor(
    readonly who: Mannequin,
    level: number,
  ) {
    const { geometry, ranges, joints } = who.asset;
    const { names } = who.clips.skeleton;
    this.body = dressed(geometry, ranges[level]!, names);
    const { index, mask, position } = this.body;
    this.lens = new Lens(position.length / 3, index.length / 3);
    const bone = geometry.getAttribute('skinIndex').array;
    const weight = geometry.getAttribute('skinWeight').array;
    const at = (name: string, k: number) =>
      joints[names.indexOf(name) * 3 + k]!;
    const [eyeY, eyeZ] = [at('eye_l', 1), at('eye_l', 2)];
    this.kind = new Uint8Array(index.length / 3);
    for (let t = 0; t < this.kind.length; t += 1) {
      const v = index[t * 3]!;
      const m = v * 4;
      const [x, y, z] = [0, 1, 2].map(
        (k) =>
          [0, 1, 2].reduce(
            (s, c) => s + position[index[t * 3 + c]! * 3 + k]!,
            0,
          ) / 3,
      ) as [number, number, number];
      let most = 0;
      for (let k = 1; k < 4; k += 1)
        if (weight[m + k]! > weight[m + most]!) most = k;
      const part = names[bone[m + most]!]!;
      this.names[t] = part;
      if (mask[m + 3]! > 90) continue; // a scarf or a sock
      if (Math.abs(mask[m]! / 255 - 0.68) < 0.012 && mask[m + 1]! < 128) {
        this.kind[t] = 1;
        continue;
      }
      if (mask[m + 1]! < 128) continue;
      if (/^hand|_0\d_/.test(part)) continue;
      if (part.startsWith('lowerarm')) {
        const s = part.at(-1)!;
        const far = Math.hypot(
          x - at(`hand_${s}`, 0),
          y - at(`hand_${s}`, 1),
          z - at(`hand_${s}`, 2),
        );
        if (far < WRIST) continue;
      }
      const face =
        y > eyeY - FACE.down && z < eyeZ + FACE.back && Math.abs(x) < FACE.wide;
      if (!face) this.kind[t] = 2;
    }
    this.hair = this.kind.filter((k) => k === 1).length;
  }

  look(moment: Moment, sides = SIDES): Seen {
    const P = this.who.pose(moment);
    let skin = 0;
    const where = new Map<string, number>();
    for (const side of sides) {
      this.lens.draw(this.body, P, side);
      for (const t of this.lens.first) {
        if (t < 0 || this.kind[t] !== 2) continue;
        skin += 1;
        where.set(this.names[t]!, (where.get(this.names[t]!) ?? 0) + 1);
      }
    }
    const k = (PIXEL * PIXEL * 1e4) / sides.length;
    return {
      skin: skin * k,
      where: [...where]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([n, c]) => `${n} ${(c * k).toFixed(1)}`)
        .join(', '),
    };
  }
}
