import { Group, Vector3 } from 'three';
import type { Object3D } from 'three';
import {
  ARGUE,
  CALL_FOR_IT,
  HANDS_ON_HEAD,
  LEAP,
  OUT_OF_BREATH,
} from '../../../minigames/sports/motion-futsal';
import { DISMAY } from '../../../minigames/sports/motion';
import {
  CLAP,
  EXPLAIN,
  GIGGLE,
  NOD,
  POINT,
  RAISE,
  STERN,
  THINK,
} from '../../../minigames/classroom/poses';
import {
  antenna,
  desk,
  dish,
  fishTray,
  flower,
  flowerPot,
  glasses,
  neckCard,
  necktie,
  officeChair,
  pigeon,
  robot,
  whiteboard,
} from '../props';
import type { CatDoll } from '../props';
import { ramp, RumourSet, spring } from './base';
import type { Kit, Solid } from './base';

const TAU = Math.PI * 2;

// ---------------------------------------------------------------- the cat

const GROWN = 3.7;

export class CatSet extends RumourSet {
  private readonly puss = new Group();
  private readonly dress = new Group();
  private readonly specs = new Group();
  private readonly desk: Object3D;
  private readonly tray: Object3D;
  private doll: CatDoll | undefined;
  private stamps = 0;
  constructor(kit: Kit) {
    super(kit);
    const { shop } = this;
    this.own('chair', officeChair(shop), 0, -1.2, Math.PI);
    // A box where the cat is, for the pointer: her own body bends too much for one.
    const { specs } = this;
    specs.add(glasses(shop));
    specs.scale.setScalar(0.095);
    // She looks along x, before she is turned.
    specs.rotation.y = -Math.PI / 2;
    const tie = necktie(shop);
    tie.scale.setScalar(0.21);
    tie.rotation.set(-0.12, Math.PI, 0, 'YXZ');
    tie.position.set(0, 0.215, 0.105);
    this.dress.add(tie);
    this.puss.add(this.dress);
    this.own('cat', this.puss, 0, -1.2);
    this.desk = this.own(
      'desk',
      desk(shop, 'EXAM OFFICE', 'Head: M. Yaow'),
      0,
      0.15,
    );
    this.tray = this.own('fish', fishTray(shop));
    this.usual(['bench', 'bin', 'bag', 'cone']);
    void shop.cat(this.puss).then(
      (doll) => {
        this.doll = doll;
        if (doll) {
          doll.wear(specs, -0.019, 0.017);
          doll.mind.heading = -Math.PI / 2;
          doll.pose(0, 1);
        }
      },
      () => undefined,
    );
  }
  long(level: number): number {
    return [6.2, 6.8, 7.4, 7.2][level]!;
  }
  solids(): readonly Solid[] {
    return [
      [0, -1.2, 0.62],
      ...(this.level > 1
        ? ([
            [-0.5, 0.15, 0.45],
            [0.5, 0.15, 0.45],
          ] as const)
        : []),
    ];
  }
  protected open(level: number): void {
    const { puss, dress, desk: table, tray } = this;
    this.stamps = 0;
    puss.position.set(0, level === 0 ? 0 : 0.515, level === 0 ? -1.2 : -1.12);
    puss.scale.setScalar(level > 1 ? GROWN : 1);
    dress.visible = this.specs.visible = level > 0;
    table.position.set(0, 0, 0.35);
    tray.position.set(-0.3, 0.79, 0.16);
    tray.rotation.y = 0.2;
    if (level === 0) {
      this.put(0, 1.5, -0.3, 0.9);
      this.put(1, -1.6, -0.2, -0.9);
      this.put(2, -2.9, -2.2, Math.PI);
      this.put(3, 2.7, -3, Math.PI);
      this.put(4, 3.6, 0.6, Math.PI * 0.6);
      if (this.doll) {
        this.doll.mind.sit = 0;
        this.doll.mind.x = -2.6;
        this.doll.mind.z = 0.3;
        this.doll.body.forget();
      }
      return;
    }
    if (this.doll) {
      const { mind } = this.doll;
      mind.x = mind.z = mind.lookYaw = mind.lookPitch = 0;
      mind.sit = 1;
      mind.heading = -Math.PI / 2;
      this.doll.body.forget();
    }
    // The queue.
    const z = level === 1 ? 0.6 : 1.55;
    this.put(0, 0.95, z, 0.35);
    this.put(1, 1.75, z + 0.7, 0.45);
    this.put(2, 2.6, z + 1.3, 0.5);
    this.put(3, -2.5, -0.4, -1.3);
    this.put(4, 2.6, -1.9, 1.7);
  }
  protected act(t: number, dt: number): void {
    const { level, puss, doll } = this;
    const mind = doll?.mind;
    if (level === 0) {
      if (mind) {
        // She walks to the chair, jumps up, turns and sits down.
        const k = Math.min(1, t / 2.3);
        const hop = ramp(t, 2.35, 2.75);
        mind.speed = k < 1 ? 0.95 : 0;
        mind.x = -2.6 + 2.35 * k + 0.25 * hop;
        mind.z = 0.3 - 0.3 * k;
        const to = Math.atan2(0.3, 2.35);
        mind.heading = to + (-Math.PI / 2 - to) * ramp(t, 2.8, 3.5);
        mind.sit = ramp(t, 3.4, 4.1);
        mind.lookYaw = Math.sin(t * 0.9) * 0.35 * ramp(t, 4, 4.5);
        puss.position.y = 0.515 * hop + Math.sin(hop * Math.PI) * 0.16;
      }
      this.cue(2.72, () => this.sound('fx-rumours-tap', 0, 0.5, -1.2));
      this.cue(4.2, () => {
        this.sound('fx-rumours-squeak', 0, 0.6, -1.2, { gain: 0.6 });
        this.who(0).play(GIGGLE);
        this.who(1).play(CLAP);
      });
      for (const i of [0, 1]) this.watch(i, 0, 0.7, -1.2);
    } else {
      if (level === 1) {
        // In three jerks, each with a creak.
        let size = 1;
        for (const [n, at] of [1.2, 2.3, 3.4].entries()) {
          size += ((GROWN - 1) / 3) * spring(t, at, 0.7);
          this.cue(at, () => {
            this.sound('fx-rumours-grow', 0, 1, -1.2, {
              rate: 1.15 - n * 0.17,
              gain: 1 + n * 0.15,
            });
            this.dust(0, -1.2, 0.5 + n * 0.2, 12, '#e6d9c2');
            this.who(n).play(n === 1 ? LEAP : DISMAY);
          });
        }
        puss.scale.setScalar(size);
        this.dress.visible = this.specs.visible = t > 3.5;
        this.cue(3.55, () => this.sound('fx-rumours-pop', 0, 2, -1));
        this.cue(4.3, () => {
          this.walk(1, 1.6, 1.9, 1.6);
          this.who(0).play(HANDS_ON_HEAD);
        });
        this.cue(5.4, () => this.who(3).play(POINT));
        for (let i = 0; i < 5; i += 1) this.watch(i, 0, 1 + size * 0.3, -1);
      } else {
        this.cue(0.8, () => this.who(0).play(EXPLAIN));
        this.cue(2.6, () => this.who(2).play(NOD));
        this.cue(3.2, () => this.who(0).play(ARGUE));
        this.cue(5, () => {
          this.who(0).play(DISMAY);
          this.who(1).play(NOD);
          this.sound('fx-laughs-gasp', 0.5, 1.5, 1.5);
        });
        this.cue(5.6, () => this.who(3).play(level === 3 ? THINK : POINT));
        for (const i of [0, 1, 2]) this.watch(i, 0, 1.9, -1);
        for (const i of [3, 4]) this.watch(i, 0, 1.2, 0);
      }
      if (mind) {
        // Looks over the glasses at the one in front, slowly.
        mind.lookPitch = -0.22 * ramp(t, 4.2, 5);
        mind.lookYaw =
          level === 1 ? 0.3 * Math.sin(t * 0.8) * (1 - ramp(t, 4, 5)) : 0;
        // A stamp on the desk now and then.
        if (level > 1) {
          const beat = Math.floor(t / 1.7);
          if (beat > this.stamps && t < 5) {
            this.stamps = beat;
            this.sound('fx-rumours-iron', 0, 0.8, 0, { gain: 0.5, rate: 1.5 });
          }
        }
      }
      this.cue(6, () => this.sound('fx-rumours-psst', 0.5, 1.5, 1.5));
    }
    doll?.pose(dt, t + 2);
  }
  shot(t: number, eye: Vector3, target: Vector3): void {
    if (this.level === 0) {
      eye.set(-0.9 + t * 0.12, 1.05, 2.7 - t * 0.1);
      target.set(-1.2 + ramp(t, 0, 2.6) * 1.2, 0.6, -1.1);
    } else if (this.level === 1) {
      eye.set(-1.9 + t * 0.12, 1.1 + ramp(t, 2, 6) * 0.35, 4.6);
      target.set(0.15, 0.85 + ramp(t, 1, 5) * 0.45, -1);
    } else {
      eye.set(-2.1 + t * 0.14, 1.65, 4.6 - ramp(t, 3, 7) * 0.7);
      target.set(0.25, 1.25, -0.6);
    }
  }
}

// ---------------------------------------------------------------- the robot

const TALL = 4.3;

export class RobotSet extends RumourSet {
  private readonly bot;
  private readonly pot: Object3D;
  private readonly board: Object3D;
  private readonly bloom: Object3D;
  private readonly p = new Vector3();
  constructor(kit: Kit) {
    super(kit);
    const { shop } = this;
    this.bot = robot(shop);
    this.own('robot', this.bot.group);
    this.pot = this.own('pot', flowerPot(shop));
    this.board = this.own(
      'board',
      whiteboard(shop, ['SURPRISE QUIZ', 'today, now,', 'without a pen']),
    );
    this.bloom = this.own('flower', flower(shop));
    this.usual(['bench', 'bin', 'cone', 'bag']);
  }
  long(level: number): number {
    return [6.6, 7.2, 7.4, 7.4][level]!;
  }
  solids(): readonly Solid[] {
    if (this.level === 0) return [];
    const { x, z } = this.bot.group.position;
    return [
      [x - 0.45, z, 0.55],
      [x + 0.45, z, 0.55],
    ];
  }
  protected open(level: number): void {
    const { bot, pot } = this;
    const g = bot.group;
    pot.rotation.set(0, 0, 0);
    if (level === 0) {
      g.scale.setScalar(0.62);
      g.position.set(-1.7, 0, 0.2);
      g.rotation.y = -Math.PI / 2;
      pot.position.set(0.75, 0, 0.2);
      this.put(0, -1.9, -1, Math.PI * 1.3);
      this.put(1, 1.8, -0.8, Math.PI * 0.8);
      this.put(2, 2.7, 0.4, Math.PI / 2);
      this.put(3, -3.1, -2.6, Math.PI);
      this.put(4, 3, -2.8, Math.PI);
      return;
    }
    g.scale.setScalar(level === 1 ? 0.62 : TALL);
    g.position.set(0, 0, level === 1 ? -2.2 : -4.2);
    g.rotation.y = Math.PI;
    pot.position.set(-2.4, 0, 1.4);
    pot.rotation.z = 1.35;
    pot.position.y = 0.14;
    this.put(0, -1.2, 0.6, 0);
    this.put(1, 1.4, 0.9, 0.2);
    this.put(2, 2.9, -0.6, 0.6);
    this.put(3, -3.3, -0.4, -0.8);
    this.put(4, 3.3, 1.2, 0.4);
  }
  /** One stride of the machine: `phase` in turns, `amount` 0..1. */
  private stride(phase: number, amount: number, nod: number): void {
    const { bot } = this;
    const s = Math.sin(phase * TAU);
    bot.legs[0]!.rotation.x = s * 0.5 * amount;
    bot.legs[1]!.rotation.x = -s * 0.5 * amount;
    bot.arms[0]!.arm.rotation.x = -s * 0.4 * amount;
    bot.arms[1]!.arm.rotation.x = s * 0.4 * amount;
    bot.body.position.y = 0.42 - Math.abs(s) * 0.02 * amount;
    bot.body.rotation.z = s * 0.05 * amount;
    bot.head.rotation.x = nod;
  }
  protected act(t: number): void {
    const { bot, pot, level } = this;
    const g = bot.group;
    if (level === 0) {
      const k = Math.min(1, t / 2.7);
      g.position.x = -1.7 + 1.98 * k;
      this.stride(
        k * 4.5,
        k < 1 ? 1 : 0,
        0.55 * (ramp(t, 4, 4.6) - ramp(t, 5.4, 6)),
      );
      for (let i = 0; i < 9; i += 1)
        this.cue(0.3 + i * 0.3, () =>
          this.sound('fx-rumours-iron', g.position.x, 0, 0.2, {
            gain: 0.35,
            rate: 1.7,
          }),
        );
      const fall = t - 2.7;
      pot.rotation.z = fall > 0 ? -Math.min(1.35, 4.2 * fall * fall) : 0;
      pot.position.y = 0.14 * Math.min(1, Math.max(0, fall * 2));
      this.cue(2.7, () => this.sound('fx-rumours-tap', 0.6, 0.2, 0.2));
      this.cue(3.25, () => {
        this.sound('fx-rumours-crunch', 0.9, 0, 0.2, { gain: 1.1, rate: 0.7 });
        this.dust(1, 0.2, 0.25, 10, '#7a5a3c');
        this.who(0).play(DISMAY);
      });
      this.cue(4, () => {
        this.sound('fx-rumours-servo', 0.3, 0.6, 0.2);
        this.who(1).play(GIGGLE);
      });
      this.cue(5.4, () =>
        this.sound('fx-rumours-servo', 0.3, 0.6, 0.2, { rate: 1.15 }),
      );
      for (const i of [0, 1, 2]) this.watch(i, g.position.x, 0.4, 0.2);
      return;
    }
    if (level === 1) {
      let size = 0.62;
      for (const [n, at] of [1.1, 2.1, 3.1].entries()) {
        size += ((TALL - 0.62) / 3) * spring(t, at, 0.8);
        this.cue(at, () => {
          this.sound('fx-rumours-grow', 0, 1, -2, {
            rate: 1 - n * 0.16,
            gain: 1.1,
          });
          this.sound('fx-rumours-servo', 0, 2, -2, {
            rate: 0.8 - n * 0.12,
            gain: 1.4,
          });
          this.thud(0, -2, 0.3 + n * 0.2);
          this.dust(0, -2, 0.7 + n * 0.3, 14);
          this.who(n + 1).play(LEAP);
        });
      }
      g.scale.setScalar(size);
      this.stride(t * 0.5, 0, -0.25 + 0.5 * ramp(t, 4, 5));
      // Both arms go up, like in the films.
      const lift = ramp(t, 4.2, 5.2);
      for (const a of bot.arms) a.arm.rotation.x = 1.9 * lift;
      this.cue(4.2, () =>
        this.sound('fx-rumours-servo', 0, 3, -2, { rate: 0.7, gain: 1.5 }),
      );
      this.cue(3.6, () => {
        this.walk(0, -2.3, 2.6, 4.2);
        this.walk(1, 2.2, 3, 4.2);
        this.sound('fx-laughs-yelp', 0, 1.5, 1);
      });
      this.cue(5.4, () => {
        this.sound('fx-laughs-crowd', 0, 1.5, 2, { gain: 0.6 });
        this.who(2).play(HANDS_ON_HEAD);
        this.who(3).play(POINT);
        this.watch(0, 0, 3, -2);
        this.watch(1, 0, 3, -2);
      });
      this.cue(6.1, () => {
        this.who(0).play(OUT_OF_BREATH);
        this.who(1).play(CALL_FOR_IT);
      });
    } else {
      const k = Math.min(1, t / 4.2);
      g.position.z = -4.2 + 2.6 * k;
      g.rotation.y = Math.PI + (level === 3 ? 0.25 : 0) * ramp(t, 4.2, 5.4);
      this.stride(k * 2, k < 1 ? 1 : 0, 0.22 * ramp(t, 4.4, 5));
      for (const [i, at] of [0.95, 2, 3.05, 4.1].entries())
        this.cue(at, () => {
          this.thud(i % 2 ? 0.5 : -0.5, g.position.z, 0.7);
          this.sound('fx-rumours-iron', 0, 0.3, g.position.z, {
            gain: 1.2,
            rate: 0.75,
          });
          this.dust(i % 2 ? 0.5 : -0.5, g.position.z, 0.8, 14);
          this.who(i + 1).play(LEAP);
        });
      // The board is held out in front with both hands.
      for (const a of bot.arms) {
        a.arm.rotation.x = 0.95;
        a.fore.rotation.x = -0.35;
      }
      this.cue(4.6, () => {
        this.sound('fx-rumours-servo', 0, 2.5, -1.5, { rate: 0.75, gain: 1.3 });
        this.sound('fx-laughs-gasp', 0, 1.5, 1);
        for (const i of [0, 2, 4]) this.who(i).play(i ? DISMAY : HANDS_ON_HEAD);
      });
      this.cue(5.9, () => {
        this.who(1).play(RAISE);
        this.who(3).play(level === 3 ? CLAP : ARGUE);
      });
      g.updateWorldMatrix(true, true);
      this.p
        .set(0, 0.36, -0.42)
        .multiplyScalar(TALL)
        .applyQuaternion(g.quaternion)
        .add(g.position);
      this.board.position.copy(this.p);
      this.board.rotation.y = g.rotation.y + Math.PI;
      this.board.scale.setScalar(1.12);
      // Behind the ear on the far side.
      if (level === 3) {
        this.p
          .set(0.13, 0.985, 0.122)
          .multiplyScalar(TALL)
          .applyQuaternion(g.quaternion)
          .add(g.position);
        this.bloom.position.copy(this.p);
        this.bloom.rotation.set(0.1, g.rotation.y, 0.2, 'YXZ');
        this.bloom.scale.setScalar(5);
      }
    }
    for (let i = 0; i < 5; i += 1)
      if (!this.who(i).way)
        this.watch(i, g.position.x, g.scale.x * 0.75, g.position.z);
  }
  shot(t: number, eye: Vector3, target: Vector3): void {
    if (this.level === 0) {
      eye.set(-0.4 + t * 0.12, 1, 3.4 - t * 0.12);
      target.set(-0.5 + ramp(t, 0, 3) * 0.7, 0.4, 0);
    } else if (this.level === 1) {
      eye.set(1.9 - t * 0.2, 1.1, 5.6 + ramp(t, 1, 4) * 1.6);
      target.set(0, 0.5 + ramp(t, 1.1, 4) * 1.9, -2);
    } else {
      eye.set(-1.7 + t * 0.2, 1.2, 7.2);
      target.set(0, 2.3, -2);
    }
  }
}

// ---------------------------------------------------------------- the pigeon

const BUS = 14;

export class PigeonSet extends RumourSet {
  private readonly bird;
  private readonly hat: Object3D;
  private readonly card: Object3D;
  private readonly p = new Vector3();
  constructor(kit: Kit) {
    super(kit);
    const { shop } = this;
    this.own('aerial', antenna(shop), 0, -1.6, Math.PI);
    this.bird = pigeon(shop);
    this.own('pigeon', this.bird.group);
    this.hat = this.own('dish', dish(shop));
    this.card = this.own(
      'card',
      neckCard(shop, ['VISITOR', 'P. Geon', 'To: Wi-Fi'], 0.32, '#b23a48'),
    );
    this.usual(['bench', 'bin', 'umbrella', 'bag']);
  }
  long(level: number): number {
    return [6, 6.8, 7, 7][level]!;
  }
  solids(): readonly Solid[] {
    return this.level === 0
      ? [[0, -1.6, 0.3]]
      : [
          [-2.3, -2.4, 0.3],
          [0, -3.4, 1.0],
        ];
  }
  protected open(level: number): void {
    const g = this.bird.group;
    this.fold(0);
    // The big one needs the room.
    this.things
      .get('aerial')
      ?.position.set(level ? -2.3 : 0, 0, level ? -2.4 : -1.6);
    if (level === 0) {
      g.scale.setScalar(1);
      g.position.set(-2.6, 3.6, 0.4);
      g.rotation.set(0, -Math.PI / 2, 0);
      this.put(0, 1, -0.3, 0.6);
      this.put(1, -1.2, -0.2, -0.6);
      this.put(2, 2.2, -1.4, 1.5);
      this.put(3, -3, -2.4, Math.PI);
      this.put(4, 3.1, 0.6, 0.8);
      return;
    }
    g.scale.setScalar(BUS);
    g.position.set(0, level === 1 ? 9 : 0, -3.4);
    g.rotation.set(0, level === 3 ? 0.35 : Math.PI, 0);
    this.put(0, 0.9, 0.7, 0);
    this.put(1, -1.3, 0.5, 0);
    this.put(2, 2.8, -0.6, 0.6);
    this.put(3, -3, -0.7, -0.6);
    this.put(4, 3.3, 1.9, 0.4);
    this.dress(0);
  }
  /** 0 folded, 1 stretched out; `beat` moves them. */
  private fold(open: number, beat = 0): void {
    this.bird.wings.forEach((w, i) => {
      const s = i ? 1 : -1;
      w.rotation.set(0, s * open * 1.25, s * open * (0.35 + beat * 0.8), 'YXZ');
      w.scale.set(1, 1 + open * 0.7, 1 + open * 0.55);
    });
  }
  /** Hat and card follow the head and the neck. */
  private dress(t: number): void {
    const { group: g, head } = this.bird;
    g.updateWorldMatrix(true, true);
    const { at } = this.kit;
    this.p.set(0, 0.03, 0.002).applyMatrix4(head.matrixWorld).sub(at);
    this.hat.position.copy(this.p);
    this.hat.rotation.set(0.15, t * 0.6, 0.12);
    this.hat.scale.setScalar(1.25);
    this.p.set(0, 0.196, -0.092).applyMatrix4(g.matrixWorld).sub(at);
    this.card.position.copy(this.p);
    this.card.rotation.set(0, g.rotation.y, 0);
    this.card.scale.setScalar(1.75);
  }
  protected act(t: number): void {
    const { bird, level } = this;
    const g = bird.group;
    if (level === 0) {
      const k = ramp(t, 0.2, 2.2);
      g.position.set(-2.6 + 2.6 * k, 3.6 - 1.1 * k, 0.4 - 2 * k);
      g.rotation.y = -Math.PI / 2 - (Math.PI / 2) * ramp(t, 2.4, 3);
      this.fold(1 - ramp(t, 2, 2.4), Math.sin(t * 34));
      for (const at of [0.3, 0.8, 1.3, 1.8])
        this.cue(at, () =>
          this.sound('fx-rumours-flap', g.position.x, 3, g.position.z, {
            gain: 0.7,
            rate: 1.3,
          }),
        );
      this.cue(2.2, () =>
        this.sound('fx-rumours-tap', 0, 2.5, -1.6, { gain: 0.6 }),
      );
      this.cue(3.2, () => this.sound('fx-rumours-coo', 0, 2.6, -1.6));
      this.cue(4.6, () =>
        this.sound('fx-rumours-coo', 0, 2.6, -1.6, { rate: 1.06 }),
      );
      this.cue(2.8, () => this.who(0).play(ARGUE));
      this.cue(3.6, () => this.who(1).play(POINT));
      bird.head.rotation.y =
        t > 3 ? Math.round(Math.sin(t * 1.3) * 2) * 0.3 : 0;
      bird.head.position.z = -0.092 - 0.006 * Math.max(0, Math.sin(t * 5));
      for (const i of [0, 1, 2]) this.watch(i, 0, 2.6, -1.6);
      return;
    }
    if (level === 1) {
      const k = ramp(t, 0.5, 3);
      g.position.y = 9 * (1 - k);
      this.fold(1 - ramp(t, 3, 3.7), Math.sin(t * 9) * (1 - ramp(t, 2.8, 3.2)));
      for (const at of [0.5, 1.2, 1.9, 2.6])
        this.cue(at, () => {
          this.sound('fx-rumours-flap', 0, 4, -3, { gain: 1.6, rate: 0.55 });
          this.dust(
            (this.kit.random() - 0.5) * 4,
            -1 + this.kit.random() * 2,
            1.1,
            14,
          );
        });
      this.cue(1.2, () => {
        for (let i = 0; i < 5; i += 1) this.who(i).play(HANDS_ON_HEAD);
      });
      this.cue(2.95, () => {
        this.thud(0, -3.2, 1);
        this.dust(0, -3, 2, 34);
        for (let i = 0; i < 5; i += 1) this.who(i).play(LEAP);
        this.sound('fx-laughs-yelp', 0, 1.5, 0.6);
      });
      this.cue(5.4, () => {
        this.who(0).play(ARGUE);
        this.who(1).play(CALL_FOR_IT);
        this.who(2).play(POINT);
      });
    } else {
      this.fold(
        0.5 *
          Math.max(0, Math.sin((t - 2.2) * 2.4)) *
          (t > 2.2 && t < 3.5 ? 1 : 0),
        Math.sin(t * 9),
      );
      this.cue(2.3, () => {
        this.sound('fx-rumours-flap', 0, 3, -3, { gain: 1.5, rate: 0.6 });
        this.dust(1.5, -1.5, 1.2, 16);
        this.dust(-1.5, -1.5, 1.2, 16);
        for (let i = 0; i < 5; i += 1)
          this.who(i).play(i % 2 ? LEAP : HANDS_ON_HEAD);
      });
      this.cue(4.6, () => {
        this.who(0).play(NOD);
        this.who(1).play(level === 3 ? THINK : ARGUE);
        this.who(2).play(POINT);
        this.who(3).stand(STERN);
        this.who(4).play(CALL_FOR_IT);
      });
    }
    for (const at of [3.9, 5.4])
      this.cue(at, () =>
        this.sound('fx-rumours-coo', 0, 3, -3, { gain: 1.7, rate: 0.52 }),
      );
    // Pigeons nod in jerks; big ones too.
    const jerk = Math.max(0, Math.sin(t * 3.2)) ** 3;
    bird.head.rotation.y =
      t > 3.4 ? Math.round(Math.sin(t * 0.9) * 1.4) * 0.22 : 0;
    bird.head.position.z = -0.092 - 0.012 * jerk;
    this.dress(t);
    for (let i = 0; i < 5; i += 1)
      this.watch(i, 0, 2.4 + g.position.y * 0.6, -3);
  }
  shot(t: number, eye: Vector3, target: Vector3): void {
    if (this.level === 0) {
      eye.set(1.5 - t * 0.15, 1.4, 3.2);
      target.set(0, 1.9, -1.4);
    } else {
      eye.set(-2.6 + t * 0.32, 1.25, 7.2);
      target.set(
        0,
        this.level === 1 ? 3.6 - ramp(t, 1.5, 3.4) * 1.5 : 2.15,
        -2.8,
      );
    }
  }
}
