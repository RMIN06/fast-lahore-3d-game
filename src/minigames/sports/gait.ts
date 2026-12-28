import { GAITS } from './gait-table';
import type { GaitRow } from './gait-table';

// How the recorded walk and run go at any speed: mixed from the two nearest rows
// of the table. One object per person; nothing is allocated per picture.

const COLUMNS = GAITS[0]!.body[0]!.length;
/** Slower than the recorded walk the steps get shorter, but not as fast as the speed. */
const SLOW = 0.55;

/** A row of a table that goes round (`loop`) or from its first to its last row, at u in 0..1. */
function read(
  rows: GaitRow['body'],
  u: number,
  column: number,
  loop: boolean,
): number {
  const n = loop ? rows.length : rows.length - 1;
  const at = Math.min(Math.max(u, 0), 1) * n;
  const i = Math.min(Math.floor(at), n - 1),
    k = at - i;
  const a = rows[i]![column]!,
    b = rows[loop ? (i + 1) % n : i + 1]![column]!;
  return a + (b - a) * k;
}

export class Gait {
  private low: GaitRow = GAITS[0]!;
  private high: GaitRow = GAITS[0]!;
  private k = 0;
  /** Way of one cycle (m), share of it on the ground, landing before the hips (share of the way), half the width (m). */
  stride = 1;
  duty = 0.6;
  lead = 0.16;
  width = 0.1;
  /** The body in this picture: columns as in the table. */
  readonly body = new Float32Array(COLUMNS);
  /** The free right hand: the left one of half a cycle later, in a mirror. */
  readonly right = new Float32Array(3);

  /** Speed for a person of 1.75 m. */
  set(speed: number): void {
    let i = 0;
    while (i < GAITS.length - 2 && speed > GAITS[i + 1]!.speed) i += 1;
    this.low = GAITS[i]!;
    this.high = GAITS[i + 1]!;
    this.k = Math.min(
      Math.max(
        (speed - this.low.speed) / (this.high.speed - this.low.speed),
        0,
      ),
      1,
    );
    const { low, high, k } = this;
    this.stride = low.stride + (high.stride - low.stride) * k;
    if (speed < GAITS[0]!.speed)
      this.stride *= Math.pow(Math.max(speed, 0.05) / GAITS[0]!.speed, SLOW);
    else if (speed > high.speed) this.stride *= Math.sqrt(speed / high.speed);
    this.duty = low.duty + (high.duty - low.duty) * k;
    this.lead = low.lead + (high.lead - low.lead) * k;
    this.width = low.width + (high.width - low.width) * k;
  }

  /** 0 height of the sole, 1 toes down, 2 share of the way; `u` of the time on the ground or in the air. */
  foot(air: boolean, u: number, column: number): number {
    const a = air ? this.low.swing : this.low.stance,
      b = air ? this.high.swing : this.high.stance;
    const x = read(a, u, column, false);
    return x + (read(b, u, column, false) - x) * this.k;
  }

  /** Fill `body` and `right` for this moment of the cycle (0: the left foot lands). */
  pose(phase: number): void {
    const { low, high, k, body, right } = this;
    for (let c = 0; c < COLUMNS; c += 1) {
      const x = read(low.body, phase, c, true);
      body[c] = x + (read(high.body, phase, c, true) - x) * k;
    }
    const other = (phase + 0.5) % 1;
    for (let c = 0; c < 3; c += 1) {
      const x = read(low.body, other, 8 + c, true);
      right[c] = x + (read(high.body, other, 8 + c, true) - x) * k;
    }
    right[0] = -right[0]!;
  }
}
