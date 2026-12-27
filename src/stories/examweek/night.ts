import {
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SphereGeometry,
  Vector3,
  DoubleSide,
  AdditiveBlending,
} from 'three';
import type { Ray } from 'three';
import { fxLoop, fxPlay, fxWant } from '../../fx/sound';
import type { FxLoop } from '../../fx/sound';
import { lookTo, shake } from '../../fx/screen';
import { Puffs } from '../../minigames/board/puffs';
import type { Vec3 } from '../../minigames/types';
import type { Athlete, Stance } from '../../minigames/sports/athlete';
import { CharacterRig } from '../../world/character-mesh';
import { npcLook } from '../../world/npc-meshes';
import { clamp, headless, lerp, smooth, wrap } from '../scene/set';
import { ChaiGlass, Kit, lamp, markerPen, shutBook } from '../scene/things';
import { Book, PAGE, roundTexture, TOP } from './book';
import type { ExamDay } from './data';
import { clockText, Drowsy, GLASSES, HOUR, NIGHT } from './rules';
import { nearer, PenHands } from './pen';
import type { Night } from './rules';
import type { Scene, World } from './scene';
import { coveredLook } from '../covered';

// The night before: an open book under a lamp, a marker, chai, a mosquito.

const TABLE = 0.76;
const BOOK_Z = -0.44;
/** The body sits this far to the right of the fold. */
const ASIDE = 0.13;
/** The marker writes this fast (m/s): nobody reads faster. */
const READS = 0.054;
const SEAT: Stance['tracks'] = {
  hip: [[0, 0, -0.385, 0.06]],
  turn: [[0, -0.06, 0, 0]],
  spine: [[0, 0.3, 0, 0]],
  footL: [[0, -0.13, 0, -0.36]],
  footR: [[0, 0.13, 0, -0.36]],
  step: [[0, 1, 1]],
  toe: [[0, 0, 0]],
  reach: [[0, 1, 1]],
  handL: [[0, -0.27, 0.8, -0.3]],
  elbowL: [[0, -0.9, -0.3, 0.4]],
  elbowR: [[0, 0.75, -0.55, 0.5]],
};
export const SEATED: Stance = {
  width: 0.13,
  stagger: 0,
  // The right hand is turned by PenHands.
  hold: true,
  tracks: { ...SEAT, handR: [[0, 0.2, 0.8, -0.3]], curl: [[0, 0.2, 0.5]] },
};

/** Whoever sleeps over the books opposite: a man beside a man, a woman beside a woman. */
export const FRIENDS = {
  male: { name: 'Bilal', wakes: 'Kya hua?! Is it the exam?', pitch: 1 },
  female: {
    name: 'Rabia',
    wakes: 'Kya hua?! Did I miss the exam?',
    pitch: 1.32,
  },
} as const;

type Doing = 'read' | 'fall' | 'lie' | 'sleep' | 'alarm' | 'over';

export class NightScene implements Scene {
  done = false;
  readonly result: Night = { read: [], glasses: 0, slept: 0, deep: 0.35 };
  /** Hours since 21:00. */
  hour = 0;
  private doing: Doing = 'read';
  private t = 0;
  private readonly root = new Group();
  private readonly kit: Kit;
  readonly book: Book;
  readonly drowsy = new Drowsy();
  private readonly you: Athlete;
  private readonly hands: PenHands;
  private readonly glass: ChaiGlass;
  private readonly glassHome = new Vector3(0.25, TABLE, -0.68);
  private readonly steam = new Puffs(26, '#f4ece0', 0.6);
  private readonly rub: FxLoop;
  private readonly friend: CharacterRig | undefined;
  private readonly eye = new Vector3();
  private readonly look = new Vector3();
  private readonly tmp = new Vector3();
  private readonly spot = { x: 0, z: 0 };
  /** Where the mouse is on the table (local). */
  private readonly at = new Vector3(0.1, TABLE + TOP, BOOK_Z + 0.09);
  private down = false;
  private turning = false;
  /** Seconds of the sip, or below 0. */
  private sip = -1;
  private sinking = false;
  private snoreIn = 4;
  private steamIn = 0;
  private wrote = 0;
  // Mosquito
  private readonly fly = new Group();
  private readonly wings: Mesh[] = [];
  private buzz: FxLoop | undefined;
  private flyFor = 0;
  private sat = 0;
  private rounds = 0;
  private slapAt = -1;
  /** Seconds since the hand went for the alarm, or below 0. */
  private hitAt = -1;
  private killed = false;
  /** One laugh a night is enough. */
  private laughed = false;
  private ring: FxLoop | undefined;
  private readonly phone = new Group();

  constructor(
    private readonly w: World,
    day: ExamDay,
    seat: { position: Vec3; yaw: number },
  ) {
    const { set } = w;
    this.kit = new Kit(set);
    const { root, kit } = this;
    root.name = 'night';
    root.position.set(...seat.position);
    root.rotation.y = seat.yaw;
    set.group.add(root);
    root.updateMatrixWorld(true);
    set.bring(...seat.position);
    set.curtain(
      ([x, y, z]) =>
        Math.abs(y - seat.position[1]) < 1.5 &&
        Math.hypot(x - seat.position[0], z - seat.position[2]) < 3.4,
    );
    this.book = new Book(set, day);
    this.book.group.position.set(0, TABLE, BOOK_Z);
    root.add(this.book.group);

    this.you = w.you;
    this.you.root.visible = true;
    this.you.stand(SEATED);
    // Whoever writes with the right hand has the book a little to the left.
    root.localToWorld(this.tmp.set(ASIDE, 0, 0.04 - nearer(this.you)));
    this.you.place(this.tmp.x, seat.position[1], this.tmp.z, seat.yaw);
    this.hands = new PenHands(this.you, root, markerPen(kit), 0.069, [
      0.13,
      TABLE + TOP,
      BOOK_Z + 0.02,
    ]);
    this.you.play(this.hands.motion);

    const light = lamp(kit);
    light.position.set(-0.36, TABLE, -0.68);
    light.rotation.y = 0.35;
    root.add(light);
    // Books that were also on the list.
    for (const [i, color] of ['#2f3d5c', '#7a6a2c', '#3f5f4a'].entries()) {
      const b = shutBook(kit, color, 0.03 + i * 0.004);
      b.position.set(0.02 + i * 0.012, TABLE + i * 0.034, -0.8);
      b.rotation.y = 1.45 + i * 0.13;
      root.add(b);
    }
    // Light of the lamp on the table: a soft warm spot, no real lamp.
    const pool = kit.add(
      root,
      new PlaneGeometry(1.25, 0.95).rotateX(-Math.PI / 2),
      set.own(
        new MeshBasicMaterial({
          color: '#ffbf66',
          map: roundTexture(set),
          transparent: true,
          opacity: 0.3,
          blending: AdditiveBlending,
          depthWrite: false,
        }),
      ),
      -0.03,
      TABLE + 0.002,
      -0.5,
    );
    pool.castShadow = false;
    pool.renderOrder = 1;

    this.glass = new ChaiGlass(kit);
    this.glass.group.position.copy(this.glassHome);
    root.add(this.glass.group, this.flask());
    this.steam.points.name = 'steam';
    root.add(this.steam.points);

    this.phone.position.set(0.36, TABLE, -0.5);
    this.phone.rotation.y = -0.3;
    kit.add(
      this.phone,
      kit.box(0.075, 0.009, 0.155, 0.004),
      '#17191e',
      0,
      0.005,
    );
    const screen = kit.sign(
      0.068,
      0.146,
      128,
      (g, pw, ph) => {
        g.fillStyle = '#c8412f';
        g.fillRect(0, 0, pw, ph);
        g.fillStyle = '#fff';
        g.textAlign = 'center';
        g.font = '700 38px sans-serif';
        g.fillText('06:30', pw / 2, 90);
        g.font = '22px sans-serif';
        g.fillText('UTH JAO!', pw / 2, 140);
      },
      true,
    );
    screen.mesh.rotation.x = -Math.PI / 2;
    screen.mesh.position.y = 0.0102;
    this.phone.add(screen.mesh);
    root.add(this.phone);
    this.mosquito();

    if (set.drawn) {
      const own = set.avatar.body;
      const { body, look } = coveredLook(
        npcLook({
          id: `exam:${this.mate.name.toLowerCase()}`,
          archetype: 'student',
          body: own,
          spawn: [0, 0, 0],
          spawnAt: 0,
          activities: [],
        }),
      );
      this.friend = new CharacterRig(body, look);
      this.friend.group.position.set(w.across[0], w.across[1], w.across[2]);
      this.friend.group.rotation.y = w.acrossYaw;
      set.group.add(this.friend.group);
    }
    this.rub = fxLoop('fx-exam-rub', { gain: 0 });
    fxWant('laugh');
    set.cut();
    w.eyes.lids = 1;
    this.goal = 'Pull the marker along the big sentence';
  }

  goal: string;
  /** The friend on the other side of the table. */
  get mate() {
    return FRIENDS[this.w.set.avatar.body];
  }

  private flask() {
    const g = new Group();
    const { kit } = this;
    kit.add(g, kit.pipe(0.042, 0.2), kit.paint('#a43227', 0.35, 0.2), 0, 0.1);
    kit.add(g, kit.pipe(0.043, 0.02), kit.paint('#d9dade', 0.3, 0.7), 0, 0.2);
    kit.add(
      g,
      kit.pipe(0.034, 0.05, 0.031),
      kit.paint('#d9dade', 0.3, 0.7),
      0,
      0.232,
    );
    kit.add(g, kit.box(0.012, 0.11, 0.03, 0.005), '#22252b', 0.052, 0.12);
    g.position.set(0.42, TABLE, -0.76);
    return g;
  }

  private mosquito() {
    const { kit, fly } = this;
    const dark = kit.paint('#2a2320', 0.7);
    kit.add(fly, new SphereGeometry(0.0022, 8, 6), dark, 0, 0.004, 0);
    kit.add(
      fly,
      kit.pipe(0.0012, 0.008, 0.0009, 6),
      dark,
      0,
      0.0036,
      0.005,
      [1.35, 0, 0],
    );
    kit.add(fly, new SphereGeometry(0.0014, 8, 6), dark, 0, 0.0044, -0.003);
    kit.add(
      fly,
      kit.pipe(0.0002, 0.006, 0.0002, 4),
      dark,
      0,
      0.0025,
      -0.006,
      [-0.9, 0, 0],
    );
    for (const s of [-1, 1])
      for (const z of [-0.002, 0.001, 0.004])
        kit.add(
          fly,
          kit.pipe(0.0002, 0.008, 0.0002, 4),
          dark,
          s * 0.0036,
          0.002,
          z,
          [0, 0, s * 0.9],
        );
    const film = kit.set.own(
      new MeshBasicMaterial({
        color: '#e9eef2',
        transparent: true,
        opacity: 0.45,
        side: DoubleSide,
        depthWrite: false,
      }),
    );
    for (const s of [-1, 1]) {
      const wing = kit.add(
        fly,
        new PlaneGeometry(0.009, 0.0036).translate(s * 0.0045, 0, 0),
        film,
        0,
        0.0056,
        0.001,
      );
      wing.rotation.x = -Math.PI / 2;
      this.wings.push(wing);
    }
    fly.scale.setScalar(2.1);
    fly.visible = false;
    this.root.add(fly);
  }

  // --------------------------------------------------------------- controls

  private onTable(ray: Ray) {
    const p = this.tmp.copy(ray.origin);
    const d = ray.direction;
    const y = this.root.position.y + TABLE + TOP;
    if (d.y > -0.02) return;
    p.addScaledVector(d, (y - p.y) / d.y);
    this.root.worldToLocal(p);
    if (Math.abs(p.x) < 0.7 && p.z > -1.1 && p.z < 0.1) this.at.copy(p);
  }
  move(ray: Ray) {
    this.onTable(ray);
  }
  press(ray: Ray) {
    this.onTable(ray);
    this.down = true;
    if (this.doing !== 'read') return void this.space();
    const { book, at } = this;
    const z = at.z - BOOK_Z;
    this.turning =
      book.done &&
      !book.last &&
      at.x > PAGE.w * 0.25 &&
      at.x < PAGE.w * 1.35 &&
      Math.abs(z) < PAGE.h * 0.7;
    if (
      this.sip < 0 &&
      Math.hypot(at.x - this.glassHome.x, at.z - this.glassHome.z) < 0.09
    )
      this.drink();
  }
  release() {
    this.down = false;
  }
  key(code: string): boolean {
    if (code === 'Space') this.space();
    else if (code === 'KeyE') this.drink();
    else if (code === 'KeyQ') this.lie();
    else if (code === 'KeyD' || code === 'ArrowRight') {
      // Without a mouse drag: the page goes over by itself.
      if (this.doing === 'read' && this.book.done && !this.book.last)
        this.auto = true;
    } else return false;
    return true;
  }
  private auto = false;

  private space() {
    if (this.doing === 'read') {
      if (!this.drowsy.jerk()) return;
      fxPlay('fx-exam-gasp');
      shake(0.012, 0.25);
      this.sinking = false;
    } else if (this.doing === 'lie') this.slap();
    else if (this.doing === 'alarm' && this.t > 0.7) this.stopAlarm();
  }

  private drink() {
    if (this.doing !== 'read' || this.sip >= 0) return;
    if (this.result.glasses >= GLASSES)
      return this.w.set.talk.cheer('The flask is empty.', false);
    this.sip = 0;
    this.result.glasses += 1;
    fxPlay('fx-exam-snatch', { gain: 0.25 });
  }

  // ------------------------------------------------------------------- frame

  update(dt: number) {
    this.t += dt;
    const { set, eyes } = this.w;
    headless(this.you);
    if (this.doing === 'read') this.read(dt);
    else if (this.doing === 'fall') this.fallen();
    else if (this.doing === 'lie') this.lying(dt);
    else if (this.doing === 'sleep') this.sleeping(dt);
    else if (this.doing === 'alarm') this.ringing(dt);
    const lids =
      this.doing === 'read'
        ? this.drowsy.lids * 0.93
        : this.doing === 'lie'
          ? 0.3
          : this.doing === 'alarm'
            ? // One eye opens, falls shut, opens again.
              this.t > 0.55 && this.t < 0.8
              ? 0.8
              : 0.18
            : eyes.lids;
    const rate = this.doing === 'read' && lids < eyes.lids ? 7 : 5;
    if (this.doing !== 'fall' && this.doing !== 'sleep')
      eyes.lids += (lids - eyes.lids) * Math.min(1, dt * rate);
    this.cup(dt);
    this.camera(dt);
    this.book.swim.value = this.doing === 'read' ? this.drowsy.lids : 0;
    this.book.update(dt);
    this.fumes(dt);
    const { friend } = this;
    if (friend)
      friend.move({
        state: 'sit',
        distance: 0,
        dt,
        act: 'study.headDown',
        table: TABLE,
        seat: 0.45,
      });
    if ((this.snoreIn -= dt) < 0 && this.doing !== 'over') {
      this.snoreIn = 5.5 + this.w.random() * 5;
      const [x, y, z] = this.w.across;
      const { pitch } = this.mate;
      fxPlay('fx-exam-snore', {
        at: [x, y + 0.9, z],
        gain: 0.7 / pitch,
        rate: pitch,
      });
    }
    set.talk.update(0);
  }

  private read(dt: number) {
    const { book, drowsy, at } = this;
    this.hour += dt / HOUR;
    if (this.sip < 0 || this.sip > 1.2) {
      if (drowsy.update(dt, this.hour / NIGHT.hours)) return this.fall();
    }
    if (drowsy.value > 0.62 && !this.sinking) {
      this.sinking = true;
      fxPlay('fx-exam-creak');
    }
    if (drowsy.value < 0.4) this.sinking = false;
    lookTo(
      { edges: 0.5, blur: drowsy.lids > 0.25 ? drowsy.lids * 2.6 : 0 },
      0.3,
    );

    // The marker follows the mouse; pressed down it writes.
    const speed = READS * (1 - 0.75 * drowsy.lids);
    const writes =
      this.down &&
      !this.turning &&
      this.sip < 0 &&
      book.turn === 0 &&
      book.mark(at.x, at.z - BOOK_Z, speed * dt);
    this.wrote += ((writes ? 1 : 0) - this.wrote) * Math.min(1, dt * 14);
    this.rub.set({
      gain: this.wrote,
      rate: 0.92 + 0.12 * Math.sin(this.t * 9),
    });
    const { read } = this.result;
    for (let i = 0; i < book.marked.length; i += 1)
      if (book.marked[i] === 1 && !read.includes(i)) {
        read.push(i);
        fxPlay('fx-exam-got');
        this.w.set.talk.cheer(
          [
            'Got it.',
            'In the head.',
            'Samajh aa gaya!',
            'Easy.',
            'Noted.',
            'Pakka.',
          ][i]!,
          true,
          1,
        );
      }
    this.flip(dt);
    const hold = this.down ? 0 : 0.018;
    if (this.sip < 0) {
      this.hands.write(dt, at.x, TABLE + TOP + hold, at.z, 26);
    }
    this.hands.other(dt, -0.27, TABLE + 0.035, BOOK_Z + 0.16, 5);

    if (book.last && book.done && !this.finished) {
      this.finished = true;
      this.w.set.talk.cheer('The whole book! Now sleep.', true, 2);
    }
    this.goal =
      drowsy.value > 0.5
        ? 'Your eyes are closing: press Space!'
        : book.done
          ? book.last
            ? 'Everything is read. Q: sleep on the table'
            : 'Pull the page over to the left'
          : this.result.read.length
            ? 'Mark the next sentence, or sleep (Q)'
            : 'Hold the mouse and pull the marker along the big sentence';
    if (this.hour >= NIGHT.hours) {
      this.w.set.talk.cheer('Six o’clock. The night is over.', false, 1.6);
      this.begin('alarm');
    }
  }
  private finished = false;

  private flip(dt: number) {
    const { book, at } = this;
    if (!book.done || book.last) return;
    let to = book.turn;
    if (this.auto) to += dt * 1.8;
    else if (this.turning && this.down)
      to +=
        (clamp((PAGE.w * 0.95 - at.x) / (PAGE.w * 1.75), 0, 0.985) - to) *
        Math.min(1, dt * 16);
    else {
      if (this.turning) this.auto = book.turn > 0.42;
      this.turning = false;
      if (!this.auto) {
        // The corner lifts by itself: here one can pull.
        const lift = 0.075 + 0.03 * Math.sin(this.t * 4);
        to += (lift - to) * Math.min(1, dt * 6);
      }
    }
    const before = book.turn;
    if (book.flip(to)) {
      this.auto = this.turning = false;
      this.paged = false;
    } else if (before < 0.4 && book.turn >= 0.4 && !this.paged) {
      this.paged = true;
      fxPlay('fx-exam-page');
    }
  }
  private paged = false;

  /** The hand takes the glass, it comes up, everything is steam, and back. */
  private cup(dt: number) {
    const { glass, eyes } = { glass: this.glass, eyes: this.w.eyes };
    const near =
      this.sip >= 0
        ? smooth((this.sip - 0.9) / 0.5) * (1 - smooth((this.sip - 2.1) / 0.6))
        : 0;
    eyes.steam += (near * 0.95 - eyes.steam) * Math.min(1, dt * 6);
    if (this.sip < 0) return;
    const before = this.sip;
    this.sip += dt;
    const s = this.sip;
    const up = smooth((s - 0.45) / 0.65) * (1 - smooth((s - 2.1) / 0.6));
    const p = glass.group.position;
    p.lerpVectors(this.glassHome, this.tmp.set(-0.01, 0.97, -0.25), up);
    glass.group.rotation.x = up * (0.35 + 0.75 * smooth((s - 1.2) / 0.5));
    const take = smooth(s / 0.4) * (1 - smooth((s - 2.75) / 0.35));
    this.hands.empty(
      dt,
      lerp(this.at.x + 0.1, p.x + 0.075, take),
      lerp(TABLE + TOP + 0.05, p.y + 0.05, take),
      lerp(this.at.z + 0.12, p.z + 0.075, take),
      18,
      0,
      TABLE + TOP,
    );
    if (before < 1.25 && s >= 1.25) {
      this.w.set.sound('sip', undefined, 0.8);
      this.drowsy.chai();
      this.sinking = false;
    }
    if (s > 1.25) glass.level = Math.max(0.06, 1 - (s - 1.25) / 0.7);
    if (before < 2.7 && s >= 2.7) {
      this.w.set.sound('cup', undefined, 0.6);
      this.w.set.talk.cheer(
        this.result.glasses === 1
          ? 'Aah. Awake!'
          : this.result.glasses === 2
            ? 'Two glasses. The hand trembles a little.'
            : 'Three! You can hear colours.',
        this.result.glasses === 1,
        1.6,
      );
    }
    if (s > 3.1) {
      this.sip = -1;
      glass.group.rotation.x = 0;
      if (this.result.glasses < GLASSES) {
        glass.level = 1;
        this.w.set.sound('tea-pour', undefined, 0.35);
      }
    }
    glass.update();
  }

  private fumes(dt: number) {
    this.steamIn -= dt;
    if (this.steamIn < 0 && this.glass.level > 0.5) {
      this.steamIn = 0.13;
      const p = this.glass.group.position;
      const r = this.w.random;
      this.steam.emit({
        x: p.x + (r() - 0.5) * 0.02,
        y: p.y + 0.09,
        z: p.z + (r() - 0.5) * 0.02,
        vx: (r() - 0.5) * 0.02,
        vy: 0.09,
        vz: (r() - 0.5) * 0.02,
        life: 1.6,
        from: 0.02,
        to: 0.09,
        thick: 0.16,
      });
    }
    this.steam.update(dt);
  }

  private camera(dt: number) {
    const { eye, look, root } = this;
    const { set } = this.w;
    let fov = 50,
      rate = 7,
      roll = 0;
    if (this.doing === 'read' || this.doing === 'fall') {
      const sink =
        this.doing === 'fall'
          ? 1
          : smooth((this.drowsy.value - 0.5) / 0.5) * 0.75;
      const nod = sink * 0.03 * Math.sin(this.t * 2.6);
      const x =
        this.book.now === this.book.open
          ? -0.025
          : this.book.now > 0
            ? 0.025
            : 0;
      eye.set(x * 0.6 + 0.01, 1.24 - sink * 0.27 + nod, -0.17 - sink * 0.1);
      look.set(x, TABLE, BOOK_Z - 0.045 + sink * 0.03);
      roll = sink * 0.16 * Math.sin(this.t * 1.1 + 0.6);
      rate = this.doing === 'fall' ? 12 : 5;
      if (this.sip >= 0) look.y += 0.02;
      fov = 48 - sink * 6;
    } else if (this.doing === 'lie' || this.doing === 'alarm') {
      eye.set(-0.03, TABLE + 0.12, -0.27);
      look.set(0.4, TABLE + 0.045, -0.66);
      roll = this.doing === 'lie' ? 0.62 : 0.5;
      fov = 44;
      rate = 3.2;
    } else return;
    root.localToWorld(eye);
    root.localToWorld(look);
    set.roll += (roll - set.roll) * Math.min(1, dt * 4);
    set.film(dt, eye, look, fov, rate);
  }

  // -------------------------------------------------------------------- sleep

  private begin(doing: Doing) {
    this.doing = doing;
    this.t = 0;
    this.down = this.turning = false;
    this.rub.set({ gain: 0 });
    lookTo({ blur: 0 }, 0.2);
    if (doing === 'alarm') {
      this.w.hold(6.5);
      this.buzz?.stop();
      this.fly.visible = false;
      const p = this.root.localToWorld(this.tmp.set(0.36, TABLE, -0.5));
      this.ring = fxLoop('fx-exam-alarm', { gain: 0.9, at: [p.x, p.y, p.z] });
      lookTo({ black: 0 }, 0.5);
      this.goal = 'Space: hit the alarm!';
    }
  }

  /** Too tired: the forehead meets the book. */
  private fall() {
    this.begin('fall');
    this.hour += 1;
    fxPlay('fx-exam-thud', { delay: 0.18 });
    shake(0.05, 0.4);
    this.w.eyes.lids = 1;
  }
  private fallen() {
    if (this.t < 0.25) return;
    lookTo({ black: 1 }, 0.1);
    if (this.t < 1.9) return;
    this.drowsy.value = 0.15;
    lookTo({ black: 0 }, 0.4);
    this.w.set.talk.cheer(
      'An hour is gone. Page 112 is on your cheek.',
      false,
      2.2,
    );
    this.doing = 'read';
    this.t = 0;
    if (this.hour >= NIGHT.hours) this.begin('alarm');
  }

  /** Q: the head goes on the arms. */
  private lie() {
    if (this.doing !== 'read' || this.sip >= 0) return;
    if (!this.result.read.length)
      return this.w.set.talk.cheer('Read one sentence at least!', false);
    this.begin('lie');
    fxPlay('fx-exam-creak');
    this.reachSleep();
    this.goal = 'A mosquito. When it sits down: Space!';
    this.buzz = fxLoop('fx-exam-mosquito', { gain: 0 });
    this.fly.visible = true;
    this.flyFor = 2.6;
  }
  private reachSleep() {
    this.at.set(0.05, 0, -0.35);
  }

  private lying(dt: number) {
    const { fly } = this;
    this.asleep(dt, this.slapAt < 0);
    const k = this.t * 1.7 + this.rounds * 2;
    if (this.slapAt >= 0) return this.slapping(dt);
    if (this.flyFor > 0) {
      this.flyFor -= dt;
      this.sat = 0;
      const land = smooth(1 - this.flyFor / 0.5);
      const s = this.seatOf();
      this.tmp.set(
        0.2 + Math.sin(k * 1.9) * 0.17,
        TABLE + 0.13 + Math.sin(k * 3.3) * 0.055,
        -0.52 + Math.cos(k * 2.3) * 0.13,
      );
      this.tmp.lerp(s, land);
      const dx = this.tmp.x - fly.position.x,
        dz = this.tmp.z - fly.position.z;
      if (Math.hypot(dx, dz) > 1e-4)
        fly.rotation.y += wrap(Math.atan2(-dx, -dz) - fly.rotation.y) * 0.2;
      fly.position.copy(this.tmp);
      const w = this.root.localToWorld(this.tmp);
      const near =
        1 -
        clamp((fly.position.distanceTo(this.eyeLocal) - 0.12) / 0.5, 0, 0.8);
      this.buzz?.set({
        gain: this.flyFor > 0.06 ? 0.5 + near : 0,
        rate: 1 + near * 0.12,
        at: [w.x, w.y, w.z],
        ref: 0.5,
      });
      for (const [i, m] of this.wings.entries())
        m.rotation.y = (i ? 1 : -1) * Math.sin(this.t * 190) * 0.9;
      return;
    }
    // It sits there and cleans its legs.
    fly.position.copy(this.seatOf());
    this.buzz?.set({ gain: 0 });
    for (const [i, m] of this.wings.entries()) m.rotation.y = i ? 0.25 : -0.25;
    this.sat += dt;
    fly.rotation.y += Math.sin(this.t * 21) * 0.02;
    if (this.sat > 1.45) {
      this.w.set.talk.cheer('Ouch! It bites.', false, 1);
      shake(0.01, 0.2);
      this.next();
    }
  }
  private readonly eyeLocal = new Vector3(-0.03, TABLE + 0.12, -0.27);
  private readonly place = new Vector3();
  private seatOf() {
    return this.place.set(
      [0.16, 0.21, 0.12][this.rounds % 3]!,
      TABLE + 0.001,
      [-0.47, -0.55, -0.5][this.rounds % 3]!,
    );
  }
  private next() {
    this.rounds += 1;
    this.flyFor = 1.9 + this.w.random() * 0.9;
    this.sat = 0;
    if (this.rounds >= 3) this.sleep();
  }

  private slap() {
    if (this.slapAt >= 0 || this.t < 0.6) return;
    this.slapAt = 0;
    this.killed = this.flyFor <= 0.12;
  }
  /** The palm comes down on a place of the table. */
  private flat(dt: number, x: number, up: number, z: number, rate: number) {
    this.hands.empty(dt, x + 0.06, TABLE + up + 0.012, z + 0.1, rate, 1, TABLE);
  }
  /** The head lies on the table; the arms lie where they hide nothing. */
  private asleep(dt: number, still: boolean) {
    if (still) this.hands.empty(dt, 0.5, TABLE + 0.04, -0.2, 5, 1, TABLE + TOP);
    this.hands.other(dt, -0.3, TABLE + 0.04, -0.42, 4);
  }
  private slapping(dt: number) {
    const before = this.slapAt;
    this.slapAt += dt;
    const s = this.seatOf();
    const up = this.slapAt < 0.1 ? 0.13 : 0.022;
    this.flat(dt, s.x, up, s.z, 40);
    if (before < 0.17 && this.slapAt >= 0.17) {
      const w = this.root.localToWorld(this.tmp.copy(s));
      fxPlay('fx-exam-slap', { at: [w.x, w.y, w.z] });
      shake(0.02, 0.25);
      this.buzz?.set({ gain: 0 });
      if (this.killed) {
        this.fly.visible = false;
        this.result.deep = [1, 0.85, 0.7][this.rounds] ?? 0.6;
        this.w.set.talk.cheer('Khatam. Silence.', true, 1.4);
      } else {
        this.w.set.talk.say(this.mate.name, this.mate.wakes, 'top', 'whisper');
        // The one who snored sits up, and somebody at the next table saw it.
        if (!this.laughed) {
          this.laughed = true;
          const [x, y, z] = this.w.across;
          fxPlay('fx-laugh-giggle', {
            at: [x, y + 1.1, z],
            gain: 1.2,
            delay: 1.1,
          });
        }
      }
    }
    if (this.slapAt < 0.8) return;
    this.slapAt = -1;
    if (this.killed) this.sleep();
    else this.next();
  }

  private sleep() {
    this.buzz?.stop(0.4);
    this.buzz = undefined;
    this.result.slept = Math.max(0, NIGHT.hours - this.hour);
    this.begin('sleep');
    this.goal = 'Good night';
  }
  private sleeping(dt: number) {
    const { eyes } = this.w;
    eyes.lids = Math.min(1, eyes.lids + dt * 0.9);
    if (this.t < 1.2) return;
    lookTo({ black: 1 }, 0.3);
    // The hours run behind closed eyes.
    this.hour += dt * Math.max(1.5, this.result.slept / 1.5);
    if (this.hour >= NIGHT.hours) {
      this.hour = NIGHT.hours;
      this.begin('alarm');
    }
  }

  private ringing(dt: number) {
    const { phone } = this;
    this.asleep(dt, this.hitAt < 0);
    if (this.hitAt >= 0) {
      // The hand comes down on it. Then it is quiet.
      const before = this.hitAt;
      this.hitAt += dt;
      const { x, z } = phone.position;
      this.flat(dt, x, this.hitAt < 0.13 ? 0.12 : 0.025, z, 34);
      if (before < 0.2 && this.hitAt >= 0.2) {
        this.ring?.stop(0.03);
        this.ring = undefined;
        fxPlay('fx-exam-slap', { gain: 0.9 });
        shake(0.02, 0.3);
      }
      if (this.hitAt > 0.2) phone.rotation.y = -0.22;
      if (this.hitAt > 0.55) this.morning();
      return;
    }
    phone.rotation.y = -0.3 + Math.sin(this.t * 80) * 0.03;
    phone.position.x = 0.36 + Math.sin(this.t * 63) * 0.0016;
    if (this.t > 5) this.stopAlarm();
  }
  private stopAlarm() {
    if (this.hitAt < 0) this.hitAt = 0;
  }
  private morning() {
    this.begin('over');
    this.goal = 'The exam is at eight!';
    lookTo({ black: 1 }, 0.35);
    this.done = true;
  }

  // --------------------------------------------------------------------- hud

  get chips() {
    return [
      {
        label: 'Night',
        value: clockText(NIGHT.from + this.hour),
        hot: this.hour > 7,
      },
      { label: 'Read', value: `${this.result.read.length} of 6` },
      { label: 'Chai', value: `${GLASSES - this.result.glasses} left` },
    ];
  }
  get keys() {
    if (this.doing === 'lie')
      return [{ key: 'Space', label: 'slap when it sits' }];
    if (this.doing === 'alarm')
      return [{ key: 'Space', label: 'hit the alarm' }];
    if (this.doing !== 'read') return [];
    const { book, drowsy, result } = this;
    return [
      ...(!book.done
        ? [{ key: 'Hold click', label: 'mark the sentence' }]
        : book.last
          ? []
          : [{ key: 'Drag', label: 'page to the left' }]),
      ...(drowsy.sleepy ? [{ key: 'Space', label: 'head up!' }] : []),
      ...(result.glasses < GLASSES ? [{ key: 'E', label: 'drink chai' }] : []),
      ...(result.read.length ? [{ key: 'Q', label: 'go to sleep' }] : []),
    ];
  }
  get state() {
    return `night:${this.doing}:${this.result.read.length}:${this.hour.toFixed(1)}`;
  }
  /** Tests and films: where the mouse has to be (local, on the table). */
  /** Where the marker has to go on; `ahead` metres further along the row. */
  target(ahead = 0) {
    this.book.spot(this.spot);
    return this.root.localToWorld(
      this.tmp.set(this.spot.x + ahead, TABLE + TOP, this.spot.z + BOOK_Z),
    );
  }

  /** After the bodies have moved. */
  after() {
    if (this.you.root.visible) this.hands.grip();
  }

  dispose() {
    lookTo({ edges: 0 }, 0.3);
    this.rub.stop();
    this.buzz?.stop();
    this.ring?.stop();
    this.steam.dispose();
    this.friend?.dispose();
    this.root.removeFromParent();
    this.friend?.group.removeFromParent();
    this.you.root.visible = false;
    this.w.set.roll = 0;
  }
}
