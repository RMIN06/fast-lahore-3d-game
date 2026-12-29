import {
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RingGeometry,
  SphereGeometry,
} from 'three';
import type { BufferGeometry, Material } from 'three';
import { clearFx, lookTo, mayScare } from '../../fx/screen';
import { fxPlay, fxWant } from '../../fx/sound';
import { dcNotice, reward } from '../../state/conduct-store';
import type { Look } from '../../systems/input-map';
import { prefersStill } from '../../ui/motion';
import type { Athlete } from '../sports/athlete';
import type { MiniGameContext, MiniGameResult, Session } from '../types';
import { carried, shown } from './carried';
import { Fright } from './fright';
import type { ClassroomHud } from './hud';
import { Mind, newWatch, sight, tickWatch } from './mind';
import type { Step } from './mind';
import { binModel, crumple, oldPapers, paperMaterial, pileIn } from './paper';
import { GOT_IT, HAND_UP, SLEEP, WAKE } from './paper-poses';
import { SIT_LISTEN, throwStance } from './poses';
import { fillSeats } from './room';
import type { Seat } from './room';
import { Director } from './script';
import { ClassStage, clamp, ease, onStage } from './stage';
import { bounce, setTargets, touches } from './targets';
import type { Set as Targets, Target, TargetId } from './targets';
import { TeacherActor } from './teacher';
import { TEACHERS } from './teachers';
import {
  EYES,
  Flight,
  RADIUS,
  binPlace,
  fly,
  missWord,
  passing,
  throwSeats,
  toss,
} from './throw';
import type { Air, Ball, Bin, Hit, Person } from './throw';

// Paper throw: the bin, a boy who sleeps, a bottle, the fan, a friend's hand,
// all from one chair, with a real paper ball. The teacher writes at the board
// and looks round now and then. Whoever hits the teacher is carried out of the
// class; that story is told in carried.ts.

export const SHEETS = 16;
/** Seconds from nothing to full power; then it falls again. */
const CHARGE = 1.15;
const DOTS = 18;
/** Seconds until the next sheet is in the hand. */
const READY = 0.5;
/** A caught throw costs so many sheets. */
const FINE = 2;
const wave = (t: number) => {
  const k = (t / CHARGE) % 2;
  return k < 1 ? k : 2 - k;
};
const was = { x: 0, y: 0, z: 0 };
const by = { x: 0, y: 0, z: 0 };

const HIT_WORD: Record<TargetId, string> = {
  bin: 'In the bin!',
  sleeper: 'Wake up!',
  bottle: 'Bottle down!',
  fan: 'The fan!',
  hand: 'Caught!',
};

type Phase = 'wait' | 'play' | 'caught' | 'carried' | 'end';
export interface Flying {
  mesh: Mesh;
  flight: Flight;
  told: boolean;
  /** What it was thrown at, and where it has passed closest to it. */
  aim: Target | undefined;
  near: { d: number; x: number; y: number; z: number };
}

/** The chair from which most of the targets can be reached. */
export function throwPlace(room: ClassStage['room'], bin: Bin) {
  let best: { seat: Seat; set: Targets } | undefined,
    most = -Infinity;
  for (const seat of throwSeats(room, bin, 5)) {
    const set = setTargets(room, seat, bin);
    const value = set.targets.length * 3 - Math.abs(seat.z - 6);
    if (value > most) {
      most = value;
      best = { seat, set };
    }
  }
  return best!;
}

export class PaperThrow implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  private readonly stage: ClassStage;
  private readonly fright: Fright;
  private readonly director = new Director();
  private readonly teacher: TeacherActor;
  private readonly mind: Mind;
  private readonly you: Athlete;
  private readonly pose = throwStance();
  private readonly sleeper: Athlete | undefined;
  private readonly friend: Athlete | undefined;
  readonly bin: Bin;
  readonly seat: Seat;
  readonly targets: Target[];
  readonly people: Person[] = [];
  readonly air: Air;
  private readonly wall: Person;
  private readonly shapes: BufferGeometry[];
  private readonly paper: Material;
  private readonly inHand: Mesh;
  private readonly dots = new Group();
  private readonly ring: Mesh;
  private readonly bottle: Group | undefined;
  private bottleFalls = -1;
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
  private phase: Phase = 'wait';
  private t = 0;
  private sheets = SHEETS;
  private block = SHEETS;
  private thrownAll = 0;
  private caught = 0;
  /** Hits without a miss between them. */
  private row = 0;
  /** Seconds the button has been held; below 0 nothing is held. */
  private held = -1;
  /** Seconds since a press that waits for the next sheet; below 0 none does. */
  private wait = -1;
  /** Seconds since the last throw. */
  private thrown = 9;
  private rise = 0;
  private seen = 0;
  private hideHead = false;
  private onCard = 0;
  private bodyThere = true;
  private carriedOut = false;
  /** What stands in the notice. */
  private why = '';
  private outcome: MiniGameResult | undefined;
  private readonly calm = typeof window !== 'undefined' && prefersStill();
  private readonly scare = mayScare();
  private readonly out: () => ReturnType<typeof carried>;

  constructor(private readonly ctx: MiniGameContext) {
    const stage = (this.stage = new ClassStage(ctx));
    const { room } = stage;
    this.fright = new Fright(stage);
    fxWant('paper');
    this.fright.ticking = false;
    this.fright.air(0.5, 0);
    // Friends share one block of paper: twenty sheets, and at least five for each.
    const { count = 1 } = ctx.friends ?? {};
    if (count > 1)
      this.sheets = this.block = Math.max(5, Math.ceil(20 / count));
    this.bin = binPlace(room);
    const { seat, set } = throwPlace(room, this.bin);
    this.seat = seat;
    this.targets = set.targets;
    this.air = { x: 0, z: 0, fans: room.fans };
    this.shapes = [11, 12, 13].map((s) => stage.own(crumple(s)));
    this.paper = paperMaterial(stage);
    stage.frame.add(binModel(stage, this.bin, this.paper, this.shapes[0]!));
    stage.frame.add(oldPapers(this.bin, this.paper, this.shapes));
    this.inHand = new Mesh(this.shapes[0], this.paper);
    // Rose: seen against the white board and against the wall.
    const glow = stage.own(new MeshBasicMaterial({ color: '#ff2f63' }));
    // Not instances: a buffer that is written in every frame makes the graphics
    // chip wait (see also realism/held).
    const dot = stage.own(new SphereGeometry(0.019, 8, 6));
    for (let i = 0; i < DOTS; i += 1) this.dots.add(new Mesh(dot, glow));
    this.dots.visible = false;
    stage.frame.add(this.dots);
    this.ring = new Mesh(
      stage.own(new RingGeometry(0.93, 1, 48)),
      stage.own(
        new MeshBasicMaterial({
          color: '#ffc978',
          transparent: true,
          opacity: 0.7,
          depthTest: false,
          depthWrite: false,
        }),
      ),
    );
    this.ring.rotation.order = 'YXZ';
    this.ring.visible = false;
    this.ring.renderOrder = 5;
    stage.frame.add(this.ring);

    const own = stage.avatar.body === 'female' ? 'achanak' : 'khansi';
    const who = TEACHERS.find((t) => t.id === own) ?? TEACHERS[0]!;
    this.teacher = new TeacherActor(stage, who, ctx.random);
    this.teacher.board.fill(2);
    this.teacher.write(Infinity);
    this.mind = new Mind(who.habits, ctx.luck?.('teacher') ?? ctx.random);
    this.wall = { x: 0, z: 0, r: 0.24, h: 1.76, id: 'teacher' };

    // ---- the class: nobody sits in the way of a throw
    const parts = [set.sleeper, set.hand].filter((s) => s !== undefined);
    const crowd = fillSeats(room, undefined, 60, room.spaceId, [seat, ...parts])
      .filter((s) => this.targets.every((t) => !blocks(s, seat, t)))
      .slice(0, 16);
    stage.work = 'write';
    stage.fill(crowd);
    stage.bring(crowd);
    // Sixteen people round the thrower: only the nearest need all of it.
    stage.nearest(seat.x, seat.z, 2, 3);
    for (const s of [...crowd, ...parts])
      this.people.push({
        x: s.x,
        z: s.z - 0.02,
        r: 0.19,
        h: s === set.sleeper ? 1.02 : 1.24,
        id: s === set.sleeper ? 'sleeper' : s === set.hand ? 'hand' : 'mate',
      });
    this.people.push(this.wall);
    if (set.sleeper) {
      this.sleeper = stage.athlete('sleeper', 'male', '#5f7d4e', SLEEP);
      this.sleeper.place(set.sleeper.x, 0, set.sleeper.z, 0);
    }
    if (set.hand) {
      this.friend = stage.athlete('friend:Tipu', 'male', '#c77b3b', HAND_UP);
      this.friend.place(set.hand.x, 0, set.hand.z, 0);
    }
    if (set.bottle) {
      this.bottle = bottleModel(stage);
      const { x, y, z } = set.bottle;
      this.bottle.position.set(x, y, z);
      stage.frame.add(this.bottle);
    }

    this.you = stage.athlete(
      'you',
      'male',
      stage.avatar.outfitColor,
      this.pose,
      { you: true },
    );
    this.you.holdThing(this.inHand);
    this.you.place(seat.x, 0, seat.z, 0);
    stage.limit.yaw = 1.3;
    this.aimAt(this.targets[0]!);

    const aisle = room.aisles.length
      ? room.aisles.reduce((a, b) =>
          Math.abs(b - seat.x) < Math.abs(a - seat.x) ? b : a,
        )
      : 0;
    const thrower = {
      fright: this.fright,
      teacher: this.teacher,
      seat,
      aisle,
      say: (text: string, seconds?: number) =>
        stage.talk.say(who.name, text, 'top', 'say', seconds),
      body: (there: boolean) => {
        this.bodyThere = there;
      },
      notice: () => dcNotice(this.why),
      eyes: () => ({ ...this.eyes(), ...stage.view }),
    };
    this.out = () => (this.scare ? carried(thrower) : shown(thrower));
  }

  /** Friends share one block of paper and one list of targets. */
  forFriends() {
    return this.targets.flatMap((t, i) => (t.hit ? [i] : []));
  }
  fromFriend(fact: number, name: string) {
    const t = this.targets[fact];
    if (!t || t.hit || this.phase === 'end' || this.phase === 'carried')
      return true;
    if (this.phase !== 'play') return false;
    this.scored(t);
    this.stage.talk.cheer(`${name} hit the ${t.id}!`);
    return true;
  }

  private get next(): Target | undefined {
    return this.targets.find((t) => !t.hit);
  }
  private aimAt(t: Target) {
    const { stage, seat } = this;
    const far = Math.hypot(t.x - seat.x, seat.z - t.z);
    stage.view.yaw = clamp(Math.atan2(t.x - seat.x, seat.z - t.z), -1.2, 1.2);
    stage.view.pitch = clamp(Math.atan2(t.y - EYES, far), -0.6, 0.3) * 0.6;
  }
  private eyes() {
    return {
      x: this.seat.x,
      y: 1.17 + (EYES - 1.17) * this.rise,
      z: this.seat.z - 0.14,
    };
  }
  private go(phase: Phase) {
    this.phase = phase;
    this.t = 0;
    this.held = this.wait = -1;
    this.stage.forget();
  }

  // ------------------------------------------------------------------- frame

  whileCard(dt: number) {
    this.stage.warmOnCard((this.onCard += dt));
    if (this.phase === 'wait') this.frame(dt);
    else this.look(dt);
  }

  update(dt: number) {
    if (this.outcome) return;
    if (this.phase === 'wait') {
      this.go('play');
      this.teacher.write(7);
      this.step = { do: 'write', seconds: 7 };
    }
    this.t += dt;
    this.thrown += dt;
    const { teacher, watch } = this;
    if (this.phase === 'play') this.lesson(dt);
    else {
      tickWatch(watch, dt, 0, 0);
      if (this.phase === 'caught' && this.t - dt < 1.4 && this.t >= 1.4)
        lookTo({ red: 0, edges: 0 }, 0.6);
      // First the words of the teacher, then the paper from the office.
      if (this.phase === 'caught' && this.t - dt < 2.4 && this.t >= 2.4)
        dcNotice('Caught throwing paper in class');
      if (this.phase === 'caught' && teacher.done) {
        teacher.write(5);
        this.step = { do: 'write', seconds: 5 };
        this.go('play');
        this.check();
      } else if (this.phase === 'end' && this.t > 2.4) this.finish();
    }
    this.frame(dt);
  }

  private frame(dt: number) {
    const { stage, teacher, fright, seat, director } = this;
    this.wall.x = teacher.x;
    this.wall.z = teacher.z;
    if (this.phase === 'carried') director.update(dt);
    else {
      teacher.update(dt, seat.x, seat.z);
      if (this.phase !== 'caught') {
        const writes = teacher.doing === 'write';
        stage.attention.set(
          writes ? teacher.board.pen.x : teacher.x,
          1.5,
          writes ? 0.15 : teacher.z,
        );
      }
    }
    this.friend?.look.set(seat.x, 1.3, seat.z);
    this.sleeper?.look.set(
      this.sleeper.at.x,
      this.sleeper.busy ? 1.6 : 0.5,
      this.sleeper.at.z - 3,
    );
    if (!stage.frozen) this.papers(dt);
    this.bottleRolls(dt);
    fright.update(dt);
    this.body(dt);
    this.look(dt);
    this.arc();
    this.mark();
    stage.update(dt);
    if (this.hideHead) return;
    const head = this.you.root.getObjectByName('head');
    if (!head) return;
    head.scale.setScalar(1e-3);
    this.hideHead = true;
  }

  private look(dt: number) {
    const { stage, fright } = this;
    if (fright.shot.on) {
      fright.film(dt);
      return;
    }
    // Keys can aim as well: slowly, for exact throws.
    if (this.phase === 'play') {
      const { right, up } = stage.axes();
      stage.view.yaw = clamp(stage.view.yaw + right * dt * 0.45, -1.3, 1.3);
      stage.view.pitch = clamp(stage.view.pitch + up * dt * 0.4, -0.7, 0.5);
    }
    const e = this.eyes();
    stage.film(
      dt,
      e.x,
      e.y,
      e.z,
      stage.view.yaw,
      stage.view.pitch,
      this.held >= 0 && !this.calm ? 51 : 57,
    );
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
      if (this.wait >= 0 && this.sheets > 0 && this.thrown > READY) {
        // Pressed while the hand was still fetching a sheet: it starts now.
        this.held = Math.min(this.wait, this.thrown - READY);
        this.wait = -1;
        stage.sound('paper-crumple', undefined, 0, 0, 0.35);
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
    // The arm in the air, and a little while after a throw.
    watch.wanted = this.held >= 0 || this.thrown < 0.25;
    if (tickWatch(watch, dt, this.seen, teacher.who.habits.eyes * 1.35))
      this.wasCaught();
  }

  private decide() {
    const { teacher } = this;
    const step = (this.step = this.mind.next(1 - this.sheets / this.block));
    const { turn } = teacher.who.habits;
    if (step.do === 'write') teacher.write(step.seconds * 1.2);
    else if (step.do === 'tell') teacher.tell(step.tell, step.seconds);
    else if (step.do === 'half') teacher.half(turn);
    // Nobody could throw for half a minute: here a walk is only a look.
    else if (step.do === 'walk') teacher.look(3, turn, false);
    else teacher.look(Math.min(3.5, step.seconds), turn, step.quick);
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
    if (this.sheets <= 0) return;
    this.thrown = 0;
    this.sheets -= 1;
    this.thrownAll += 1;
    const mesh = new Mesh(shapes[this.sheets % shapes.length], this.paper);
    mesh.castShadow = true;
    const ball = this.start({ ...this.dot }, power, view);
    this.flying.push({
      mesh,
      told: false,
      aim: this.next,
      near: { d: Infinity, x: 0, y: 0, z: 0 },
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
    stage.sound('swing', undefined, 0, 0, 0.25 + 0.2 * power);
    if (this.sheets === 3 && this.next)
      stage.talk.cheer('3 sheets left!', false, 1.4);
    if (this.sheets > 0)
      stage.sound('paper-crumple', undefined, 0, 0, 0.5, 0.35);
  }

  // ------------------------------------------------------------------ papers

  /** Heads go with the paper that is in the air. */
  private follow() {
    const { flying, stage } = this;
    const f = flying[flying.length - 1];
    if (!f || f.flight.over || this.phase !== 'play') return;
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
      const { ball } = f.flight;
      // Small steps: a fast ball would jump over a hand.
      for (let left = dt; left > 1e-6 && !f.flight.over; left -= 1 / 120) {
        was.x = ball.x;
        was.y = ball.y;
        was.z = ball.z;
        f.flight.update(Math.min(left, 1 / 120), (h) => this.touched(f, h));
        if (!f.told && this.phase === 'play') this.reaches(f);
        if (f.aim && passing(was, ball, f.aim, by) < f.near.d) {
          f.near.d = Math.hypot(by.x - f.aim.x, by.y - f.aim.y, by.z - f.aim.z);
          f.near.x = by.x;
          f.near.y = by.y;
          f.near.z = by.z;
        }
      }
      f.mesh.position.set(ball.x, ball.y, ball.z);
      if (!f.flight.over)
        f.mesh.rotation.set(ball.spin * 1.3, ball.spin, ball.spin * 0.7);
    }
  }

  /** The things that are not walls: bottle, fan, hand. */
  private reaches(f: Flying) {
    for (const t of this.targets) {
      if (t.id === 'bin' || !touches(t, was, f.flight.ball, RADIUS)) continue;
      if (t.hit && t.id !== 'fan') continue;
      f.told = true;
      bounce(t.id, f.flight.ball, this.ctx.random);
      if (t.id === 'hand') {
        // It stays in the hand.
        f.flight.over = true;
        f.mesh.visible = false;
      }
      this.scored(t);
      return;
    }
  }

  private touched(f: Flying, h: Hit) {
    const { stage } = this;
    const { ball } = f.flight;
    if (h.what === 'bin') {
      f.told = true;
      // It lies in the bin, with the others.
      const n = this.flying.filter((p) => p.flight.over).length;
      Object.assign(ball, pileIn(this.bin, n));
      stage.sound('paper-bin', ball.x, 0.3, ball.z, 1);
      this.scored(this.targets[0]!);
      return;
    }
    if (h.what === 'rest') {
      if (!f.told) {
        f.told = true;
        this.missed(f);
        stage.react('social.sitLaugh', 2, 2.4, this.ctx.random);
      }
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
    if (h.what !== 'person' || this.phase !== 'play') return;
    if (h.id === 'teacher') this.hitTeacher();
    else if (h.id === 'sleeper' && !f.told) {
      const t = this.targets.find((q) => q.id === 'sleeper');
      if (t && !t.hit) {
        f.told = true;
        this.scored(t);
      }
    } else if (h.id === 'mate' && h.speed > 1.5)
      stage.talk.say('A classmate', 'Oye!', 'top', 'whisper', 1.2);
  }

  /** A ball that did nothing says where it went, so the next one is better. */
  private missed(f: Flying) {
    this.row = 0;
    const t = f.aim;
    if (!t || t.hit || this.phase !== 'play' || f.near.d === Infinity) return;
    const word = missWord(this.seat, t, f.near);
    this.stage.talk.cheer(word, false, 1.3);
  }

  /** Something was hit: everybody sees what comes of it. */
  private scored(t: Target) {
    const { stage, ctx, fright } = this;
    const first = !t.hit;
    t.hit = true;
    const at = stage.world(t.x, t.y, t.z);
    const react: Record<TargetId, () => void> = {
      bin: () => {
        stage.react('crowd.sitApplaud', 5, 1.8, ctx.random);
      },
      sleeper: () => {
        fxPlay('fx-paper-wake', { at, vital: true });
        this.sleeper?.play(WAKE);
        stage.talk.say('The sleeper', 'Present, sir!', this.side(t), 'shout');
        fright.play('fx-laugh-one', { delay: 0.5 }, t.x + 1, 1.2, t.z + 1);
        fright.play('fx-laugh-giggle', { delay: 0.7 }, t.x - 1, 1.2, t.z + 1.4);
        stage.react('social.sitLaugh', 8, 2.6, ctx.random);
      },
      bottle: () => {
        fxPlay('fx-paper-bottle', { at, vital: true });
        this.bottleFalls = 0;
        stage.react('crowd.sitOhNo', 6, 1.8, ctx.random);
      },
      fan: () => {
        fxPlay('fx-paper-fan', { at, vital: true });
        stage.react('crowd.sitOhNo', 9, 1.6, ctx.random);
        if (first) stage.talk.say('Tipu', 'Duck!', 'right', 'whisper', 1.4);
      },
      hand: () => {
        fxPlay('fx-paper-catch', { at, vital: true });
        this.friend?.play(GOT_IT);
        this.friend?.stand(SIT_LISTEN);
        stage.talk.say('Tipu', 'Howzat!', this.side(t), 'whisper');
        stage.react('crowd.sitApplaud', 7, 1.8, ctx.random);
      },
    };
    react[t.id]();
    // Hit again: it may have been the last sheet.
    if (!first) return this.check();
    const n = this.targets.filter((q) => q.hit).length;
    this.row += 1;
    stage.talk.cheer(
      this.row > 1
        ? `${this.row} in a row! ${n} of ${this.targets.length}`
        : `${HIT_WORD[t.id]} ${n} of ${this.targets.length}`,
      true,
      1.4,
    );
    this.check();
  }

  private side(t: Target) {
    return this.stage.sideOf(t.x, t.z, this.seat.x, this.seat.z);
  }

  private bottleRolls(dt: number) {
    const { bottle } = this;
    if (!bottle || this.bottleFalls < 0 || this.bottleFalls > 1.7) return;
    const t = (this.bottleFalls += dt);
    const k = Math.min(1, t / 0.18);
    // Over it goes, along the desk, and down in front of it.
    bottle.rotation.x = (-Math.PI / 2) * k * k;
    const at = this.targets.find((q) => q.id === 'bottle')!;
    const roll = clamp((t - 0.18) / 0.72, 0, 1);
    bottle.position.z = at.z - 0.62 * roll - 0.3 * clamp(t - 0.9, 0, 0.8);
    bottle.rotation.y = roll * 0.5;
    const fall = clamp(t - 0.72, 0, 1);
    const top = at.y - 0.13 + 0.035;
    bottle.position.y = Math.max(0.035, top - 4.9 * fall * fall);
  }

  /** The end when all is hit, or when the last sheet lies on the floor. */
  private check() {
    if (this.phase !== 'play') return;
    if (this.next) {
      if (this.sheets > 0 || this.flying.some((f) => !f.flight.over)) return;
    } else this.stage.react('crowd.sitCheer', 12, 2.6, this.ctx.random);
    this.stage.sound('bell', 0, 2.8, this.stage.room.depth, 0.45);
    this.go('end');
  }

  private finish() {
    const n = this.targets.filter((t) => t.hit).length,
      all = this.targets.length;
    const won = n === all;
    if (won)
      reward({
        mission: 'paperthrow',
        points: 10,
        bombs: 1,
        text: 'Mission done: +1 bomb',
      });
    this.outcome = this.sum(
      won ? 'You hit everything, and never the teacher' : 'No paper left',
    );
  }
  private sum(summary: string): MiniGameResult {
    const n = this.targets.filter((t) => t.hit).length;
    return {
      summary,
      score: {
        hits: n,
        all: this.targets.length,
        left: this.sheets,
        throws: this.thrownAll,
        caught: this.caught,
        out: Number(this.carriedOut),
      },
      details: [
        `Hit: ${n} of ${this.targets.length}`,
        `Paper balls thrown: ${this.thrownAll}, left over: ${this.sheets}`,
      ],
    };
  }

  // ------------------------------------------------------------------ caught

  /** Seen with the arm in the air. The second time is one too many. */
  private wasCaught() {
    const { stage, teacher, seat } = this;
    this.caught += 1;
    this.watch.wanted = false;
    this.watch.suspicion = 0;
    stage.talk.clear();
    if (this.caught > 1) {
      this.carry('Caught throwing paper again');
      return;
    }
    this.sheets = Math.max(0, this.sheets - FINE);
    teacher.scold(seat.x, seat.z, 3.2, true);
    stage.sound('desk-slap');
    this.fright.play('gasp');
    if (this.scare) {
      lookTo({ red: 0.3, edges: 0.7 }, 0.1);
    }
    stage.talk.say(
      teacher.who.name,
      'I saw that. Next time you leave this room.',
      'top',
      'shout',
      3,
    );
    stage.talk.cheer(`Caught! −${FINE} sheets`, false, 1.8);
    stage.stare(seat.x, 1.1, seat.z, 2.6);
    this.go('caught');
  }

  private hitTeacher() {
    this.stage.talk.clear();
    this.carry('Threw paper at the teacher');
  }

  private carry(why: string) {
    this.go('carried');
    this.carriedOut = true;
    this.why = why;
    this.director.play(this.out(), () => {
      if (this.scare) lookTo({ black: 1 }, 0.4);
      this.outcome = this.sum(
        why.startsWith('Threw')
          ? 'You hit the teacher. The class will tell this story for years'
          : 'Thrown out of the class',
      );
    });
  }

  // ------------------------------------------------------------ hand and arc

  private body(dt: number) {
    const { you } = this;
    you.root.visible = this.bodyThere && this.phase !== 'end';
    const low = this.teacher.facing || this.phase !== 'play';
    if (this.phase !== 'carried')
      this.rise += ((low ? 0 : 1) - this.rise) * ease(low ? 9 : 5, dt);
    const { tracks } = this.pose;
    const k = you.solver.scale;
    tracks.hip[0]![2] = -0.385 + 0.24 * this.rise;
    const row = tracks.handR[0]!;
    const { yaw } = this.stage.view;
    // The body turns with the eyes, but not all the way.
    if (this.phase !== 'carried') you.face(dt, -yaw * 0.8, 6);
    const turn = yaw + you.yaw;
    const c = Math.cos(turn),
      s = Math.sin(turn);
    // Low enough to see the teacher over it.
    let side = 0.25,
      up = 1.0 + 0.14 * this.rise,
      ahead = 0.46;
    if (this.held >= 0) {
      // Back over the shoulder as the power grows; it trembles at the end.
      const p = wave(this.held);
      side = 0.24 + 0.004 * p * Math.sin(this.t * 40);
      up = 1.46 + p * 0.06;
      ahead = 0.3 - p * 0.24;
    } else if (this.thrown < 0.3) {
      side = 0.12;
      up = 1.52 - this.thrown;
      ahead = 0.62;
    } else if (this.thrown < 0.7) {
      // Below the desk for the next page.
      up = 0.85;
      ahead = 0.3;
    }
    row[1] = (side * c + ahead * s) / k;
    row[2] = up / k;
    row[3] = (side * s - ahead * c) / k;
    this.inHand.visible = this.thrown > 0.55 && this.sheets > 0;
  }

  /** The way of the ball for a second (a bin far away is as long), in still air: the rest is feeling. */
  private arc() {
    const on = this.held >= 0;
    this.dots.visible = on;
    if (!on) return;
    const b = this.start(this.dot, wave(this.held));
    let gone = false;
    for (let i = 0; i < DOTS; i += 1) {
      for (let j = 0; j < 7; j += 1) fly(b, this.still, 0.0085);
      const dot = this.dots.children[i]!;
      // Nothing is drawn under the floor or behind the board.
      gone ||= b.y < 0.03 || b.z < 0.03;
      dot.visible = !gone;
      // Those far away are what one aims with: they are not the smallest.
      dot.scale.setScalar(0.6 + i * 0.065);
      dot.position.set(b.x, b.y, b.z);
    }
  }

  /** A soft ring round what is next. */
  private mark() {
    const t = this.next;
    const on = t !== undefined && this.phase === 'play';
    this.ring.visible = on;
    if (!on) return;
    const e = this.eyes();
    const size = (t.r + 0.06) * (1 + 0.06 * Math.sin(this.t * 4));
    this.ring.position.set(t.x, t.y, t.z);
    this.ring.scale.setScalar(size);
    // Always round for the player's eyes.
    this.ring.rotation.y = Math.atan2(e.x - t.x, e.z - t.z);
    this.ring.rotation.x = -Math.atan2(
      e.y - t.y,
      Math.hypot(e.x - t.x, e.z - t.z),
    );
  }

  // --------------------------------------------------------------------- hud

  private goal(): string {
    const { phase, teacher } = this;
    if (phase === 'carried')
      return this.scare
        ? 'You are carried out of the class'
        : 'You are sent out of the class';
    if (phase === 'caught') return 'Sit still';
    if (phase === 'end')
      return this.next ? 'No paper left' : 'You hit everything!';
    if (teacher.facing)
      return this.held >= 0
        ? 'Arm down! Press Q'
        : 'Sit still: the teacher looks';
    return this.next?.goal ?? '';
  }

  /** What a hand can do now; under the eyes of the teacher only wait. */
  private keys(): ClassroomHud['keys'] {
    if (this.phase !== 'play') return [];
    const aim = { key: 'Mouse or arrows', label: 'aim' };
    const down = { key: 'Q', label: 'put the arm down' };
    if (this.held >= 0)
      return this.teacher.facing
        ? [down]
        : [{ key: 'Let go of Space', label: 'throw' }, aim, down];
    return this.teacher.facing || this.sheets <= 0
      ? [aim]
      : [aim, { key: 'Hold Space', label: 'more power' }];
  }

  hud() {
    const live = this.phase === 'play' || this.phase === 'caught';
    const classroom: ClassroomHud = {
      chips: live
        ? [
            {
              label: 'Sheets',
              value: String(this.sheets),
              hot: this.sheets < 4,
            },
            {
              label: 'Hit',
              value: this.targets.map((t) => (t.hit ? '●' : '○')).join(''),
            },
          ]
        : [],
      meters: live
        ? [
            {
              id: 'suspicion',
              label: 'Noticed',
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
      keys: this.keys(),
      compact: true,
      watched: live && this.held >= 0 ? Math.min(1, this.seen) : 0,
      state: [
        this.phase,
        this.teacher.who.id,
        this.teacher.doing,
        this.targets.filter((t) => t.hit).length,
        this.sheets,
        this.caught,
        this.carriedOut ? 'out' : 'in',
      ].join('|'),
    };
    return {
      score: `${this.targets.filter((t) => t.hit).length} of ${this.targets.length} hit`,
      status: live ? `${this.sheets} sheets left` : '',
      goal: this.goal(),
      help: 'Hold Space, let go to throw · Q put it down',
      classroom,
    };
  }

  result() {
    return this.outcome;
  }

  dispose() {
    clearFx(0.2);
    this.stage.dispose();
  }
}

/** Does this chair stand in the way of a throw? */
function blocks(s: Seat, from: Seat, t: Target): boolean {
  if (t.id === 'fan') return false;
  const dx = t.x - from.x,
    dz = t.z - from.z;
  const k = clamp(
    ((s.x - from.x) * dx + (s.z - from.z) * dz) / (dx * dx + dz * dz),
    0,
    1,
  );
  const room = t.id === 'sleeper' || t.id === 'hand' ? 0.42 : 0.5;
  return Math.hypot(from.x + dx * k - s.x, from.z + dz * k - s.z) < room;
}

function bottleModel(stage: ClassStage): Group {
  const g = new Group();
  const water = stage.own(
      new MeshStandardMaterial({ color: '#5fa8c9', roughness: 0.2 }),
    ),
    cap = stage.own(
      new MeshStandardMaterial({ color: '#d2452f', roughness: 0.5 }),
    );
  const part = (r: number, top: number, h: number, y: number, m: Material) => {
    const mesh = new Mesh(stage.own(new CylinderGeometry(top, r, h, 20)), m);
    mesh.position.y = y;
    mesh.castShadow = true;
    g.add(mesh);
  };
  part(0.036, 0.036, 0.17, 0.085, water);
  part(0.036, 0.014, 0.045, 0.1925, water);
  part(0.016, 0.016, 0.022, 0.226, cap);
  return g;
}

export const startPaper = (ctx: MiniGameContext): Session =>
  onStage(() => new PaperThrow(ctx));
