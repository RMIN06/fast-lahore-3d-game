import type { Vector3 } from 'three';
import south from '../../../data/details/south.json';
import type { Stage } from '../sports/stage';
import { cutWorld } from '../sports/worldcut';
import type { CutBox } from '../sports/worldcut';

// The team benches have a roof. When you stand at the side line the camera is
// under or behind it: then this one roof is left out of the picture.

/** Middle of a bench, metres from the fence. */
const FROM_FENCE = 0.95;

interface Roof {
  a: number;
  b: number;
  box: CutBox;
  key: string;
}

export class Shelters {
  private readonly roofs: Roof[];
  private open: Roof | undefined;
  private back: (() => void) | undefined;

  constructor(private readonly stage: Stage) {
    const { edge, y } = stage.court;
    const [nw, ne, se, sw] = edge as [P, P, P, P];
    this.roofs = south.futsal.shelters.map(([side, share], i) => {
      const [p, q] = side === 'n' ? [nw, ne] : [sw, se];
      const t = Number(share);
      const x = p[0] + (q[0] - p[0]) * t,
        z = p[1] + (q[1] - p[1]) * t;
      const a = stage.a(x, z),
        b = stage.b(x, z);
      const inner = b - Math.sign(b) * FROM_FENCE;
      return {
        a,
        b: inner,
        box: stage.box(a, inner, y + 1.75, [2.2, 1.05, 1.15]),
        key: `futsal-roof-${i}`,
      };
    });
  }

  /** The roof over (or in front of) this place steps aside. */
  look(at: Vector3) {
    const { stage } = this;
    const a = stage.a(at.x, at.z),
      b = stage.b(at.x, at.z);
    const next = this.roofs.find(
      (r) => Math.abs(a - r.a) < 4.6 && Math.abs(b - r.b) < 3,
    );
    if (next === this.open) return;
    this.dispose();
    this.open = next;
    if (next)
      this.back = cutWorld(
        stage.root,
        'south',
        // Paint without a picture is joined to one mesh, `plain`.
        ['sign', 'blue', 'plain'],
        [next.box],
        next.key,
      ).restore;
  }
  dispose() {
    this.back?.();
    this.back = this.open = undefined;
  }
}
type P = readonly [number, number];
