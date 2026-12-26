import * as THREE from 'three';
import { DEFAULT_AVATAR } from '../systems/save';
import { useAppStore } from '../state/app-store';
import { newPosture } from '../minigames/sports/body';
import type { Feet } from '../minigames/sports/body';
import { Players } from '../minigames/sports/players';
import type { Figure } from '../minigames/sports/players';
import type { HandGoal } from './covers';

/** Eyes of a 1.75 m person above and in front of the feet. */
const EYE = new THREE.Vector3(0, 1.665, -0.115);

export const newHand = (side: 0 | 1): HandGoal => ({
  at: new THREE.Vector3(side ? 0.3 : -0.3, -0.7, -0.2),
  curl: 0.3,
  twist: 0.6,
  wrist: 0,
});

/**
 * The player's own two arms, seen with the player's own eyes: the same person,
 * sleeves and skin as in the mirror. The body hangs on the camera; only what
 * reaches forward is ever in the picture.
 */
export class Hands {
  readonly group = new THREE.Group();
  /** Wanted places in front of the eyes: right, up, back (m). */
  readonly goal: [HandGoal, HandGoal] = [newHand(0), newHand(1)];
  private readonly now: [HandGoal, HandGoal] = [newHand(0), newHand(1)];
  private readonly players = new Players();
  private readonly figure: Figure;
  private readonly posture = newPosture();
  private readonly feet: Feet = {
    at: [new THREE.Vector3(-0.12, 0, 0), new THREE.Vector3(0.12, 0, 0)],
    yaw: [0, 0],
    pitch: [0, 0],
  };
  private readonly look = new THREE.Vector3(0, 0, -1);
  private ready = false;

  constructor(warm: (o: THREE.Object3D) => Promise<unknown>) {
    const avatar = useAppStore.getState().profile?.avatar ?? DEFAULT_AVATAR;
    this.figure = this.players.figure({
      id: 'mystery:you',
      body: avatar.body,
      shirt: avatar.outfitColor,
      avatar,
    });
    this.group.name = 'mystery-hands';
    this.group.visible = false;
    this.group.add(this.figure.group);
    void this.players.ready
      .then(() => warm(this.figure.group).catch(() => undefined))
      .then(() => {
        this.figure.group.traverse((o) => {
          o.castShadow = false;
          o.frustumCulled = false;
          if ((o as THREE.Bone).isBone && o.name === 'head')
            o.scale.setScalar(0);
        });
        this.ready = Boolean(this.figure.ready);
      });
    this.posture.reach = [1, 1];
    this.elbows();
  }

  /** How far to the side the elbows point; near 0 they hang down. */
  elbows(out = 0.8) {
    this.posture.elbows[0].set(-out, -1, 0.35);
    this.posture.elbows[1].set(out, -1, 0.35);
  }

  /** `quick`: how fast the hands follow (1/s); Infinity puts them there. */
  update(dt: number, quick: number) {
    const k = quick === Infinity ? 1 : 1 - Math.exp(-dt * quick);
    const { solver } = this.figure,
      { posture, now, goal } = this;
    for (const s of [0, 1] as const) {
      const a = now[s],
        b = goal[s];
      a.at.lerp(b.at, k);
      a.curl += (b.curl - a.curl) * k;
      a.twist += (b.twist - a.twist) * k;
      a.wrist += (b.wrist - a.wrist) * k;
      posture.hands[s].copy(a.at).divideScalar(solver.scale).add(EYE);
      posture.curl[s] = a.curl;
      posture.twist[s] = a.twist;
      posture.wrist[s] = a.wrist;
    }
    this.group.visible = this.ready;
    if (!this.ready) return;
    this.figure.group.position.copy(EYE).multiplyScalar(-solver.scale);
    solver.solve(posture, this.feet, this.look, 0, 0);
  }

  hide() {
    this.group.visible = false;
  }

  dispose() {
    this.group.removeFromParent();
    this.players.dispose();
  }
}
