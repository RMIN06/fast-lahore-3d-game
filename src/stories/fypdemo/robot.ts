import { Vector3 } from 'three';
import type { ProjectDemo } from './story';
import { SOCKETS, SWITCH } from './machine';

// Hands that can repair everything: used by the unit test and by films on the
// developer's computer. The game itself never loads this file.

export interface Move {
  /** Where the mouse should be (world). */
  at: Vector3;
  down: boolean;
}

export class Robot {
  private a = Math.PI / 2;
  private held = 0;
  private wait = 0;
  private busy = false;
  constructor(
    readonly demo: ProjectDemo,
    /** Repairs this many parts and then only looks. */
    readonly most = 5,
  ) {}

  /** The mouse of this frame; undefined: let go. */
  next(dt: number): Move | undefined {
    const { demo } = this;
    if (demo.act_ !== 'work') return undefined;
    if ((this.wait -= dt) > 0) return undefined;
    // Done: let go before the next thing.
    if (this.busy && !demo.grabbed) {
      this.busy = false;
      this.wait = 0.25;
      return undefined;
    }
    this.busy = Boolean(demo.grabbed);
    const world = (v: Vector3) => demo.machine.group.localToWorld(v.clone());
    const p =
      demo.grabbed ??
      (demo.fixed < this.most
        ? demo.machine.parts.find((q) => !q.done)
        : undefined);
    if (demo.on ? demo.fixed < 5 : demo.fixed === 5) {
      this.wait = 0.7;
      return { at: world(SWITCH), down: true };
    }
    if (!p) return undefined;
    if (!demo.grabbed) {
      this.a = Math.PI / 2;
      this.held = 0;
      this.wait = 0;
      return { at: world(p.ends ? p.ends[0] : p.thing.position), down: true };
    }
    this.held += dt;
    const at = p.at.clone();
    if (p.home) {
      const k = Math.min(1, this.held / 0.7);
      at.lerpVectors(p.home, SOCKETS[0], k).setY(0.07);
    } else if (p.ends)
      at.lerpVectors(p.ends[0], p.ends[1], Math.min(1, this.held / 1.1));
    else if (p.push) {
      if (p.push.value > 0.72) {
        this.wait = 0.4;
        return undefined;
      }
    } else {
      if (p.knob?.right) {
        this.wait = 0.4;
        return undefined;
      }
      this.a -= dt * 9 * (p.knob ? 0.35 * Math.sign(p.knob.off) : 1);
      at.x += Math.cos(this.a) * 0.05;
      at.y += Math.sin(this.a) * 0.05;
    }
    return { at: world(at), down: true };
  }
}
