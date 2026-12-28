import { Vector3 } from 'three';
import type { Object3D } from 'three';
import { CharacterRig } from '../../world/character-mesh';
import type { PeerLook } from '../protocol';

// Friends who do not play at this moment: they stand (or sit) at the side,
// look at the game and clap. The game itself says where.

export interface Seat {
  x: number;
  y: number;
  z: number;
  /** three.js yaw, 0 looks along −Z. */
  yaw: number;
  /** Height of the seat above the floor; missing for somebody who stands. */
  seat?: number;
}

/** Length of a round of applause (s). */
const CLAP = 3;

interface Guest {
  rig: CharacterRig;
  seat: Seat;
  look: Vector3;
  claps: number;
}

export class Bench {
  private readonly guests = new Map<string, Guest>();

  constructor(private readonly parent: Object3D) {}

  /** Exactly these are there now. */
  put(all: ReadonlyMap<string, { look: PeerLook; seat: Seat }>) {
    // Without a browser there is nobody to draw.
    if (typeof document === 'undefined') return;
    for (const [id, g] of this.guests)
      if (!all.has(id)) {
        this.free(g);
        this.guests.delete(id);
      }
    for (const [id, { look, seat }] of all) {
      let g = this.guests.get(id);
      if (!g) {
        const rig = new CharacterRig(look.body, look);
        rig.group.name = `bench:${id}`;
        rig.castShadow = true;
        rig.minLevel = 0;
        const eyes = (rig.lookAt = new Vector3());
        this.parent.add(rig.group);
        g = { rig, seat, look: eyes, claps: 0 };
        this.guests.set(id, g);
      }
      g.seat = seat;
      g.rig.group.position.set(seat.x, seat.y, seat.z);
      g.rig.group.rotation.y = seat.yaw;
    }
  }

  applaud() {
    for (const g of this.guests.values()) g.claps = CLAP;
  }

  /** `at`: what everybody looks at, in the world. */
  update(dt: number, at: { x: number; y: number; z: number }) {
    for (const g of this.guests.values()) {
      const sits = g.seat.seat !== undefined;
      g.look.set(at.x, at.y, at.z);
      g.claps -= dt;
      g.rig.move({
        state: sits ? 'sit' : 'idle',
        distance: 0,
        dt,
        activity: 'none',
        seat: g.seat.seat,
        act:
          g.claps > 0
            ? sits
              ? 'crowd.sitApplaud'
              : 'crowd.applaud'
            : undefined,
      });
    }
  }

  private free({ rig }: Guest) {
    rig.group.removeFromParent();
    rig.dispose();
  }
  dispose() {
    for (const g of this.guests.values()) this.free(g);
    this.guests.clear();
  }
}
