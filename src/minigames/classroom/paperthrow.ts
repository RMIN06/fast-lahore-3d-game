import {
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
} from 'three';
import type { Look } from '../../systems/input-map';
import type { BufferGeometry, Material } from 'three';
import { prefersStill } from '../../ui/motion';
import type { Athlete } from '../sports/athlete';
import type { MiniGameContext, MiniGameResult, Session } from '../types';
import type { Card, ClassroomHud } from './hud';
import { Mind, newWatch, sight, starsFor, tickWatch } from './mind';
import type { Step } from './mind';
import { binModel, crumple, oldPapers, paperMaterial, pileIn } from './paper';
import { GIGGLE, SIT_BORED, throwStance } from './poses';
import { fillSeats } from './room';
import type { Seat } from './room';
import { ClassStage, clamp, ease, onStage } from './stage';
import { TeacherActor } from './teacher';
import { TEACHERS } from './teachers';
import {
  EYES,
  Flight,
  binPlace,
  draught,
  fly,
  reward,
  throwSeats,
  toss,
} from './throw';
import type { Air, Ball, Bin, Hit, Person } from './throw';

// Paper throw: from desk to desk, always further from the bin, while the
// teacher writes. Aim, power, arc; the fans and the draught carry the paper.

export const SHEETS = 14;
export const NEEDED = 2;
const STOPS = 5;
export const PAPER_GOALS = [60, 150, 260] as const;
/** From nothing to full power (s); then it falls again. */
const CHARGE = 1.05;
const DOTS = 15;
const CHEER = ['Shabash!', 'Kya baat hai!', 'Oho! Again!', 'Straight in!'];
const SIGH = [
  'Haye…',
  'So close!',
  'Fan ki ghalti.',
  'My grandmother throws better.',
];

type Phase = 'intro' | 'play' | 'move' | 'caught' | 'end';
const m4 = new Matrix4();
/** Seconds until the next sheet is in the hand. */
const READY = 0.55;
const wave = (t: number) => {
  const k = (t / CHARGE) % 2;
  return k < 1 ? k : 2 - k;
};

export interface Flying {
  mesh: Mesh;
  flight: Flight;
  told: boolean;
}

export class PaperThrow implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  private readonly stage: ClassStage;
  private readonly teacher: TeacherActor;
  private readonly mind: Mind;
  private readonly you: Athlete;
  private readonly pose = throwStance();
  private readonly friend: Athlete;
  private readonly friendSeat: Seat;
  readonly bin: Bin;
  readonly seats: Seat[];
  readonly people: Person[] = [];
  readonly air: Air;
  private readonly wall: Person;
  private readonly shapes: BufferGeometry[];
  private readonly paper: Material;
  private readonly inHand: Mesh;
  private readonly dots: InstancedMesh;
  private readonly dot: Ball = {
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    spin: 0,
  };
  private readonly still: Air = { x: 0, z: 0, fans: [] };
  readonly flying: Flying[] = [];
  private readonly watch = newWatch();
  private step: Step | undefined;
  private phase: Phase = 'intro';
  private t = 0;
  stop = 0;
  private hits = 0;
  private sheets = SHEETS;
  private points = 0;
  private streak = 0;
  private bestStreak = 0;
  private scored = 0;
  private caught = 0;
  /** Seconds the button has been held; below 0 nothing is held. */
  private held = -1;
  /** Seconds since a press that waits for the next sheet; below 0 none does. */
  private wait = -1;
  /** Seconds since the last throw. */
  private thrown = 9;
  private rise = 0;
  private seen = 0;
  private hideHead = false;
  private eyeX = 0;
  private eyeZ = 0;
  private outcome: MiniGameResult | undefined;
  private readonly calm = typeof window !== 'undefined' && prefersStill();

  constructor(
    private readonly ctx: MiniGameContext,
    mode: string,
  ) {
    const stage = (this.stage = new ClassStage(ctx));
    const { room } = stage;
    this.bin = binPlace(room);
    this.seats = throwSeats(room, this.bin, STOPS);
    this.air = { x: 0, z: 0, fans: room.fans };
    this.shapes = [11, 12, 13].map((s) => stage.own(crumple(s)));
    this.paper = paperMaterial(stage);
    stage.frame.add(binModel(stage, this.bin, this.paper, this.shapes[0]!));
    this.inHand = new Mesh(this.shapes[0], this.paper);
    this.dots = new InstancedMesh(
      stage.own(new SphereGeometry(0.014, 8, 6)),
      stage.own(
        new MeshBasicMaterial({
          color: '#ffc978',
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        }),
      ),
      DOTS,
    );
    this.dots.frustumCulled = false;
    this.dots.visible = false;
    stage.own(this.dots);
    stage.frame.add(this.dots);

    const who = TEACHERS.find((t) => t.id === mode) ?? TEACHERS[0]!;
    this.teacher = new TeacherActor(stage, who, ctx.random);
    this.teacher.board.fill(2);
    this.teacher.write(Infinity);
    this.mind = new Mind(who.habits, ctx.luck?.('teacher') ?? ctx.random);
    this.wall = { x: 0, z: 0, r: 0.25, h: 1.72, id: 'teacher' };

    // The class sits where it is not in the way of any of the five desks.
    const taken = [...this.seats];
    const crowd = fillSeats(room, undefined, 60, room.spaceId, taken).filter(
      (s) =>
        this.seats.every((from) => {
          if (s.z >= from.z - 0.2)
            return Math.hypot(s.x - from.x, s.z - from.z) > 0.5;
          const k = (from.z - s.z) / (from.z - this.bin.z);
          return Math.abs(from.x + (this.bin.x - from.x) * k - s.x) > 0.5;
        }),
    );
    // One of them has something to say about every throw.
    const middle = this.seats[1]!;
    this.friendSeat = crowd.reduce((a, b) =>
      Math.hypot(b.x - middle.x, b.z - middle.z) <
      Math.hypot(a.x - middle.x, a.z - middle.z)
        ? b
        : a,
    );
    this.friend = stage.athlete('friend:Tipu', 'male', '#c77b3b', SIT_BORED);
    this.friend.place(this.friendSeat.x, 0, this.friendSeat.z, 0);
    const rest = crowd.filter((s) => s !== this.friendSeat).slice(0, 13);
    stage.work = 'write';
    stage.fill(rest);
    stage.bring([...rest, this.friendSeat]);
    stage.frame.add(oldPapers(this.bin, this.paper, this.shapes));
    for (const s of [...rest, this.friendSeat])
      this.people.push({ x: s.x, z: s.z - 0.02, r: 0.19, h: 1.24, id: 'mate' });
    this.people.push(this.wall);

    this.you = stage.athlete(
      'you',
      'male',
      stage.avatar.outfitColor,
      this.pose,
      {
        you: true,
      },
    );
    this.you.holdThing(this.inHand);
    stage.limit.yaw = 1.25;
    this.sit(0);
    this.eyeX = this.seats[0]!.x;
    this.eyeZ = this.seats[0]!.z;
  }

  private get seat() {
    return this.seats[this.stop]!;
  }

  private sit(stop: number) {
    this.stop = stop;
    this.hits = 0;
    const { seat, bin, stage, ctx } = this;
    this.you.place(seat.x, 0, seat.z, 0);
    const luck = ctx.luck?.(`draught ${stop}`) ?? ctx.random;
    Object.assign(this.air, draught(stop, luck));
    stage.view.yaw = Math.atan2(bin.x - seat.x, seat.z - bin.z);
    stage.view.pitch = Math.atan2(bin.h - EYES, seat.z - bin.z);
  }

  private go(phase: Phase) {
    this.phase = phase;
    this.t = 0;
    this.held = this.wait = -1;
    this.stage.forget();
  }

  // ------------------------------------------------------------------- frame

  update(dt: number) {
    const { stage, teacher, watch } = this;
    this.t += dt;
    this.thrown += dt;
    this.wall.x = teacher.x;
    this.wall.z = teacher.z;
    if (this.phase === 'play' || this.phase === 'move') this.lesson(dt);
    else {
      tickWatch(watch, dt, 0, 0);
      if (this.phase === 'caught' && teacher.done) {
        watch.suspicion = 0;
        teacher.write(4);
        this.step = { do: 'write', seconds: 4 };
        this.go('play');
        this.check();
      } else if (
        (this.phase === 'intro' || this.phase === 'end') &&
        this.t > 0.5
      )
        this.cardKeys();
    }
    if (this.phase === 'move' && this.t > 0.9) this.go('play');
    teacher.update(dt, this.seat.x, this.seat.z);
    if (this.phase !== 'caught') {
      const writes = teacher.doing === 'write';
      stage.attention.set(
        writes ? teacher.board.pen.x : teacher.x,
        1.5,
        writes ? 0.15 : teacher.z,
      );
    }
    if (this.friend.busy) this.friend.look.set(this.seat.x, 1.15, this.seat.z);
    else this.friend.look.copy(stage.attention);
    this.papers(dt);
    this.body(dt);
    // Keys can aim as well: slowly, for exact throws.
    if (this.phase === 'play') {
      const { right, up } = stage.axes();
      stage.view.yaw = clamp(stage.view.yaw + right * dt * 0.45, -1.25, 1.25);
      stage.view.pitch = clamp(stage.view.pitch + up * dt * 0.4, -0.7, 0.5);
    }
    this.eyeX += (this.seat.x - this.eyeX) * ease(5, dt);
    this.eyeZ += (this.seat.z - this.eyeZ) * ease(5, dt);
    stage.film(
      dt,
      this.eyeX,
      1.17 + (EYES - 1.17) * this.rise,
      this.eyeZ - 0.14,
      stage.view.yaw,
      stage.view.pitch,
      this.held >= 0 && !this.calm ? 52 : 57,
    );
    this.arc();
    stage.update(dt);
    if (!this.hideHead) {
      const head = this.you.root.getObjectByName('head');
      if (head) {
        head.scale.setScalar(1e-3);
        this.hideHead = true;
      }
    }
  }

  private lesson(dt: number) {
    const { stage, ctx, teacher, watch, seat } = this;
    if (!this.step || teacher.done) this.decide();
    this.seen = sight(
      teacher.angleTo(seat.x, seat.z),
      Math.hypot(seat.x - teacher.x, seat.z - teacher.z),
    );
    const { input } = ctx;
    const down =
      input.isHeld('primary') || input.isHeld('jump') || stage.held('Enter');
    const press =
      stage.strike() ?? (stage.pressed('Enter') ? { ago: 0 } : undefined);
    const end = stage.released();
    if (this.held < 0) {
      if (press) this.wait = press.ago;
      else if (this.wait >= 0) this.wait += dt;
      if (this.wait >= 0 && this.phase === 'play' && this.sheets > 0) {
        if (teacher.facing) {
          this.wait = -1;
          stage.talk.cheer('Sit still!', false, 0.8);
        } else if (this.thrown > READY) {
          // Pressed while the hand was still fetching a sheet: it starts now.
          this.held = Math.min(this.wait, this.thrown - READY);
          this.wait = -1;
        }
      }
      if (!down) this.wait = -1;
    } else this.held += dt;
    if (this.held >= 0) {
      if (input.consume('secondary') || stage.pressed('KeyQ')) this.held = -1;
      else if (!down)
        // Power and view of the moment you let go.
        this.throwIt(
          wave(Math.max(0, this.held - (end?.ago ?? 0))),
          end && stage.viewAt(end),
        );
    }
    watch.wanted = this.held >= 0;
    // An arm in the air is seen faster than a phone.
    if (tickWatch(watch, dt, this.seen, teacher.who.habits.eyes * 1.5))
      this.wasCaught();
  }

  private decide() {
    const { teacher } = this;
    const step = (this.step = this.mind.next(1 - this.sheets / SHEETS));
    if (step.do === 'write') teacher.write(step.seconds);
    else if (step.do === 'tell') teacher.tell(step.tell, step.seconds);
    else if (step.do === 'half') teacher.half(teacher.who.habits.turn);
    else if (step.do === 'walk')
      // Nobody could throw for half a minute: here a walk is only a look.
      teacher.look(3.5, teacher.who.habits.turn, false);
    else teacher.look(step.seconds, teacher.who.habits.turn, step.quick);
  }

  /** Where the paper leaves the hand. */
  private start(out: Ball, power: number, view: Look = this.stage.view) {
    const { seat } = this;
    return Object.assign(
      out,
      toss(
        seat.x + Math.cos(view.yaw) * 0.16,
        EYES + 0.04,
        seat.z - 0.34 + Math.sin(view.yaw) * 0.16,
        // The hand is beside the eye: aim at what the eye looks at.
        view.yaw - 0.16 / Math.max(2, seat.z - this.bin.z),
        view.pitch,
        power,
      ),
    );
  }

  /** Throws now with this power (tests use it, too). */
  throwIt(power = wave(this.held), view?: Look) {
    const { stage, shapes } = this;
    this.held = -1;
    this.thrown = 0;
    this.sheets -= 1;
    const mesh = new Mesh(shapes[this.sheets % shapes.length], this.paper);
    mesh.castShadow = true;
    const ball = this.start({ ...this.dot }, power, view);
    this.flying.push({
      mesh,
      told: false,
      flight: new Flight(
        ball,
        stage.room,
        stage.room.boxes,
        this.people,
        this.bin,
        this.air,
      ),
    });
    stage.frame.add(mesh);
    stage.sound('swing', undefined, 0, 0, 0.25);
    if (this.sheets > 0)
      stage.sound('paper-crumple', undefined, 0, 0, 0.5, 0.35);
  }

  /** Heads go with the paper that is in the air. */
  private follow() {
    const { flying, stage } = this;
    const f = flying[flying.length - 1];
    if (!f || f.flight.over) return;
    const { ball } = f.flight;
    for (const m of stage.mates)
      if (m.habit < 0.8) {
        m.turn = 0.35 + m.habit * 0.5;
        m.turnTo.set(ball.x, ball.y, ball.z);
      }
  }

  private papers(dt: number) {
    this.follow();
    for (let i = 0; i < this.flying.length; i += 1) {
      const f = this.flying[i]!;
      if (!f.flight.over) f.flight.update(dt, (h) => this.touched(f, h));
      const { ball } = f.flight;
      f.mesh.position.set(ball.x, ball.y, ball.z);
      if (!f.flight.over)
        f.mesh.rotation.set(ball.spin * 1.3, ball.spin, ball.spin * 0.7);
    }
  }

  private touched(f: Flying, h: Hit) {
    const { stage, teacher } = this;
    const { ball, touches } = f.flight;
    if (h.what === 'bin') {
      f.told = true;
      // It lies in the bin, with the others.
      const at = pileIn(this.bin, this.scored);
      ball.x = at.x;
      ball.z = at.z;
      ball.y = at.y;
      stage.react('crowd.sitCheer', touches === 0 ? 5 : 3, 2, this.ctx.random);
      this.scored += 1;
      this.streak += 1;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      this.hits += 1;
      const points = reward(this.stop, touches, this.streak);
      this.points += points;
      stage.sound('paper-bin', ball.x, 0.3, ball.z, 1);
      stage.talk.cheer(
        `${touches === 0 ? 'Swish!' : touches >= 2 ? 'What a bounce!' : 'In!'} +${points}`,
      );
      if (this.streak >= 3 || touches !== 1) {
        this.friend.play(GIGGLE);
        this.say(CHEER);
      }
      this.check();
      return;
    }
    if (h.what === 'rest') {
      if (f.told) return;
      f.told = true;
      this.streak = 0;
      // Somebody always finds that funny.
      stage.react('social.sitLaugh', 3, 2.6, this.ctx.random);
      if (this.ctx.random() < 0.5) this.say(SIGH);
      this.check();
      return;
    }
    stage.sound(
      'paper-hit',
      ball.x,
      ball.y,
      ball.z,
      clamp(h.speed / 6, 0.15, 1),
    );
    if (h.what === 'person' && h.id === 'teacher' && this.phase === 'play') {
      stage.talk.say(teacher.who.name, 'WHO threw that?!', 'top', 'shout');
      this.mind.alarm();
      this.decide();
      this.friend.play(GIGGLE);
    } else if (h.what === 'person' && h.speed > 1.5)
      stage.talk.say('A classmate', 'Oye!', 'top', 'whisper', 1.2);
  }

  private say(lines: readonly string[]) {
    const { x, z } = this.friendSeat;
    this.stage.talk.say(
      'Tipu',
      lines[Math.floor(this.ctx.random() * lines.length)]!,
      this.stage.sideOf(x, z, this.seat.x, this.seat.z),
      'whisper',
    );
  }

  /** Next desk, or the end. */
  private check() {
    if (this.phase === 'end' || this.phase === 'caught') return;
    if (this.hits >= NEEDED) {
      if (this.stop + 1 >= STOPS) {
        this.points += this.sheets * 10;
        this.finish();
      } else {
        this.sit(this.stop + 1);
        this.stage.sound('sit', this.seat.x, 0.2, this.seat.z, 0.6);
        this.go('move');
      }
    } else if (this.sheets <= 0 && this.flying.every((f) => f.flight.over))
      this.finish();
  }

  private finish() {
    this.stage.sound('bell', 0, 2.8, this.stage.room.depth, 0.45);
    this.go('end');
  }

  private wasCaught() {
    const { stage, teacher, seat } = this;
    this.caught += 1;
    this.sheets = Math.max(0, this.sheets - 2);
    this.streak = 0;
    this.watch.wanted = false;
    const lines = [
      'Paper is for writing, beta. TWO sheets, give them to me.',
      'Is this a class or a cricket ground? Two sheets, please.',
      'Good arm. Wrong place. Two sheets less!',
    ];
    teacher.scold(seat.x, seat.z, 3.4, this.caught > 1);
    stage.sound('desk-slap');
    stage.talk.clear();
    stage.talk.say(
      teacher.who.name,
      lines[(this.caught - 1) % lines.length]!,
      'top',
      'shout',
      3.3,
    );
    stage.talk.cheer('Caught! −2 sheets', false, 1.6);
    stage.attention.set(seat.x, 1.1, seat.z);
    stage.glance(0.9, seat.x, 1.1, seat.z, 3);
    this.go('caught');
  }

  // ------------------------------------------------------------ hand and arc

  private body(dt: number) {
    // The result is not hidden behind an arm.
    this.you.root.visible = this.phase !== 'end';
    const low = this.teacher.facing || this.phase === 'caught';
    this.rise += ((low ? 0 : 1) - this.rise) * ease(low ? 9 : 5, dt);
    const { tracks } = this.pose;
    const k = this.you.solver.scale;
    tracks.hip[0]![2] = -0.385 + 0.24 * this.rise;
    const row = tracks.handR[0]!;
    const { yaw } = this.stage.view;
    // The body turns with the eyes, but not all the way.
    this.you.face(dt, -yaw * 0.8, 6);
    const turn = yaw + this.you.yaw;
    const c = Math.cos(turn),
      s = Math.sin(turn);
    // Low enough to see the teacher over it.
    let side = 0.25,
      up = 1.02 + 0.14 * this.rise,
      ahead = 0.46;
    if (this.held >= 0) {
      // Back over the shoulder as the power grows.
      const p = wave(this.held);
      side = 0.24;
      up = 1.46 + p * 0.06;
      ahead = 0.3 - p * 0.24;
    } else if (this.thrown < 0.3) {
      side = 0.12;
      up = 1.52 - this.thrown;
      ahead = 0.62;
    } else if (this.thrown < 0.75) {
      // Below the desk for the next page.
      up = 0.85;
      ahead = 0.3;
    }
    row[1] = (side * c + ahead * s) / k;
    row[2] = up / k;
    row[3] = (side * s - ahead * c) / k;
    this.inHand.visible = this.thrown > 0.6 && this.sheets > 0;
  }

  /** The first part of the way, in still air: the rest is feeling. */
  private arc() {
    const on = this.held >= 0;
    this.dots.visible = on;
    if (!on) return;
    const b = this.start(this.dot, wave(this.held));
    for (let i = 0; i < DOTS; i += 1) {
      for (let j = 0; j < 5; j += 1) fly(b, this.still, 0.0085);
      const s = 1.15 - i * 0.05;
      m4.makeScale(s, s, s).setPosition(b.x, b.y, b.z);
      this.dots.setMatrixAt(i, m4);
    }
    this.dots.instanceMatrix.needsUpdate = true;
  }

  // --------------------------------------------------------------------- hud

  private cardKeys() {
    const { input } = this.ctx;
    if (
      this.stage.space() ||
      input.consume('primary') ||
      input.consume('choice1') ||
      this.stage.pressed('Enter')
    )
      this.act(this.phase === 'intro' ? 'go' : 'again');
    else if (input.consume('choice2') && this.phase === 'end')
      this.act('leave');
  }

  act(id: string) {
    if (id === 'go' && this.phase === 'intro') this.go('play');
    else if (id === 'again' && this.phase === 'end') {
      for (const f of this.flying) f.mesh.removeFromParent();
      this.flying.length = 0;
      this.sheets = SHEETS;
      this.points = this.streak = this.bestStreak = this.scored = 0;
      this.caught = 0;
      this.watch.suspicion = 0;
      this.step = undefined;
      this.sit(0);
      this.go('play');
    } else if (id === 'leave' && this.phase === 'end')
      this.outcome = {
        summary: `${this.points} points, ${this.scored} in the bin`,
        score: {
          points: this.points,
          hits: this.scored,
          caught: this.caught,
          stars: starsFor(this.points, PAPER_GOALS),
        },
      };
  }

  private card(): Card | undefined {
    if (this.phase === 'intro')
      return {
        kicker: `${this.teacher.who.subject} · ${this.teacher.who.name}`,
        title: 'Paper throw',
        lines: [
          `${SHEETS} sheets, five desks. Two hits and you move further back.`,
          'Mind the draught and the fans, and sit still when the teacher turns round.',
        ],
        keys: [
          { key: 'Mouse', label: 'aim at the bin (or W A S D)' },
          { key: 'Space', label: 'hold for power, let go to throw' },
          { key: 'Q', label: 'put it down again' },
        ],
        actions: [{ id: 'go', label: 'Tear out a page', key: 'Space' }],
      };
    if (this.phase !== 'end') return undefined;
    const all = this.stop === STOPS - 1 && this.hits >= NEEDED;
    return {
      kicker: all
        ? `All five desks, ${this.sheets} sheets left`
        : 'No paper left',
      title: all
        ? 'The bin has met its master'
        : this.stop >= 2
          ? 'A good arm'
          : 'The floor is full of paper',
      lines: all ? [] : [`You reached desk ${this.stop + 1} of ${STOPS}.`],
      stars: starsFor(this.points, PAPER_GOALS),
      stats: [
        { label: 'Points', value: String(this.points) },
        { label: 'In the bin', value: String(this.scored) },
        { label: 'Best streak', value: String(this.bestStreak) },
      ],
      actions: [
        { id: 'again', label: 'Play again', key: 'Space' },
        { id: 'leave', label: 'Leave the class', key: '2' },
      ],
    };
  }

  /** Draught as the player feels it: arrows to the side it pushes. */
  private draughtText() {
    const { x } = this.air;
    const n = Math.min(3, Math.ceil(Math.abs(x) / 0.5));
    return n === 0 ? 'none' : (x > 0 ? '→' : '←').repeat(n);
  }

  hud() {
    const live = this.phase !== 'intro' && this.phase !== 'end';
    const classroom: ClassroomHud = {
      chips: live
        ? [
            { label: 'Points', value: String(this.points) },
            {
              label: 'Sheets',
              value: String(this.sheets),
              hot: this.sheets < 4,
            },
            { label: 'Desk', value: `${this.stop + 1} of ${STOPS}` },
            {
              label: 'Hits here',
              value:
                '●'.repeat(Math.min(NEEDED, this.hits)) +
                '○'.repeat(Math.max(0, NEEDED - this.hits)),
            },
            { label: 'Draught', value: this.draughtText() },
            ...(this.streak > 1
              ? [{ label: 'Streak', value: String(this.streak) }]
              : []),
          ]
        : [],
      meters: live
        ? [
            {
              id: 'suspicion',
              label: 'Suspicion',
              value: this.watch.suspicion,
              tone: 'danger',
            },
            ...(this.held >= 0
              ? [
                  {
                    id: 'power',
                    label: 'Power',
                    value: wave(this.held),
                    tone: 'good' as const,
                  },
                ]
              : []),
          ]
        : [],
      captions: this.stage.talk.shown,
      toast: this.stage.talk.toast,
      card: this.card(),
      keys:
        this.phase === 'play'
          ? this.held >= 0
            ? [
                { key: 'let go', label: 'throw' },
                { key: 'Q', label: 'put it down' },
              ]
            : [{ key: 'Space', label: 'hold to throw' }]
          : [],
      watched: live && this.held >= 0 ? Math.min(1, this.seen) : 0,
      state: [
        this.phase,
        this.teacher.who.id,
        this.teacher.doing,
        this.stop,
        this.sheets,
        this.scored,
        this.caught,
      ].join('|'),
    };
    return {
      score: `${this.points} points`,
      status: live ? `${this.sheets} sheets left` : '',
      help: 'Hold Space, let go to throw · Q put it down · Esc exit',
      classroom,
    };
  }

  result() {
    return this.outcome;
  }

  dispose() {
    this.stage.dispose();
  }
}

export const startPaper = (ctx: MiniGameContext, mode: string): Session =>
  onStage(() => new PaperThrow(ctx, mode));
