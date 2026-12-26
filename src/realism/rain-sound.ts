import { fxLoop, fxPlay, fxWant } from '../fx/sound';
import type { FxLoop } from '../fx/sound';
import type { RainHere } from '../fx/water';
import { roof, roofHeight } from '../systems/roof-map';
import type { Edge } from './rain';

/**
 * What rain sounds like here: on metal under a shed, from leaf to leaf under a
 * tree, running off the nearest edge, wind round the corner. The open rain and the
 * roof over a room come from the sounds of the campus (audio-director.ts).
 */
export class RainSound {
  private loops:
    Record<'tin' | 'leaves' | 'gutter' | 'gust', FxLoop> | undefined;
  private wait = 0;
  private over = 0;
  private tree = 0;
  private readonly at: [number, number, number] = [0, 0, 0];
  private near = 0;
  private lastFlash = 0;

  update(
    dt: number,
    eye: { x: number; y: number; z: number },
    now: Readonly<RainHere>,
    o: {
      inside: boolean;
      edges: readonly Edge[];
      trees: readonly (readonly number[])[];
      flashAt: number;
      flashFar: number;
    },
  ): void {
    if (now.rain < 0.02) {
      this.stop();
      this.lastFlash = o.flashAt;
      return;
    }
    fxWant('rain');
    this.loops ??= {
      tin: fxLoop('fx-rain-tin', { gain: 0 }),
      leaves: fxLoop('fx-rain-leaves', { gain: 0 }),
      gutter: fxLoop('fx-rain-gutter', { gain: 0, ref: 2 }),
      gust: fxLoop('fx-rain-gust', { gain: 0 }),
    };
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = 0.2;
      this.place(eye, o.inside, o.edges, o.trees);
    }
    const loud = Math.pow(now.rain, 0.6),
      { tin, leaves, gutter, gust } = this.loops;
    tin.set({ gain: o.inside ? 0 : this.over * loud });
    leaves.set({ gain: o.inside ? 0 : this.tree * loud });
    gutter.set({ gain: this.near * loud, at: this.at });
    gust.set({
      gain:
        (o.inside ? 0.25 : 1) *
        now.gust *
        now.gust *
        Math.min(1.4, Math.hypot(...now.wind) / 6),
      rate: 0.86 + 0.3 * now.gust,
    });
    if (o.flashAt !== this.lastFlash) {
      this.lastFlash = o.flashAt;
      // A near one tears the air before it rolls.
      if (o.flashAt && o.flashFar < 1300)
        fxPlay('fx-rain-crack', {
          gain: (o.inside ? 0.5 : 1) * (1.15 - o.flashFar / 1700),
          cutoff: o.inside ? 1200 : 9000 - o.flashFar * 4,
          delay: o.flashFar / 340,
        });
    }
  }

  private place(
    eye: { x: number; y: number; z: number },
    inside: boolean,
    edges: readonly Edge[],
    trees: readonly (readonly number[])[],
  ): void {
    const top = roof.map && roofHeight(roof.map, eye.x, eye.z);
    let under = 0;
    for (const [x, z, half] of trees)
      if (Math.hypot(x! - eye.x, z! - eye.z) < half! + 1.5) under = 1;
    const above = top !== undefined && top > eye.y + 0.25;
    this.tree += ((above && under ? 1 : 0.25 * under) - this.tree) * 0.4;
    this.over +=
      ((above && !under && !inside && top - eye.y < 6 ? 1 : 0) - this.over) *
      0.4;
    let best = 14,
      found: Edge | undefined;
    for (const e of edges) {
      const d = Math.hypot(e.x - eye.x, e.z - eye.z);
      if (d < best) {
        best = d;
        found = e;
      }
    }
    this.near += ((found ? 1 : 0) - this.near) * 0.4;
    if (found) {
      this.at[0] += (found.x - this.at[0]) * 0.5;
      this.at[1] = found.ground;
      this.at[2] += (found.z - this.at[2]) * 0.5;
    }
  }

  stop(): void {
    if (!this.loops) return;
    for (const l of Object.values(this.loops)) l.stop(1.2);
    this.loops = undefined;
  }
}
