import type * as THREE from 'three';
import type { NavMeshQuery } from 'recast-navigation';
import type { MiniGameContext, Vec3 } from '../types';
import { ground, walk } from '../world/routes';
import { Guard } from './guard';
import type { GuardPlan } from './guard';

// Somebody has heard the beeping: the guard looks for the boxes as well. He goes
// round the next one with his torch, runs after whoever stands in his light, and
// gives up when he has lost them. One runs faster than he does.

/** How fast he runs (m/s): slower than the player with Shift. */
export const RUNS = 5.4;
/** So near he has somebody by the sleeve (m). */
export const HOLDS = 1.5;
/** So long without seeing anybody, or running at all, and he gives up (s). */
export const LOSES = 3.2,
  BREATH = 13,
  /** Then he stands and gets his breath back, and sees nothing (s). */
  REST = 5;
/** He goes about so far from the box (m). */
const RING = [6, 14] as const;
/** So sure, and he stops to look (0..1). */
export const DOUBTS = 0.3;
/** So long he stands and looks around (s). */
const LOOKS = 2.4;
/** A new way to somebody who runs (s). */
const AGAIN = 0.35;
/** Nobody sees him come: only where the player is this far from the place, and from him (m). */
const UNSEEN = 48,
  /** Farther than this from the place he is not there on foot in time (m). */
  LOST = 45;

/** May he stand at the next box at once instead of walking there? */
export const mayAppear = (
  him: readonly number[],
  place: readonly number[],
  player: readonly number[],
): boolean => {
  const far = (a: readonly number[], b: readonly number[]) =>
    Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!);
  return (
    far(him, place) > LOST &&
    far(place, player) > UNSEEN &&
    far(him, player) > UNSEEN
  );
};

export class Seeker extends Guard {
  /** He goes round this place. */
  private place: Vec3;
  protected stands = 0;
  private going = false;
  protected ran = 0;
  protected unseen = 0;
  protected path = 0;
  protected rest = 0;
  /** The moment he begins to run, and the moment he gives up. */
  onRun?: () => void;
  onLost?: () => void;

  constructor(
    ctx: MiniGameContext,
    parent: THREE.Object3D,
    private readonly query: NavMeshQuery,
    at: Vec3,
    plan: GuardPlan,
  ) {
    super(ctx, parent, [at, [at[0] + 0.01, at[1], at[2]]], plan);
    this.place = at;
  }
  get runs(): boolean {
    return this.way === 'after';
  }
  /** The box he looks for now, and everybody who must not see him appear. */
  seek(place: Vec3, ...players: (readonly number[])[]) {
    if (place !== this.place) this.stands = Math.min(this.stands, 0.3);
    this.place = place;
    if (this.way === 'after') return;
    if (!players.every((p) => mayAppear(this.at, place, p))) return;
    const at = this.beside();
    if (!at) return;
    this.body.put(at);
    this.stands = LOOKS;
  }
  /** Somewhere on the ring round the place. */
  private beside(): Vec3 | undefined {
    const { random } = this.ctx,
      a = random() * Math.PI * 2,
      r = RING[0] + random() * (RING[1] - RING[0]);
    return ground(
      this.query,
      [
        this.place[0] + Math.sin(a) * r,
        this.place[1],
        this.place[2] + Math.cos(a) * r,
      ],
      2,
    );
  }
  override update(dt: number, player: readonly number[], keen = 1) {
    this.swing += dt;
    if (this.runs) {
      this.run(dt, player);
      this.unseen = this.clear(player) ? 0 : this.unseen + dt;
      this.ran += dt;
      if (this.unseen > LOSES || this.ran > BREATH) this.lose();
    } else {
      this.rest = Math.max(0, this.rest - dt);
      // Was there something? He stands and holds the light there.
      if (this.sure > DOUBTS) this.wonder(dt, player);
      else this.walk(dt);
      this.watch(dt, player, this.rest > 0 ? 0 : keen);
      if (this.sure >= 1) {
        this.chase();
        this.ran = this.unseen = this.path = 0;
        this.onRun?.();
      }
    }
    this.shine(dt);
  }
  protected wonder(dt: number, player: readonly number[]) {
    const { body } = this,
      [x, , z] = body.at;
    body.goto(undefined);
    body.face(player);
    this.stands = Math.max(this.stands, 1);
    this.turn(Math.atan2(x - player[0]!, z - player[2]!), dt * 2.2);
  }
  /** He stops and stays where he is. */
  lose() {
    if (this.way !== 'after') return;
    this.way = 'round';
    this.sure = 0;
    this.rest = this.stands = REST;
    this.body.goto(undefined);
    this.onLost?.();
  }
  protected override run(dt: number, player: readonly number[]) {
    const { body } = this,
      [x, , z] = body.at;
    this.turn(Math.atan2(x - player[0]!, z - player[2]!), dt * 8);
    this.path -= dt;
    if (this.path > 0) return;
    this.path = AGAIN;
    const to = ground(this.query, player, 3),
      way = to && walk(this.query, body.at, to);
    if (way && way.length > 1) body.goto(way, RUNS);
  }
  protected override walk(dt: number) {
    const { body } = this;
    if (!body.walking) this.stands -= dt;
    // Feet first, the light goes to and fro; standing it goes farther.
    const wide = !body.walking ? 0.75 : 0.3,
      quick = !body.walking ? 1.3 : 0.9;
    this.turn(
      body.rig.group.rotation.y + Math.sin(this.swing * quick) * wide,
      dt * 3.2,
    );
    if (body.walking) {
      this.going = true;
      return;
    }
    // Just arrived: he looks around, and then goes on.
    if (this.going) this.stands = LOOKS;
    this.going = false;
    if (this.stands > 0) return;
    const to = this.beside(),
      way = to && walk(this.query, body.at, to);
    // No way there: once more a little later.
    if (way && way.length > 1) body.goto(way, this.plan.pace);
    else this.stands = 0.4;
  }
  protected turn(want: number, k: number) {
    this.yaw +=
      Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw)) *
      Math.min(1, k);
  }
}
