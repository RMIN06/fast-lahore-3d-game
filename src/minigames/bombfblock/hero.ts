import type { Camera, Material, Object3D } from 'three';
import { CylinderGeometry, Mesh, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { useAppStore } from '../../state/app-store';
import { DEFAULT_AVATAR } from '../../systems/save';
import { Athlete } from '../sports/athlete';
import type { Motion, Stance } from '../sports/athlete';
import { Players } from '../sports/players';
import type { Vec3 } from '../types';
import { melt, part, TIN } from './toy';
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
/** The box stands on the ground at 1.35 s, the straps are pulled, the lamp is on at 2.1 s. */
export const DOWN = 1.35,
  PULL = 1.78,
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
      // Down to the strap, and up with it.
      [1.6, -0.24, 0.12, -0.6],
      [PULL, -0.3, 0.46, -0.46],
      [2.3, -0.24, 0.42, -0.38],
      [3.2, -0.25, 0.85, -0.05],
    ],
    handR: [
      [0, 0.2, 1.02, -0.36],
      [0.5, 0.2, 0.78, -0.5],
      [DOWN, 0.21, 0.16, -0.62],
      [1.6, 0.24, 0.12, -0.6],
      [PULL, 0.3, 0.46, -0.46],
      [2.0, 0.12, 0.46, -0.6],
      [LIT, 0.1, 0.4, -0.61],
      // All right: the hand goes up.
      [2.45, 0.26, 0.86, -0.56],
      [2.9, 0.27, 0.9, -0.55],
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
      [2.35, 0.2, 0.95],
      [3, 0.25, 0.8],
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
/** Down behind something low, both hands on it; the head comes up a little and goes down again. */
const HIDE: Motion = {
  seconds: 7,
  contact: 0.35,
  fade: [0.12, 0.5],
  tracks: {
    hip: [
      [0, 0, -0.05, 0],
      [0.35, 0, -0.52, 0.1],
      [1.5, 0, -0.5, 0.1],
      [2.1, 0, -0.57, 0.12],
      [6.4, 0, -0.55, 0.12],
    ],
    spine: [
      [0, 0.1, 0, 0],
      [0.35, 0.5, 0, 0],
      [1.5, 0.36, 0.08, 0],
      [2.1, 0.6, -0.05, 0],
      [6.4, 0.55, 0, 0],
    ],
    head: [
      [0, 0, 0, 0],
      [1.4, -0.15, 0.3, 0],
      [2.1, 0.1, -0.1, 0],
      [4.4, 0, 0.35, 0],
    ],
    handL: [
      [0, -0.25, 0.9, -0.2],
      [0.35, -0.2, 0.62, -0.46],
    ],
    handR: [
      [0, 0.25, 0.9, -0.2],
      [0.35, 0.2, 0.66, -0.46],
    ],
    reach: [
      [0, 0.4, 0.4],
      [0.35, 1, 1],
    ],
    curl: [[0, 0.3, 0.3]],
  },
};
const MOVES = { press: PRESS, duck: DUCK, hide: HIDE, cheer: HANDS_UP };

const left = new Vector3(),
  right = new Vector3();

export class Hero {
  private readonly players = new Players();
  private readonly body: Athlete;
  private carried?: ToyBox | undefined;
  /** So far the box is turned out of the direction of the body. */
  private twist = 0;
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
  plant([x, y, z]: Vec3, yaw: number, box: ToyBox, twist = 0) {
    this.twist = twist;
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
      box.group.rotation.set(0, this.body.yaw + this.twist, 0);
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
    box.group.rotation.set(0, this.body.yaw + this.twist, 0);
  }
  dispose() {
    this.body.root.removeFromParent();
    this.players.dispose();
  }
}

const GLOVE = 0xd7a13a,
  CUFF = 0x8a4a2c,
  SLEEVE = 0x3a4a63;
/** One arm in a work glove; `s` -1 left, 1 right. The palm looks inwards at the origin. */
function arm(s: 1 | -1) {
  const x = s * (TIN.wide / 2 + 0.028);
  return [
    part(new RoundedBoxGeometry(0.042, 0.095, 0.105, 2, 0.018), GLOVE, [
      x,
      0,
      0.02,
    ]),
    ...[0, 1, 2, 3].map((i) =>
      part(
        new RoundedBoxGeometry(0.03, 0.022, 0.085, 2, 0.01),
        GLOVE,
        [x - s * 0.006, 0.035 - i * 0.024, -0.06 + 0.008 * Math.abs(i - 1.4)],
        [0, s * 0.16, 0],
      ),
    ),
    part(
      new RoundedBoxGeometry(0.075, 0.026, 0.03, 2, 0.011),
      GLOVE,
      [x - s * 0.028, 0.062, 0.02],
      [0, 0, -s * 0.5],
    ),
    part(
      new CylinderGeometry(0.052, 0.047, 0.05, 12).rotateX(Math.PI / 2),
      CUFF,
      [x + s * 0.006, -0.012, 0.09],
    ),
    part(
      new CylinderGeometry(0.05, 0.066, 0.42, 12)
        .rotateX(-Math.PI / 2)
        .translate(0, 0, 0.2),
      SLEEVE,
      [x + s * 0.008, -0.018, 0.1],
      [0.5, s * 0.32, 0],
    ),
  ];
}
/** When a picked box is out of its cover, at the chest, and when it is over (s). */
export const TAKE = { open: 0.32, chest: 0.72, soon: 0.4, end: 0.9 } as const;
const soft = (from: number, to: number, t: number) => {
  const k = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return k * k * (3 - 2 * k);
};
/** An arm is only so long (m). */
const LONG_ARM = 0.72;

/** Two work gloves that take a box, as one sees one's own hands. */
export class Hands {
  private readonly mesh: Mesh;
  private readonly from = new Vector3();
  private readonly chest = new Vector3();
  private readonly hold = new Vector3();
  private readonly way = new Vector3();

  constructor(parent: Object3D, skin: Material) {
    const g = melt([...arm(-1), ...arm(1)]);
    this.mesh = new Mesh(g, skin);
    this.mesh.userData.shared = true;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }
  begin(at: Readonly<Vec3>) {
    this.from.set(at[0], at[1], at[2]);
  }
  /** The box and the hands `t` seconds after E, in front of `eye`. */
  take(t: number, box: ToyBox, eye: Camera) {
    const { mesh, from, chest, hold, way } = this;
    const up = soft(TAKE.open * 0.7, TAKE.chest, t),
      come = soft(0, TAKE.open, t);
    chest
      .set(0, -0.2 - 0.5 * (1 - come), -0.68)
      .applyQuaternion(eye.quaternion)
      .add(eye.position);
    // The hands go out for it as far as arms are, and come back with it.
    way.set(from.x, from.y + TIN.high * 0.5, from.z).sub(chest);
    const far = way.length();
    way.multiplyScalar(
      (Math.min(LONG_ARM, far) / (far || 1)) *
        come *
        (1 - soft(0.42, TAKE.chest, t)),
    );
    hold.copy(chest).add(way);
    mesh.visible = true;
    mesh.position.copy(hold);
    mesh.quaternion.copy(eye.quaternion);
    const { group } = box;
    group.position.set(from.x, from.y, from.z).lerp(
      // Its middle between the palms.
      way
        .set(0, -TIN.high * 0.5, 0)
        .applyQuaternion(eye.quaternion)
        .add(hold),
      up,
    );
    group.position.y += 0.16 * Math.sin(Math.PI * up);
    group.quaternion.slerp(eye.quaternion, up);
  }
  end() {
    this.mesh.visible = false;
  }
  /** Drawn once where nobody sees it. */
  warm(on: boolean) {
    this.mesh.position.set(0, -60, 0);
    this.mesh.frustumCulled = !on;
    this.mesh.visible = on;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.removeFromParent();
  }
}
