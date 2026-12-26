import type { Object3D } from 'three';
import { Vector3 } from 'three';
import { useAppStore } from '../../state/app-store';
import { DEFAULT_AVATAR } from '../../systems/save';
import { Athlete } from '../sports/athlete';
import type { Motion, Stance } from '../sports/athlete';
import { Players } from '../sports/players';
import type { Vec3 } from '../types';
import type { ToyBox } from './toy';

// The player's own body for the scenes in which one sees it: putting a box
// down, pressing the button, ducking.

const STAND: Stance = {
  width: 0.13,
  stagger: 0.05,
  tracks: { hip: [[0, 0, 0, 0]], reach: [[0, 0, 0]] },
};
const CARRY: Stance = {
  width: 0.15,
  stagger: 0.12,
  tracks: {
    hip: [[0, 0, -0.02, 0]],
    spine: [[0, 0.06, 0, 0]],
    handL: [[0, -0.2, 1.02, -0.36]],
    handR: [[0, 0.2, 1.02, -0.36]],
    reach: [[0, 1, 1]],
    curl: [[0, 0.35, 0.35]],
  },
};
/** The box stands on the ground at 1.35 s, the lamp is on at 2.1 s. */
export const DOWN = 1.35,
  LIT = 2.1,
  PLANT = 2.9;
const SET_DOWN: Motion = {
  seconds: PLANT + 0.5,
  contact: DOWN,
  fade: [0.08, 0.4],
  tracks: {
    hip: [
      [0, 0, -0.02, 0],
      [0.45, 0, -0.16, 0.08],
      [1.25, 0, -0.54, 0.1],
      [2.4, 0, -0.52, 0.1],
      [3.2, 0, -0.06, 0.02],
    ],
    turn: [
      [0, 0, 0, 0],
      [1.2, 0.28, 0, 0],
      [2.4, 0.26, 0, 0],
      [3.2, 0, 0, 0],
    ],
    spine: [
      [0, 0.06, 0, 0],
      [0.5, 0.34, 0, 0],
      [1.25, 0.62, 0, 0],
      [2.4, 0.54, 0.06, 0],
      [3.2, 0.05, 0, 0],
    ],
    head: [
      [0, 0, 0, 0],
      [2.3, 0, 0, 0],
    ],
    handL: [
      [0, -0.2, 1.02, -0.36],
      [0.5, -0.2, 0.78, -0.5],
      [DOWN, -0.21, 0.16, -0.62],
      [1.65, -0.27, 0.3, -0.5],
      [2.3, -0.24, 0.42, -0.38],
      [3.2, -0.25, 0.85, -0.05],
    ],
    handR: [
      [0, 0.2, 1.02, -0.36],
      [0.5, 0.2, 0.78, -0.5],
      [DOWN, 0.21, 0.16, -0.62],
      [1.6, 0.2, 0.38, -0.55],
      [2.0, 0.04, 0.4, -0.62],
      [LIT, 0.03, 0.33, -0.62],
      [2.35, 0.08, 0.5, -0.5],
      [3.2, 0.25, 0.85, -0.05],
    ],
    reach: [
      [0, 1, 1],
      [2.6, 1, 1],
      [3.2, 0, 0],
    ],
    curl: [
      [0, 0.35, 0.35],
      [1.7, 0.2, 0.3],
      [2, 0.2, 0.55],
      [3, 0.25, 0.25],
    ],
  },
};
/** The hand is on the button at 0.62 s. */
export const SLAM = 0.62;
const PRESS: Motion = {
  seconds: 1.7,
  contact: SLAM,
  fade: [0.12, 0.45],
  tracks: {
    hip: [
      [0, 0, 0, 0],
      [0.36, 0, 0.02, 0.05],
      [SLAM, 0, -0.1, -0.08],
      [1.1, 0, -0.08, -0.06],
      [1.6, 0, 0, 0],
    ],
    spine: [
      [0, 0.04, 0, 0],
      [0.36, -0.12, -0.35, 0],
      [SLAM, 0.42, 0.2, 0],
      [1.1, 0.36, 0.16, 0],
      [1.6, 0.04, 0, 0],
    ],
    handR: [
      [0, 0.26, 0.85, -0.05],
      [0.36, 0.34, 1.72, -0.12],
      [SLAM, 0.05, 0.98, -0.58],
      [1.1, 0.05, 0.98, -0.57],
      [1.6, 0.26, 0.85, -0.05],
    ],
    reach: [
      [0, 0, 1],
      [1.2, 0, 1],
      [1.6, 0, 0],
    ],
    curl: [
      [0, 0.2, 0.3],
      [0.3, 0.2, 0.05],
      [1.2, 0.2, 0.05],
    ],
  },
};
const DUCK: Motion = {
  seconds: 5.4,
  contact: 0.3,
  fade: [0.1, 0.9],
  tracks: {
    hip: [
      [0, 0, 0, 0],
      [0.3, 0, -0.42, 0.12],
      [3.6, 0, -0.4, 0.1],
      [5.2, 0, 0, 0],
    ],
    spine: [
      [0, 0, 0, 0],
      [0.3, 0.7, 0.1, 0],
      [2.2, 0.62, -0.1, 0],
      [3.8, 0.4, 0, 0],
      [5.2, 0, 0, 0],
    ],
    handL: [
      [0, -0.25, 0.85, -0.05],
      [0.28, -0.13, 1.18, -0.3],
      [3.6, -0.13, 1.22, -0.3],
      [5.2, -0.25, 0.85, -0.05],
    ],
    handR: [
      [0, 0.25, 0.85, -0.05],
      [0.28, 0.13, 1.18, -0.3],
      [3.6, 0.13, 1.22, -0.3],
      [5.2, 0.25, 0.85, -0.05],
    ],
    elbowL: [[0, -0.9, 0.1, -0.2]],
    elbowR: [[0, 0.9, 0.1, -0.2]],
    reach: [
      [0, 1, 1],
      [4, 1, 1],
      [5.2, 0, 0],
    ],
  },
};
const HANDS_UP: Motion = {
  seconds: 3.4,
  contact: 0.6,
  fade: [0.25, 0.5],
  tracks: {
    spine: [[0, -0.14, 0, 0]],
    handL: [
      [0, -0.3, 1.2, -0.2],
      [0.5, -0.36, 1.95, -0.12],
      [1.1, -0.3, 1.82, -0.16],
      [1.6, -0.38, 1.98, -0.1],
      [2.6, -0.32, 1.86, -0.14],
      [3.3, -0.25, 0.85, -0.05],
    ],
    handR: [
      [0, 0.3, 1.2, -0.2],
      [0.5, 0.36, 1.95, -0.12],
      [1.1, 0.3, 1.82, -0.16],
      [1.6, 0.38, 1.98, -0.1],
      [2.6, 0.32, 1.86, -0.14],
      [3.3, 0.25, 0.85, -0.05],
    ],
    reach: [[0, 1, 1]],
    curl: [[0, 0.9, 0.9]],
  },
};
const MOVES = { press: PRESS, duck: DUCK, cheer: HANDS_UP };

const left = new Vector3(),
  right = new Vector3();

export class Hero {
  private readonly players = new Players();
  private readonly body: Athlete;
  private carried?: ToyBox | undefined;
  private clock = 0;

  constructor(parent: Object3D) {
    const avatar = useAppStore.getState().profile?.avatar ?? DEFAULT_AVATAR;
    this.body = new Athlete(
      this.players.figure({
        id: 'you',
        body: avatar.body,
        shirt: avatar.outfitColor,
        avatar,
      }),
      STAND,
    );
    parent.add(this.body.root);
    this.show(false);
  }
  show(on: boolean) {
    this.body.root.visible = on;
  }
  stand([x, y, z]: Vec3, yaw: number) {
    this.body.stand(STAND);
    this.body.place(x, y, z, yaw);
  }
  /** Begins to put the box down on the ground in front. */
  plant([x, y, z]: Vec3, yaw: number, box: ToyBox) {
    this.body.stand(CARRY);
    this.body.place(x, y, z, yaw);
    this.body.play(SET_DOWN);
    this.body.stand(STAND);
    this.carried = box;
    this.clock = 0;
  }
  drop() {
    this.carried = undefined;
  }
  do(move: keyof typeof MOVES) {
    this.body.play(MOVES[move]);
  }
  update(dt: number) {
    if (!this.body.root.visible) return;
    this.body.update(dt);
    const box = this.carried;
    if (!box) return;
    this.clock += dt;
    if (this.clock > DOWN) {
      box.group.rotation.set(0, this.body.yaw, 0);
      box.group.position.y = this.body.at.y;
      this.carried = undefined;
      return;
    }
    // Between the hands.
    this.body.palm(0, left);
    this.body.palm(1, right);
    left.add(right).multiplyScalar(0.5);
    left.y = Math.max(this.body.at.y, left.y - 0.14);
    box.group.position.copy(left);
    box.group.rotation.set(0, this.body.yaw, 0);
  }
  dispose() {
    this.body.root.removeFromParent();
    this.players.dispose();
  }
}
