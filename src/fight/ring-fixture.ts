import type { Vec3 } from '../systems/npc';
import type { Deeds, Keys, Me, Surroundings } from './fight';
import { Fight } from './fight';
import type { Foe } from './hook';
import type { Person } from './rules';

// Test helper: a flat square without walls, a player and some people.

export const student = (id: string, x: number, z: number): Person => ({
  id,
  body: 'male',
  archetype: 'student',
  at: [x, 0, z],
  yaw: 0,
  sits: false,
  prays: false,
  still: true,
});
export const friend = (id: string, x: number, z: number): Foe => ({
  id,
  name: 'Dot',
  x,
  y: 0,
  z,
  health: 100,
  no: undefined,
});
export const guardAt = (x: number, z: number): Person => ({
  ...student('guard-G5', x, z),
  archetype: 'guard',
});

export class Square {
  readonly notices: string[] = [];
  readonly said: string[] = [];
  readonly hurts: number[] = [];
  readonly sounds: string[] = [];
  time = 0;
  why: string | undefined;
  /** Half the width of the ground (m). */
  half = 200;
  readonly me: Me = { x: 0, y: 0, z: 0, yaw: 0, body: 'male' };
  readonly fight: Fight;
  /** Friends in the room, and the blows that have met them. */
  readonly foes: Foe[] = [];
  readonly strikes: string[] = [];

  constructor(readonly people: Person[]) {
    const world: Surroundings = {
      free: (x, _y, z) => Math.abs(x) < this.half && Math.abs(z) < this.half,
      open: () => true,
      height: () => 0,
      way: (from, to) => [from, to],
      seen: (_x, _y, z) => z < 0,
      sound: (name) => void this.sounds.push(name),
      fromGate: (to): Vec3[] => [[60, 0, 10], to],
    };
    const deeds: Deeds = {
      hurt: (h) => {
        if (this.fight.dodges(h)) return 'dodged';
        this.hurts.push(h.amount);
        return 'taken';
      },
      notice: (reason) => void this.notices.push(reason),
      say: (text) => void this.said.push(text),
    };
    this.fight = new Fight(world, deeds, {
      foes: () => this.foes,
      strike: (id, blow) => void this.strikes.push(`${id} ${blow}`),
    });
  }

  /** Goes on for some seconds; the keys count in the first picture. */
  run(
    seconds: number,
    keys: Partial<Keys> = {},
    each: () => void = () => undefined,
  ): this {
    const dt = 1 / 60;
    for (let i = 0; i < Math.round(seconds / dt); i += 1) {
      const now = i === 0 ? keys : {};
      this.fight.update(
        dt,
        this.me,
        {
          punch: false,
          kick: false,
          dodge: false,
          forward: 0,
          right: 0,
          ...now,
        },
        () => this.people,
        () => this.why,
      );
      this.time += dt;
      each();
    }
    return this;
  }
  /** Looks at the opponent, from this far away. */
  stand(apart = 0.8): void {
    const o = this.fight.opponent;
    if (!o) return;
    this.me.yaw = 0;
    this.me.x = o.x;
    this.me.z = o.z + apart;
  }
}
