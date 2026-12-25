import {
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from 'three';
import {
  CLAP,
  FREE_HANDS,
  HAND_ON_HEART,
  RUN_WITH_BAT,
  SHAKE_HANDS,
} from '../sports/motion-cricket';
import type { Athlete } from '../sports/athlete';
import { clamp } from '../sports/stage';
import type { Stage } from '../sports/stage';

// What happens before the first ball: while the questions are asked the camera
// flies over the ground, then both teams walk in behind the umpire, the captains
// shake hands while the others clap, and in a whole match the coin goes up
// between them. Places are in the frame
// of the pitch: x towards the striker, z across it, in metres.

/** Seconds the walk takes; a click goes on earlier. */
export const WALK = 7.2;
/** The coin is in the air this long (s). */
export const COIN = 1.5;
const PACE = 1.9;
/** The captains (m from the middle): hands meet half way; then a step back. */
const CLOSE = 0.42,
  APART = 0.95;

interface Walker {
  who: Athlete;
  x: number;
  z: number;
  greeted?: boolean;
}
const smooth = (k: number) => {
  const c = clamp(k, 0, 1);
  return c * c * (3 - 2 * c);
};
const mixed = (a: number, b: number, k: number) => a + (b - a) * k;
const p = new Vector3();

/** The camera over the ground, `t` seconds after the game was started. */
export function flight(stage: Stage, t: number, at: Vector3, look: Vector3) {
  const k = 1 - (1 - clamp(t / 7, 0, 1)) ** 3;
  // In from the far rope, then slowly round.
  const turn = Math.max(0, t - 4) * 0.035;
  const away = mixed(52, 19, k);
  stage.p(
    -Math.cos(turn) * away,
    mixed(16, 5, k) + Math.sin(turn) * away * 0.55,
    mixed(17, 6.2, k),
    at,
  );
  stage.p(0, 0, 1, look);
}

export class Entrance {
  t = 0;
  private readonly walkers: Walker[] = [];
  private readonly coin = new Group();
  /** The two in front; they greet once. */
  private captains: Walker[] = [];
  private met = false;
  /** Seconds since the coin left the thumb. */
  private up = Infinity;

  constructor(
    private readonly stage: Stage,
    private readonly umpire: Athlete,
  ) {
    const gold = new Mesh(
      new CylinderGeometry(0.045, 0.045, 0.008, 20),
      new MeshStandardMaterial({
        color: 0xd9b45a,
        metalness: 0.8,
        roughness: 0.3,
      }),
    );
    this.coin.add(gold);
    this.coin.visible = false;
    stage.root.add(this.coin);
  }

  /** Two files behind the umpire; the first of each is the captain. */
  begin(yours: readonly Athlete[], theirs: readonly Athlete[]) {
    const { stage } = this;
    this.t = 0;
    this.walkers.length = 0;
    this.met = false;
    for (const who of stage.athletes) who.root.visible = false;
    const add = (who: Athlete, from: number, x: number, z: number) => {
      stage.p(from, z, 0, p);
      who.stand(who.holds ? RUN_WITH_BAT : FREE_HANDS);
      who.place(p.x, stage.court.y, p.z, stage.yaw);
      who.root.visible = true;
      this.walkers.push({ who, x, z });
    };
    // He stands behind the captains, so that everybody sees their hands.
    add(this.umpire, -7.6, -0.95, 0);
    for (const [team, side] of [
      [yours, -1],
      [theirs, 1],
    ] as const)
      team.forEach((who, i) =>
        add(
          who,
          -8.6 - i * 1.35,
          i ? 0.4 - i * 1.35 : 0,
          side * (i ? 2.3 + (i % 2) * 0.35 : CLOSE),
        ),
      );
    this.captains = [this.walkers[1]!, this.walkers[1 + yours.length]!];
  }

  get over() {
    return this.t > WALK;
  }

  toss() {
    this.up = 0;
  }
  /** The coin has come down. */
  get landed() {
    return this.up > COIN;
  }

  update(dt: number) {
    const { stage } = this;
    this.t += dt;
    if (
      !this.met &&
      this.captains.every(({ who, x, z }) => {
        stage.p(x, z, 0, p);
        return Math.hypot(p.x - who.at.x, p.z - who.at.z) < 0.12;
      })
    ) {
      this.met = true;
      const men = stage.avatar.body === 'male';
      for (const c of this.captains) {
        c.who.play(men ? SHAKE_HANDS : HAND_ON_HEART);
        c.greeted = true;
      }
      this.walkers.forEach(({ who }, i) => {
        if (who !== this.umpire && !this.captains.some((c) => c.who === who))
          if (!who.holds) who.play(CLAP, (i % 4) * 0.12);
      });
    }
    for (const c of this.captains)
      if (c.greeted && !c.who.busy) c.z = Math.sign(c.z) * APART;
    for (const { who, x, z } of this.walkers) {
      stage.p(x, z, 0, p);
      const left = who.go(dt, p.x, p.z, PACE, 5);
      const { vx, vz } = who;
      // The step back after the greeting is taken backwards.
      if (left > 0.6 && Math.hypot(vx, vz) > 0.3)
        who.face(dt, Math.atan2(-vx, -vz), 4);
      // The captains look at the coin, everybody else at the captains.
      else {
        if (who === this.umpire) who.face(dt, stage.yaw, 3);
        else {
          stage.p(0, 0, 0, p);
          who.face(dt, Math.atan2(-(p.x - who.at.x), -(p.z - who.at.z)), 3);
        }
      }
      if (left > 2.5) {
        const f = who.yaw;
        who.look.set(
          who.at.x - Math.sin(f) * 8,
          stage.court.y + 1.5,
          who.at.z - Math.cos(f) * 8,
        );
      } else stage.p(0, 0, 1.35, who.look);
    }
    const { coin } = this;
    this.up += dt;
    coin.visible = this.up < COIN + 1.2;
    if (coin.visible) {
      const k = clamp(this.up / COIN, 0, 1);
      stage.p(
        mixed(-0.55, 0, k),
        0,
        Math.max(0.02, 1.15 + 5.2 * k - 6.35 * k * k),
        coin.position,
      );
      coin.rotation.set(this.up < COIN ? this.up * 34 : 0, 0.4, 0);
      for (const { who } of this.walkers) who.look.copy(coin.position);
    }
  }

  /** Low beside the two files, then in front of the captains. */
  view(at: Vector3, look: Vector3) {
    const { stage } = this;
    const k = smooth(this.t / (WALK - 0.8));
    stage.p(mixed(-3.2, 5.4, k), mixed(-6.4, -0.9, k), mixed(1.1, 1.75, k), at);
    stage.p(mixed(-9.5, 0, k), mixed(0.4, 0, k), mixed(1.3, 1.2, k), look);
  }

  dispose() {
    const gold = this.coin.children[0] as Mesh<
      CylinderGeometry,
      MeshStandardMaterial
    >;
    gold.geometry.dispose();
    gold.material.dispose();
  }
}
