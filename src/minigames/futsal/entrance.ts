import { Vector3 } from 'three';
import {
  CLAP,
  FREE_HANDS,
  HAND_ON_HEART,
  SHAKE_HANDS,
} from '../sports/motion-cricket';
import type { Athlete } from '../sports/athlete';
import { clamp } from '../sports/stage';
import type { Stage } from '../sports/stage';

// Before the kick-off both sides walk to the middle behind the referee and the
// first two greet each other: men shake hands, a woman puts the hand on her
// heart and the other does the same. Places are court metres.

/** Seconds it takes; a click goes on earlier. */
export const WALK = 6.4;
const PACE = 1.75;
/** The two in front (m from the middle): hands meet half way; then a step back. */
const CLOSE = 0.42,
  APART = 0.95;

interface Walker {
  who: Athlete;
  a: number;
  b: number;
}
const smooth = (k: number) => {
  const c = clamp(k, 0, 1);
  return c * c * (3 - 2 * c);
};
const mixed = (a: number, b: number, k: number) => a + (b - a) * k;
const p = new Vector3();

export class Entrance {
  t = 0;
  private readonly walkers: Walker[] = [];
  private captains: Walker[] = [];
  private met = false;
  private greeted = false;
  private men = true;

  constructor(
    private readonly stage: Stage,
    private readonly referee: Athlete,
  ) {}

  /** Two files, side by side; the first of each is the captain. */
  begin(
    ours: readonly Athlete[],
    theirs: readonly Athlete[],
    /** Both captains are men: they shake hands. */
    men = this.stage.avatar.body === 'male',
  ) {
    const { stage } = this;
    this.men = men;
    this.t = 0;
    this.met = this.greeted = false;
    this.walkers.length = 0;
    const add = (who: Athlete, from: number, a: number, b: number) => {
      who.stand(FREE_HANDS);
      stage.p(a, from, 0, p);
      who.place(p.x, stage.court.y, p.z, stage.yawTo(0, from, 0, 0));
      this.walkers.push({ who, a, b });
    };
    add(this.referee, -5.4, -1.75, 0.85);
    for (const [team, side] of [
      [ours, -1],
      [theirs, 1],
    ] as const)
      team.forEach((who, i) =>
        add(
          who,
          -6.6 - i * 1.05,
          side * (i ? 1.5 + i * 0.85 : CLOSE),
          i ? -0.5 + (i % 2) * 0.3 : 0,
        ),
      );
    this.captains = [this.walkers[1]!, this.walkers[1 + ours.length]!];
  }

  get over() {
    return this.t > WALK;
  }

  update(dt: number) {
    const { stage } = this;
    this.t += dt;
    if (
      !this.met &&
      this.captains.every(({ who, a, b }) => {
        stage.p(a, b, 0, p);
        return Math.hypot(p.x - who.at.x, p.z - who.at.z) < 0.12;
      })
    ) {
      this.met = this.greeted = true;
      for (const c of this.captains)
        c.who.play(this.men ? SHAKE_HANDS : HAND_ON_HEART);
      this.walkers.forEach((w, i) => {
        if (i && !this.captains.includes(w)) w.who.play(CLAP, (i % 4) * 0.12);
      });
    }
    if (this.greeted)
      for (const c of this.captains)
        if (!c.who.busy) c.a = Math.sign(c.a) * APART;
    for (const { who, a, b } of this.walkers) {
      stage.p(a, b, 0, p);
      const left = who.go(dt, p.x, p.z, PACE, 5);
      if (left > 0.6 && Math.hypot(who.vx, who.vz) > 0.3)
        who.face(dt, Math.atan2(-who.vx, -who.vz), 4);
      else {
        stage.p(0, 0, 0, p);
        who.face(dt, Math.atan2(-(p.x - who.at.x), -(p.z - who.at.z)), 3.4);
      }
      if (left > 2) {
        const f = who.yaw;
        who.look.set(
          who.at.x - Math.sin(f) * 8,
          stage.court.y + 1.5,
          who.at.z - Math.cos(f) * 8,
        );
      } else stage.p(0, 0, 1.35, who.look);
    }
  }

  /** In front of the two files, going back until the greeting. */
  view(at: Vector3, look: Vector3) {
    const { stage } = this;
    const k = smooth(this.t / (WALK - 1.4));
    stage.p(mixed(3.2, 2.1, k), mixed(-1.6, 3.7, k), mixed(1.3, 1.5, k), at);
    stage.p(mixed(-0.4, 0, k), mixed(-6.6, -0.1, k), mixed(1.05, 1, k), look);
  }
}
