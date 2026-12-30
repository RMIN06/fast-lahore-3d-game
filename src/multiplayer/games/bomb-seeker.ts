import type * as THREE from 'three';
import type { NavMeshQuery } from 'recast-navigation';
import type { GuardPlan } from '../../minigames/bombfblock/guard';
import {
  BREATH,
  DOUBTS,
  LOSES,
  Seeker,
} from '../../minigames/bombfblock/seeker';
import type { MiniGameContext, Vec3 } from '../../minigames/types';

// The guard who looks for the boxes while friends look for them, one for all.
// The host moves him. Whether his light finds somebody, and whether he has him by
// the sleeve, the computer of that friend decides: what one sees is what counts.
// While he runs after one, the others are free: friends can lure him away.

/** A friend, as the host knows him now. */
export interface Thief {
  id: string;
  at: readonly number[];
  /** How sure the guard is of him, 0..1. */
  sure: number;
  /** In a vehicle nobody looks like a thief of boxes. */
  rides: boolean;
}
/** On his round, after somebody, out of breath. */
export type SeekMode = 'r' | 'a' | 'x';
export interface SeekWord {
  at: Vec3;
  yaw: number;
  m: SeekMode;
  /** After whom he runs. */
  who: string;
}

/** So long he looks near the way of one friend, then near another one's (s). */
export const TURN = 25;
/** The box where he looks at this moment: the nearest one of the friend whose turn it is. */
export function placeToSeek(
  boxes: readonly Vec3[],
  friends: readonly Pick<Thief, 'at'>[],
  time: number,
): Vec3 | undefined {
  const f = friends[Math.floor(time / TURN) % Math.max(1, friends.length)];
  if (!f) return boxes[0];
  const far = (b: Vec3) => Math.hypot(b[0] - f.at[0]!, b[2] - f.at[2]!);
  return [...boxes].sort((a, b) => far(a) - far(b))[0];
}

/** Farther than this he is put there at once (m). */
const JUMP = 9;

export class FriendSeeker extends Seeker {
  who = '';
  /** The news from the host. */
  told: SeekWord | undefined;

  constructor(
    ctx: MiniGameContext,
    parent: THREE.Object3D,
    query: NavMeshQuery,
    at: Vec3,
    plan: GuardPlan,
    private readonly you: string,
  ) {
    super(ctx, parent, query, at, plan);
  }

  /** After you: the signs on the screen ask for it. */
  override get runs() {
    return this.hunts && this.who === this.you;
  }
  get hunts() {
    return this.way === 'after';
  }
  private after(who: string) {
    this.who = who;
    this.chase();
    this.ran = this.unseen = this.path = 0;
    this.onRun?.();
  }
  override lose() {
    super.lose();
    this.who = '';
  }

  /** One picture. `friends`: on the computer that moves him. */
  step(
    dt: number,
    player: readonly number[],
    rides: boolean,
    friends: readonly Thief[] | undefined,
  ) {
    this.swing += dt;
    this.rest = Math.max(0, this.rest - dt);
    if (friends) this.lead(dt, friends);
    else this.follow(dt);
    if (!this.runs)
      this.watch(dt, player, rides || this.hunts || this.rest > 0 ? 0 : 1);
    this.shine(dt);
  }
  private lead(dt: number, friends: readonly Thief[]) {
    if (this.hunts) {
      const f = friends.find((o) => o.id === this.who);
      if (!f || f.rides) return this.lose();
      this.run(dt, f.at);
      this.unseen = this.clear(f.at) ? 0 : this.unseen + dt;
      this.ran += dt;
      if (this.unseen > LOSES || this.ran > BREATH) this.lose();
      return;
    }
    let best: Thief | undefined;
    if (this.rest <= 0)
      for (const f of friends)
        if (!f.rides && f.sure > (best?.sure ?? DOUBTS)) best = f;
    if (!best) return this.walk(dt);
    this.wonder(dt, best.at);
    if (best.sure >= 1) this.after(best.id);
  }
  /** On the other computers he goes where he was seen last. */
  private follow(dt: number) {
    const { told, body } = this;
    if (!told) return;
    if (told.m === 'a') {
      if (!this.hunts || this.who !== told.who) this.after(told.who);
    } else if (this.hunts) this.lose();
    if (told.m === 'x') this.rest = Math.max(this.rest, 0.5);
    const [x, y, z] = body.at,
      dx = told.at[0] - x,
      dz = told.at[2] - z,
      d = Math.hypot(dx, dz);
    if (d > JUMP) body.put(told.at);
    else if (d > 0.12) {
      const k = Math.min(1, dt * 4);
      body.goto(
        [
          [x, y, z],
          [x + dx * k, told.at[1], z + dz * k],
        ],
        Math.max(0.1, d * 4),
      );
    } else {
      body.goto(undefined);
      body.face([x - Math.sin(told.yaw), 0, z - Math.cos(told.yaw)]);
    }
    this.turn(told.yaw, dt * 8);
  }
  get word(): SeekWord {
    const round = (n: number) => Math.round(n * 100) / 100;
    const [x, y, z] = this.body.at;
    return {
      at: [round(x), round(y), round(z)],
      yaw: round(this.yaw),
      m: this.hunts ? 'a' : this.rest > 0 ? 'x' : 'r',
      who: this.who,
    };
  }
}
