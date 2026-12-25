import {
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Shape,
  ShapeGeometry,
  Vector3,
} from 'three';
import { useAppStore } from '../../state/app-store';
import { walkMap } from '../../state/npc-store';
import { playSound } from '../../systems/audio-events';
import { DEFAULT_PLAYER } from '../../systems/player-controller';
import { loadedCampus } from '../../world/campus';
import { interiorLayouts } from '../../world/interiors';
import type { MiniGameContext, MiniGameResult, Session, Vec3 } from '../types';
import { venueOf } from '../venue';
import type { Venue } from '../venue';
import { Talk } from './hud';
import type { Card, ClassroomHud } from './hud';
import {
  FAR,
  NEAR,
  along,
  arrive,
  excuse,
  fairSeconds,
  graceLeft,
  lengthOf,
  newRoll,
  rollStars,
  secondsLeft,
  tickRoll,
} from './roll';
import type { Roll } from './roll';
import { fillSeats } from './room';
import { ClassStage } from './stage';
import { TeacherActor } from './teacher';
import { TEACHERS } from './teachers';
import type { Teacher } from './teachers';

// Attendance rush: the bell has rung, a friend holds the phone so that you hear
// the register being read, and the room is somewhere else on the campus.

type Phase = 'intro' | 'run' | 'in' | 'end' | 'lost';
const ARROWS = 11,
  GAP = 1.5;
/** The class comes in when the player is this near (m). */
const OPEN = 34;
const UP = new Vector3(0, 1, 0);

const EXCUSES = [
  'Sir, still parking the bike!',
  'Sir, just now I saw them at the stairs!',
  'Sir, one minute, the lace is open!',
];

export class AttendanceRush implements Session {
  readonly freeMovement = true;
  readonly ownsCamera = false;
  private readonly talk = new Talk();
  private readonly who: Teacher;
  private readonly me: string;
  private readonly arrows: InstancedMesh | undefined;
  private readonly spot = { x: 0, y: 0, z: 0, yaw: 0 };
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly p = new Vector3();
  private readonly s = new Vector3(1, 1, 1);
  private phase: Phase = 'intro';
  private t = 0;
  room!: Venue;
  path: Vec3[] = [];
  roll!: Roll;
  private stage: ClassStage | undefined;
  private teacher: TeacherActor | undefined;
  private find = 0;
  private distance = 0;
  private spare = 0;
  private beat = 0;
  private outcome: MiniGameResult | undefined;

  constructor(
    private readonly ctx: MiniGameContext,
    private readonly mode: string,
  ) {
    this.who = TEACHERS[Math.floor(ctx.random() * TEACHERS.length)]!;
    const name = useAppStore
      .getState()
      .profile?.displayName?.trim()
      .split(/\s+/)[0];
    this.me = name ? name.slice(0, 14) : 'You';
    // First, so that nothing is left in the campus when it fails.
    if (!this.choose())
      throw new Error(
        'the walking map is not ready yet. Try again in a moment.',
      );
    if (mode === 'arrows') {
      const v = new Shape();
      v.moveTo(-0.3, -0.12);
      v.lineTo(0, 0.2);
      v.lineTo(0.3, -0.12);
      v.lineTo(0.3, -0.28);
      v.lineTo(0, 0.04);
      v.lineTo(-0.3, -0.28);
      this.arrows = new InstancedMesh(
        // Lies on the floor, the tip to −z.
        new ShapeGeometry(v).rotateX(-Math.PI / 2),
        new MeshBasicMaterial({
          color: '#ffc978',
          transparent: true,
          opacity: 0.8,
          depthWrite: false,
          side: 2,
        }),
        ARROWS,
      );
      this.arrows.name = 'arrows';
      this.arrows.frustumCulled = false;
      this.arrows.visible = false;
      ctx.scene.add(this.arrows);
    }
    globalThis.document?.documentElement.classList.add('playing-rush');
  }

  /**
   * A classroom that is a good run away from here. False without a way: the walking
   * map is away for a moment while the people of the campus are made again.
   */
  private choose(): boolean {
    const { ctx } = this;
    const { route } = walkMap;
    const layouts = interiorLayouts(loadedCampus.campus);
    const rooms = layouts
      .flatMap((l) => l.floors.flatMap((f) => f.rooms))
      .filter((r) => r.kind === 'classroom');
    const from = ctx.from ?? ctx.player.feet();
    let best: { venue: Venue; path: Vec3[]; off: number } | undefined;
    for (let i = 0; i < 14 && best?.off !== 0; i += 1) {
      const r = rooms[Math.floor(ctx.random() * rooms.length)]!;
      const venue = venueOf(loadedCampus.campus, layouts, {
        space: r.spaceId,
      })!;
      const to: Vec3 = [venue.center[0], venue.y, venue.center[1]];
      const path = route?.(from, to);
      if (!path || path.length < 2) continue;
      const d = lengthOf(path);
      const off = d < NEAR ? NEAR - d : d > FAR ? d - FAR : 0;
      if (!best || off < best.off) best = { venue, path, off };
    }
    if (!best) return false;
    this.room = best.venue;
    this.path = best.path;
    this.distance = lengthOf(best.path);
    return true;
  }

  private go(phase: Phase) {
    this.phase = phase;
    this.t = 0;
    const { input } = this.ctx;
    input.consume('interact');
    input.consume('choice1');
    input.consume('choice2');
  }

  private begin() {
    // The way starts where the player stands now.
    this.reroute();
    const seconds = fairSeconds(
      this.path,
      DEFAULT_PLAYER.sprintSpeed,
      this.mode === 'arrows',
    );
    this.roll = newRoll(this.me, seconds, this.ctx.random);
    this.talk.clear();
    this.talk.say(
      this.who.name,
      'Settle down. I will read the register.',
      'top',
      'say',
      3,
    );
    playSound('bell', { strength: 0.5 });
    // Off we go: the eyes turn to where the way leads.
    if (this.arrows && along(this.path, 1.2, this.spot))
      this.ctx.player.setYaw(this.spot.yaw);
    this.go('run');
  }

  private reroute() {
    const path = walkMap.route?.(this.ctx.player.feet(), [
      this.room.center[0],
      this.room.y,
      this.room.center[1],
    ]);
    if (path && path.length > 1) this.path = path;
    this.distance = lengthOf(this.path);
  }

  private get inside() {
    const [x, y, z] = this.ctx.player.feet();
    const { center, u, v, length, width } = this.room;
    const dx = x - center[0],
      dz = z - center[1];
    return (
      Math.abs(y - this.room.y) < 1.2 &&
      Math.abs(dx * u[0] + dz * u[1]) < length / 2 - 0.15 &&
      Math.abs(dx * v[0] + dz * v[1]) < width / 2 - 0.15
    );
  }

  /** The class and its teacher, as soon as somebody could see them. */
  private people() {
    if (this.stage) return;
    const stage = (this.stage = new ClassStage(this.ctx, this.room, true));
    const seats = fillSeats(stage.room, undefined, 22, this.room.id);
    stage.work = 'write';
    stage.fill(seats);
    stage.bring(seats);
    const teacher = (this.teacher = new TeacherActor(
      stage,
      this.who,
      this.ctx.random,
    ));
    teacher.board.fill(3);
    const { lectern } = stage.room;
    teacher.body.place(lectern.x, 0, lectern.z - 0.5, Math.PI);
    teacher.stay(lectern.x, lectern.z - 0.5, 0, stage.room.depth);
  }

  // ------------------------------------------------------------------- frame

  update(dt: number) {
    const { ctx, talk } = this;
    this.t += dt;
    this.beat += dt;
    talk.update(dt);
    if (this.phase === 'run') this.running(dt);
    else if (this.phase === 'in' && this.t > 3.4) this.go('end');
    else if (this.phase === 'lost' && this.t > 3) this.go('end');
    else if (this.phase === 'intro' || this.phase === 'end') {
      if (this.t > 0.4) {
        if (ctx.input.consume('choice1'))
          this.act(this.phase === 'intro' ? 'go' : 'again');
        else if (ctx.input.consume('choice2')) this.act('leave');
      }
    }
    this.draw();
    const { stage, teacher } = this;
    if (stage && teacher) {
      const [x, , z] = ctx.player.feet();
      const { room } = stage;
      const c = Math.cos(room.yaw),
        s = Math.sin(room.yaw);
      const dx = x - room.origin[0],
        dz = z - room.origin[2];
      const px = c * dx - s * dz,
        pz = s * dx + c * dz;
      if (this.phase === 'in') {
        // Everybody turns to the one who comes in.
        teacher.stay(teacher.x, teacher.z, px, pz);
        stage.glance(0.85, px, 1.5, pz, 0.4);
        stage.attention.set(px, 1.5, pz);
      } else stage.attention.set(teacher.x, 1.5, teacher.z);
      teacher.update(dt, px, pz);
      stage.update(dt);
    }
  }

  private running(dt: number) {
    const { ctx, roll, talk, who } = this;
    this.find -= dt;
    if (this.find <= 0) {
      this.find = 1.2;
      this.reroute();
      if (this.distance < OPEN) this.people();
    }
    if (ctx.input.consume('interact') && excuse(roll)) {
      const line = EXCUSES[Math.floor(ctx.random() * EXCUSES.length)]!;
      talk.say('Zain', line.replace('Sir', this.title), 'left', 'whisper', 4);
      talk.say(who.name, 'Hmm. A few seconds, not more.', 'top', 'say', 3);
    }
    if (this.inside) return this.arrived();
    const e = tickRoll(roll, dt);
    if (!e) return;
    if (e.what === 'name') {
      talk.say(who.name, `${e.number}. ${e.name}?`, 'top', 'say', 1.9);
      if (e.number % 3 === 0)
        talk.say(e.name, `Present, ${this.title}!`, 'right', 'whisper', 1.5);
    } else if (e.what === 'you') {
      const text =
        e.call === 1
          ? `${roll.mine + 1}. ${this.me}?`
          : e.call === 2
            ? `${this.me}?! Has anybody seen ${this.me}?`
            : `${this.me}! For the last time!`;
      talk.say(who.name, text, 'top', e.call > 1 ? 'shout' : 'say', 3);
      if (e.call === 1)
        talk.say('Zain', 'RUN! That is you!', 'left', 'whisper');
      playSound('notice');
    } else {
      talk.say(who.name, `${this.me}: absent. Next!`, 'top', 'shout', 3);
      talk.cheer('Absent', false, 2);
      playSound('desk-slap');
      this.go('lost');
    }
  }

  private get title() {
    return this.who.body === 'male' ? 'Sir' : "Ma'am";
  }

  private arrived() {
    const { roll, talk, who } = this;
    this.people();
    this.spare = secondsLeft(roll);
    arrive(roll);
    talk.clear();
    talk.say('You', `Present, ${this.title}!`, 'left', 'say', 3);
    talk.say(
      who.name,
      roll.over === 'present'
        ? this.spare > 8
          ? 'In time, and even smiling. Sit down.'
          : 'One moment later and… sit down.'
        : 'We had almost given you away. Sit down.',
      'top',
      'say',
      3.4,
    );
    talk.cheer(
      roll.over === 'present' ? 'Made it!' : 'Late, but present',
      true,
      2,
    );
    playSound('ui-confirm');
    if (this.arrows) this.arrows.visible = false;
    this.go('in');
  }

  /** Arrows run along the floor in front of the player. */
  private draw() {
    const { arrows, spot, path } = this;
    if (!arrows) return;
    arrows.visible = this.phase === 'run';
    if (!arrows.visible) return;
    const [x, y, z] = this.ctx.player.feet();
    const first = path[0]!;
    // The path is a second old: skip what has been walked since.
    const gone = Math.hypot(x - first[0], y - first[1], z - first[2]);
    const flow = (this.beat * 1.4) % GAP;
    for (let i = 0; i < ARROWS; i += 1) {
      const ahead = gone + 1.4 + i * GAP + flow;
      if (along(path, ahead, spot)) {
        this.p.set(spot.x, spot.y + 0.05, spot.z);
        const edge = Math.min(
          1,
          (ARROWS - i - flow / GAP) / 3,
          (i + flow / GAP + 0.3) / 1,
        );
        this.s.setScalar(Math.max(0.01, edge));
      } else this.s.setScalar(0);
      this.q.setFromAxisAngle(UP, spot.yaw);
      this.m.compose(this.p, this.q, this.s);
      arrows.setMatrixAt(i, this.m);
    }
    arrows.instanceMatrix.needsUpdate = true;
  }

  // --------------------------------------------------------------------- hud

  act(id: string) {
    if (id === 'go' && this.phase === 'intro') this.begin();
    else if (id === 'again' && this.phase === 'end') {
      if (!this.choose()) {
        this.talk.cheer('One moment, please', false, 2);
        return;
      }
      this.clear();
      this.go('intro');
    } else if (id === 'leave' && this.phase === 'end') {
      const { over } = this.roll;
      this.outcome = {
        summary:
          over === 'present'
            ? `Present, with ${Math.round(this.spare)} seconds to spare`
            : over === 'late'
              ? 'Late, but present'
              : 'Marked absent',
        score: {
          present: Number(over !== 'absent'),
          spare: Math.round(this.spare),
          stars: rollStars(this.roll, this.spare),
        },
      };
    }
  }

  private card(): Card | undefined {
    if (this.phase === 'intro')
      return {
        kicker: 'The bell has rung',
        title: `Run to ${this.room.label}!`,
        lines: [
          `${this.who.name} is opening the register. Zain is in class and keeps the call open, so you hear every name. Be in the room before yours.`,
          this.mode === 'arrows'
            ? `Follow the arrows: ${Math.round(this.distance)} metres.`
            : 'No arrows. You know your campus, don’t you?',
        ],
        keys: [
          { key: 'Shift', label: 'run' },
          { key: 'E', label: 'once: Zain finds an excuse for you' },
        ],
        actions: [{ id: 'go', label: 'Go!', key: '1' }],
      };
    if (this.phase !== 'end') return undefined;
    const { over } = this.roll;
    return {
      kicker: this.room.label,
      title:
        over === 'present'
          ? 'Present!'
          : over === 'late'
            ? 'Late, but present'
            : 'Marked absent',
      lines: [
        over === 'absent'
          ? 'Zain says there is a make-up class. On Saturday. At eight.'
          : over === 'late'
            ? 'The whole class has seen how fast you can run.'
            : `${Math.round(this.spare)} seconds to spare.`,
      ],
      stars: rollStars(this.roll, this.spare),
      actions: [
        { id: 'again', label: 'Next class', key: '1' },
        { id: 'leave', label: 'Enough running', key: '2' },
      ],
    };
  }

  hud() {
    const { phase, roll } = this;
    const live = phase === 'run';
    const left = live ? secondsLeft(roll) : 0;
    const total = live ? Math.max(1, roll.mine * 2) : 1;
    const called = live && roll.calls > 0;
    const classroom: ClassroomHud = {
      chips: live
        ? [
            { label: 'Room', value: this.room.label },
            { label: 'To go', value: `${Math.round(this.distance)} m` },
            {
              label: 'Names before you',
              value: String(roll.mine - roll.read),
              hot: roll.mine - roll.read < 5,
            },
          ]
        : [],
      clock: live
        ? called
          ? {
              left: Math.max(0, graceLeft(roll)),
              total: 10,
              label: 'until "absent"!',
            }
          : { left, total, label: 'until your name' }
        : undefined,
      meters: [],
      captions: this.talk.shown,
      toast: this.talk.toast,
      card: this.card(),
      keys:
        live && !roll.excused
          ? [{ key: 'E', label: 'Zain, say something!' }]
          : [],
      state: [
        phase,
        this.room.id,
        live ? roll.read : 0,
        live ? roll.mine : 0,
        live ? roll.calls : 0,
        Math.round(this.distance),
      ].join('|'),
    };
    return {
      score: live ? `${Math.ceil(left)} s` : '',
      status: this.room.label,
      help: 'Shift run · E excuse · Esc exit',
      classroom,
    };
  }

  result() {
    return this.outcome;
  }

  private clear() {
    this.stage?.dispose();
    this.stage = this.teacher = undefined;
  }

  dispose() {
    globalThis.document?.documentElement.classList.remove('playing-rush');
    this.clear();
    if (!this.arrows) return;
    this.arrows.removeFromParent();
    this.arrows.geometry.dispose();
    (this.arrows.material as MeshBasicMaterial).dispose();
    this.arrows.dispose();
  }
}

export const startAttendance = (ctx: MiniGameContext, mode: string): Session =>
  new AttendanceRush(ctx, mode);
