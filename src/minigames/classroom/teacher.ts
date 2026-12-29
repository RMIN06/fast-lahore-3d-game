import { CylinderGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import type { Athlete, Stance } from '../sports/athlete';
import { BoardWriting } from './board';
import {
  CAP,
  COUGH,
  EXPLAIN,
  POINT,
  STERN,
  STROLL,
  TEACH,
  THINK,
  WATCH,
  boardStance,
} from './poses';
import type { Motion } from '../sports/athlete';
import type { Classroom } from './room';
import { clamp, ease, wrap } from './stage';
import type { ClassStage } from './stage';
import type { Teacher, Tell } from './teachers';

// The teacher's body: writes real words with the hand at the marker, turns with
// the head first, looks along the rows, walks between them. The rules decide
// what to do (mind.ts); what the teacher sees comes from where this head looks.

/** How far from the board the teacher stands. */
const REACH = 0.56;
const WALK = 1.05;

export type Doing =
  | 'write'
  | 'tell'
  | 'turn'
  | 'look'
  | 'half'
  | 'walk'
  | 'return'
  | 'scold'
  | 'free';

export class TeacherActor {
  readonly body: Athlete;
  readonly board: BoardWriting;
  doing: Doing = 'free';
  /** Which way the eyes look, in the room's frame (yaw, 0 = at the board). */
  gaze = 0;
  /** Of the present action (s). */
  t = 0;
  private seconds = 1;
  private targetGaze = 0;
  private gazeRate = 4;
  private yaw = Math.PI;
  private turnRate = 3;
  private readonly writing = boardStance();
  private route: [number, number][] = [];
  private leg = 0;
  private pauseLeft = 0;
  private glance = 0;
  private readonly height: number;
  /** Hears the steps instead of the usual quiet ones. */
  onStep: (() => void) | undefined;
  /** Share of the glances of a look that go to the player. */
  keen = 0.55;
  /** A half turn goes this much further (0..1). */
  private deep = 0;
  /** How long a walk stops behind the player (s). */
  private linger = 0.9;

  constructor(
    private readonly stage: ClassStage,
    readonly who: Teacher,
    private readonly random: () => number,
  ) {
    const { room } = stage;
    const woman = who.body === 'female';
    this.body = stage.athlete(`teacher:${who.id}`, who.body, who.shirt, TEACH, {
      person: woman ? 'student_f4' : 'teacher',
    });
    this.height = woman ? 0.95 : 1;
    this.board = stage.own(new BoardWriting(room, who.board));
    stage.frame.add(this.board.mesh);
    this.body.holdThing(marker(stage));
    this.body.place(this.standAt(), 0, this.board.mesh.position.z + REACH, 0);
    this.yaw = this.gaze = 0;
  }

  private get room(): Classroom {
    return this.stage.room;
  }
  /** Standing left of the marker, inside the board. */
  private standAt() {
    const { board } = this.room;
    return clamp(this.board.pen.x - 0.27, board.x0 - 0.25, board.x1 - 0.2);
  }
  get x() {
    return this.body.at.x;
  }
  get z() {
    return this.body.at.z;
  }

  /** Angle between the eyes and a place in the room. */
  angleTo(x: number, z: number) {
    return wrap(Math.atan2(-(x - this.x), -(z - this.z)) - this.gaze);
  }
  yawTo(x: number, z: number) {
    return Math.atan2(-(x - this.x), -(z - this.z));
  }
  /** The face is turned to the class. */
  get facing() {
    return Math.abs(wrap(this.gaze)) > 1.35;
  }

  // ----------------------------------------------------------------- orders

  private start(doing: Doing, seconds: number, stance: Stance) {
    this.doing = doing;
    this.t = 0;
    this.seconds = seconds;
    this.body.stand(stance);
  }
  write(seconds: number) {
    this.start('write', seconds, this.writing);
  }
  tell(tell: Tell, seconds: number) {
    const motion: Record<Tell, Motion> = {
      cough: COUGH,
      pause: THINK,
      cap: CAP,
      watch: WATCH,
    };
    this.start('tell', seconds, this.writing);
    this.body.play(motion[tell]);
    const { stage, x, z } = this;
    if (tell === 'cough') {
      const low = this.who.body === 'male';
      stage.sound(low ? 'cough-low' : 'cough-high', x, 1.55, z, 0.9, 0.14);
      stage.talk.say(this.who.name, '*khh-khh*', 'top', 'sound', 1.3);
    } else if (tell === 'cap') stage.sound('marker-cap', x, 1.2, z, 0.95, 0.38);
  }
  /** Round to the class; the head arrives first. */
  look(seconds: number, turn: number, quick: boolean) {
    this.start('look', seconds + turn, TEACH);
    this.turnRate = (Math.PI / turn) * (quick ? 1.25 : 1);
    this.gazeRate = this.turnRate * 1.35;
    this.glance = 0;
  }
  /** Half round and back; `deep` 1: the edge of the eye reaches the class. */
  half(turn: number, deep = 0) {
    this.deep = deep;
    this.start('half', turn * 1.15 + 0.5, TEACH);
    this.turnRate = Math.PI / turn;
    this.gazeRate = this.turnRate;
  }
  /** Down the aisle nearest to `x`, past row `z`, and back. */
  walk(x: number, z: number, linger = 0.9) {
    this.linger = linger;
    const { aisles, depth, desk } = this.room;
    const aisle = aisles.length
      ? aisles.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a))
      : 0;
    const home = this.board.mesh.position.z + REACH;
    // In a lab the first desks stand close to the board.
    const front = this.room.pc ? home : desk && aisle < -1 ? 2.3 : 2.05;
    const end = Math.min(depth - 0.6, z + 1.5);
    this.route = [
      [clamp(this.x, -0.4, 1.6), front],
      [aisle, front + 0.15],
      [aisle, end],
      [aisle, front + 0.1],
      [clamp(this.standAt(), -0.4, 1.6), front],
      [this.standAt(), home],
    ];
    this.leg = 0;
    this.pauseLeft = 0;
    this.start('walk', 60, STROLL);
  }
  scold(x: number, z: number, seconds: number, angry: boolean) {
    this.start('scold', seconds, STERN);
    this.turnRate = 6.5;
    this.gazeRate = 9;
    this.yaw = this.targetGaze = this.yawTo(x, z);
    this.body.play(POINT, 0, angry ? 1.1 : 1);
  }
  explain() {
    if (!this.body.busy) this.body.play(EXPLAIN);
  }
  /** Stand somewhere and look at a place; for games without a lesson. */
  stay(x: number, z: number, lookX: number, lookZ: number) {
    if (this.doing !== 'free') this.start('free', Infinity, TEACH);
    this.route = [[x, z]];
    this.leg = 0;
    this.yaw = this.targetGaze = Math.atan2(-(lookX - x), -(lookZ - z));
    this.turnRate = 4;
    this.gazeRate = 6;
  }
  /** At once back at the board, writing (after a cut). */
  home(seconds: number) {
    this.body.place(this.standAt(), 0, this.board.mesh.position.z + REACH, 0);
    this.yaw = this.gaze = this.targetGaze = 0;
    this.body.root.visible = true;
    this.write(seconds);
  }
  /** The order has been carried out. */
  get done() {
    return this.t >= this.seconds;
  }
  /** Seconds of a look that are left (for the friends who say "clear"). */
  get left() {
    return this.seconds - this.t;
  }

  // ------------------------------------------------------------------ frame

  update(dt: number, focusX: number, focusZ: number) {
    this.t += dt;
    const { body, board } = this;
    const home = board.mesh.position.z + REACH;
    let speed = 0;
    switch (this.doing) {
      case 'write': {
        this.yaw = 0;
        this.turnRate = 4.4;
        this.gazeRate = 6;
        // The words wait until the teacher really looks at the board again.
        const ready = Math.abs(wrap(body.yaw)) < 0.3;
        if (ready) board.write(dt);
        if (board.stroke && this.t > 0.2)
          this.stage.sound(
            'marker-write',
            board.pen.x,
            board.pen.y,
            0.15,
            0.35 + this.random() * 0.4,
          );
        this.targetGaze = clamp(
          -Math.atan2(board.pen.x - this.x, REACH),
          -0.7,
          0.7,
        );
        this.hand(ready);
        const d = Math.hypot(this.standAt() - this.x, home - this.z);
        if (d > 0.1 || body.vx || body.vz) {
          body.go(dt, this.standAt(), home, 0.8, 5);
          speed = 1;
        }
        break;
      }
      case 'tell':
        this.yaw = 0;
        this.targetGaze = 0;
        break;
      case 'look': {
        // Eyes go from group to group; the player gets a fair share of them.
        this.glance -= dt;
        if (this.glance <= 0) {
          this.glance = 0.7 + this.random() * 0.9;
          const { width, rows } = this.room;
          const mine = this.random() < this.keen;
          const x = mine ? focusX : (this.random() - 0.5) * width * 0.8,
            z = mine
              ? focusZ
              : rows[0]! + this.random() * (rows[rows.length - 1]! - rows[0]!);
          const a = this.yawTo(x, z);
          // Always round over the right shoulder, the way he came.
          this.targetGaze = a < 0 ? a + Math.PI * 2 : a;
          this.yaw = Math.PI + clamp(this.targetGaze - Math.PI, -0.45, 0.45);
        }
        break;
      }
      case 'half': {
        const out = this.t < this.seconds * 0.5;
        this.yaw = out ? 1.35 + 0.3 * this.deep : 0;
        this.targetGaze = out ? 1.75 + 0.7 * this.deep : 0;
        break;
      }
      case 'walk':
        speed = this.stroll(dt, focusX, focusZ);
        break;
      case 'free': {
        const [x, z] = this.route[0] ?? [this.x, this.z];
        if (Math.hypot(x - this.x, z - this.z) > 0.06) {
          body.go(dt, x, z, WALK, 5);
          speed = 1;
        }
        break;
      }
      default:
    }
    if (!speed && (body.vx || body.vz)) body.push(dt, 0, 0, 6);
    body.face(dt, this.yaw, this.turnRate);
    // The neck does not go further than this from the chest.
    const wanted = this.targetGaze;
    const free = body.yaw + clamp(wrap(wanted - body.yaw), -1.2, 1.2);
    const step = this.gazeRate * dt;
    this.gaze += clamp(wrap(free - this.gaze), -step, step);
    const low = this.doing === 'write' ? board.pen.y : 1.05;
    const far = this.doing === 'write' ? 0.7 : 4.5;
    body.look.set(
      this.x - Math.sin(this.gaze) * far,
      body.look.y + (low - body.look.y) * ease(6, dt),
      this.z - Math.cos(this.gaze) * far,
    );
    if (body.footfall)
      if (this.onStep) this.onStep();
      else this.stage.sound('step-tile', this.x, 0, this.z, 0.5);
  }

  /** The palm goes behind the tip of the marker. */
  private hand(ready: boolean) {
    const { body, board } = this;
    const row = this.writing.tracks.handR[0]!;
    const k = body.solver.scale;
    const c = Math.cos(body.yaw),
      s = Math.sin(body.yaw);
    const dx = board.pen.x - this.x,
      dz = board.mesh.position.z - this.z;
    const lift = board.down ? 0.105 : 0.135;
    row[1] = ready ? (c * dx - s * dz + 0.03) / k : 0.3;
    row[2] = ready ? (board.pen.y - 0.045) / k : 1.35 * this.height;
    row[3] = ready ? (s * dx + c * dz + lift) / k : -0.4;
  }

  private stroll(dt: number, focusX: number, focusZ: number): number {
    const { body } = this;
    const [x, z] = this.route[this.leg]!;
    const back = this.leg >= 3;
    this.turnRate = 3.4;
    this.gazeRate = 3;
    if (this.pauseLeft > 0) {
      this.pauseLeft -= dt;
      this.yaw = this.targetGaze = this.yawTo(focusX, focusZ);
      return 0;
    }
    const left = body.go(dt, x, z, WALK, 5);
    if (left > 0.25) this.yaw = this.yawTo(x, z);
    // Looks to both sides over the desks.
    const near = Math.hypot(focusX - this.x, focusZ - this.z) < 2.6;
    const sweep = Math.sin(this.t * 1.25) * 0.75;
    const toPlayer = this.yawTo(focusX, focusZ);
    this.targetGaze =
      near && Math.abs(wrap(toPlayer - this.yaw)) < 1.3
        ? this.yaw + wrap(toPlayer - this.yaw) * 0.8
        : this.yaw + sweep;
    const last = this.leg === this.route.length - 1;
    if (left < (last ? 0.05 : 0.22)) {
      if (last) {
        this.seconds = this.t;
        return 0;
      }
      this.leg += 1;
      if (this.leg === 3 && !back) this.pauseLeft = this.linger;
    }
    return 1;
  }
}

/** A board marker: grip at the origin, the tip along +Y. */
function marker(stage: ClassStage) {
  const g = new Group();
  g.name = 'marker';
  const part = (
    radius: number,
    length: number,
    y: number,
    color: string,
    top = radius,
  ) => {
    const m = new Mesh(
      stage.own(new CylinderGeometry(top, radius, length, 10)),
      stage.own(new MeshStandardMaterial({ color, roughness: 0.45 })),
    );
    m.position.y = y;
    g.add(m);
  };
  part(0.0085, 0.095, 0.01, '#e9e9ea');
  part(0.0087, 0.03, -0.045, '#1d3f94');
  part(0.006, 0.014, 0.064, '#1d3f94', 0.003);
  return g;
}
