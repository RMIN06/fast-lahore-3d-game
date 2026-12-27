import {
  BackSide,
  CanvasTexture,
  DynamicDrawUsage,
  FrontSide,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  SRGBColorSpace,
  DoubleSide,
  Vector3,
} from 'three';
import type { Ray } from 'three';
import { lookTo, shake, slowMotion } from '../../fx/screen';
import { fxLoop, fxPlay } from '../../fx/sound';
import type { FxLoop } from '../../fx/sound';
import { HAND } from '../../minigames/classroom/board';
import { fillSeats, pickSeat } from '../../minigames/classroom/room';
import type { Seat } from '../../minigames/classroom/room';
import { ClassStage } from '../../minigames/classroom/stage';
import { TeacherActor } from '../../minigames/classroom/teacher';
import { TEACHERS } from '../../minigames/classroom/teachers';
import type { Athlete } from '../../minigames/sports/athlete';
import type { MiniGameContext } from '../../minigames/types';
import { venueOf } from '../../minigames/venue';
import { loadedCampus } from '../../world/campus';
import { interiorLayouts } from '../../world/interiors';
import { A4, Papers } from '../scene/papers';
import { clamp, headless, smooth } from '../scene/set';
import { ballPen, Kit } from '../scene/things';
import type { ExamDay, Fact } from './data';
import { Tracer } from './letters';
import type { Point } from './letters';
import { SEATED } from './night';
import { nearer, PenHands } from './pen';
import {
  Drowsy,
  energyOf,
  EXAM,
  LATE,
  markOf,
  questionsOf,
  shakeOf,
} from './rules';
import type { Answer, Night } from './rules';
import type { Scene, World } from './scene';

// The hall at eight: papers are turned at once, the clock runs, and the hand
// writes what the night has left in the head.

const DESK = 0.762;
/** At most so many others sit in the hall. */
const CLASS = 48;
/**
 * Where the eye is while one writes, from the middle of the sheet to the right
 * and from the line towards you (m). The hand is nearer to the eye than the paper
 * and hides what lies behind it, so one looks nearly straight down, from the left.
 */
export const ABOVE = { side: -0.1, back: 0.02, look: -0.03 };
const SHEET = { x: -0.03, z: -0.47, px: 1024, py: 1448 };
const LINE = { w: 0.172, px: 768, py: 176, base: 132, tall: 96, x: 24 };
const UNIT = LINE.w / LINE.px;
const PRINT = '"Cambria", "Georgia", "Times New Roman", serif';
/** Middle of an answer line on the sheet, in pixels of the sheet. */
const lineAt = (i: number) => 520 + i * 335;

interface Question {
  fact: Fact;
  known: boolean;
  /** The three words to choose from when one does not know. */
  options: string[];
  chosen: string | undefined;
  tracer: Tracer | undefined;
  strip: Strip;
}
interface Strip {
  mesh: Mesh;
  g: CanvasRenderingContext2D | undefined;
  texture: CanvasTexture | undefined;
}
type Part = 'wait' | 'turn' | 'write' | 'down' | 'mark' | 'party' | 'over';
const PRAISE = ['Straight from the book!', 'That one stayed.', 'Easy marks.'];

export class ExamScene implements Scene {
  done = false;
  goal = 'Wait. The papers lie face down';
  readonly questions: Question[];
  part: Part = 'wait';
  now = 0;
  private t = 0;
  private time = 0;
  private left: number;
  private readonly all: number;
  private readonly stage: ClassStage;
  private readonly teacher: TeacherActor;
  private readonly seat: Seat;
  private readonly root = new Group();
  private readonly kit: Kit;
  private readonly you: Athlete;
  private readonly hands: PenHands;
  private readonly sheet = new Group();
  private readonly note: Strip;
  private readonly drowsy = new Drowsy();
  private readonly tired: number;
  private readonly shaky: number;
  private readonly at = new Vector3(0.05, DESK, -0.4);
  private readonly was = new Vector3();
  private readonly tmp = new Vector3();
  private readonly eye = new Vector3();
  private readonly look = new Vector3();
  private readonly start: Mesh;
  private down = false;
  private ink = 1;
  private dried = false;
  private shaken = 0;
  private scratch = 0;
  private readonly penLoop: FxLoop;
  private readonly pens: FxLoop;
  private readonly sheets: InstancedMesh;
  private readonly mates: readonly Seat[];
  private readonly one = new Object3D();
  private flip = 0;
  private flipped = false;
  private mark = 0;
  private marks = 0;
  private asked = false;
  private yanked = false;
  private readonly party: Papers | undefined;
  private rest = 0;

  constructor(
    ctx: MiniGameContext,
    private readonly w: World,
    private readonly day: ExamDay,
    private readonly number: number,
    night: Night,
    late: boolean,
    private readonly tell: (mark: number) => void,
  ) {
    const { set, random } = w;
    const venue = venueOf(
      loadedCampus.campus,
      interiorLayouts(loadedCampus.campus),
      { space: day.room },
    );
    if (!venue) throw new Error(`There is no room ${day.room}.`);
    const stage = (this.stage = new ClassStage(ctx, venue));
    stage.notes = false;
    this.kit = new Kit(set);
    const { room } = stage;
    this.seat = pickSeat(room);
    // At an exam nobody is missing. Those who sit near are drawn best.
    const { x, z } = this.seat;
    this.mates = fillSeats(room, undefined, CLASS, `exam:${number}`, [
      this.seat,
    ]).sort(
      (a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z),
    );
    stage.fill(this.mates);
    const spot = stage.world(this.seat.x, 0, this.seat.z);
    set.bring(...spot);
    this.teacher = new TeacherActor(
      stage,
      TEACHERS[number % TEACHERS.length]!,
      random,
    );
    this.teacher.stay(0.2, 1.5, this.seat.x, this.seat.z);
    for (const o of this.teacher.body.root.children[1]?.children ?? [])
      o.visible = false;

    const { root } = this;
    root.name = 'exam-desk';
    // The paper is in the middle of the picture: loud words go above it.
    globalThis.document?.documentElement?.classList.add('playing-exam');
    root.position.set(this.seat.x, 0, this.seat.z);
    stage.frame.add(root);
    stage.frame.updateMatrixWorld(true);
    this.you = w.you;
    this.you.root.visible = true;
    this.you.stand(SEATED);
    // So near that the arm reaches the first line without being stretched.
    root.localToWorld(this.tmp.set(0.12, 0, -0.07 - nearer(this.you)));
    this.you.place(this.tmp.x, spot[1], this.tmp.z, room.yaw);
    this.hands = new PenHands(this.you, root, ballPen(this.kit), 0.0605, [
      0.13,
      DESK + 0.008,
      -0.46,
    ]);
    this.you.play(this.hands.motion);

    const asked = questionsOf(day.facts, night.read, random);
    this.questions = asked.map((k) => {
      const fact = day.facts[k]!;
      const options = [fact.answer, ...fact.wrong];
      for (let a = options.length - 1; a > 0; a -= 1) {
        const b = Math.floor(random() * (a + 1));
        [options[a], options[b]] = [options[b]!, options[a]!];
      }
      const known = night.read.includes(k);
      return {
        fact,
        known,
        options,
        chosen: known ? fact.answer : undefined,
        tracer: known ? new Tracer(fact.answer) : undefined,
        strip: this.strip(LINE.px, LINE.py, LINE.w),
      };
    });
    this.note = this.strip(300, 190, 0.062);
    this.paper();
    this.questions.forEach((q, i) => {
      this.guide(q);
      q.strip.mesh.position.set(0, 0.0012, this.zOf(lineAt(i)));
    });
    this.note.mesh.position.set(0.066, 0.0012, this.zOf(110));
    this.sheet.rotation.z = Math.PI;
    this.sheet.position.set(SHEET.x, DESK, SHEET.z);
    root.add(this.sheet);
    this.start = this.kit.add(
      root,
      new PlaneGeometry(0.0055, 0.0055).rotateX(-Math.PI / 2),
      set.own(new MeshBasicMaterial({ color: '#ff8a1c', depthWrite: false })),
    );
    this.start.castShadow = false;
    this.start.rotation.y = Math.PI / 4;
    this.start.visible = false;

    this.sheets = new InstancedMesh(
      set.own(new PlaneGeometry(A4.w, A4.h).rotateX(-Math.PI / 2)),
      set.own(
        new MeshStandardMaterial({
          color: '#f4f1e8',
          roughness: 0.9,
          side: DoubleSide,
        }),
      ),
      this.mates.length,
    );
    this.sheets.instanceMatrix.setUsage(DynamicDrawUsage);
    this.sheets.frustumCulled = false;
    this.sheets.castShadow = true;
    set.own(this.sheets);
    stage.frame.add(this.sheets);
    this.lay();

    this.tired = clamp(1 - energyOf(night), 0, 1);
    this.shaky = shakeOf(night);
    this.all = this.left = EXAM - (late ? LATE : 0);
    if (number === 2) {
      this.party = new Papers(150, random);
      stage.frame.add(this.party.mesh);
    }
    this.penLoop = fxLoop('fx-exam-pen', { gain: 0 });
    this.pens = fxLoop('fx-exam-pens', { gain: 0 });
    set.cut();
    w.eyes.lids = 0;
  }

  // ------------------------------------------------------------------ paper

  private zOf = (py: number) => (py / SHEET.py - 0.5) * A4.h;

  private strip(px: number, py: number, w: number): Strip {
    const { set } = this.w;
    let g: CanvasRenderingContext2D | undefined,
      texture: CanvasTexture | undefined;
    if (set.drawn) {
      const c = document.createElement('canvas');
      c.width = px;
      c.height = py;
      g = c.getContext('2d')!;
      texture = set.own(new CanvasTexture(c));
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = 4;
    }
    const mesh = new Mesh(
      set.own(new PlaneGeometry(w, (w * py) / px).rotateX(-Math.PI / 2)),
      set.own(
        new MeshBasicMaterial({
          map: texture ?? null,
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
      ),
    );
    mesh.renderOrder = 2;
    this.sheet.add(mesh);
    return { mesh, g, texture };
  }

  /** The printed sheet: head, three questions, lines. */
  private paper() {
    const { set } = this.w;
    let map: CanvasTexture | null = null;
    if (set.drawn) {
      const c = document.createElement('canvas');
      c.width = SHEET.px;
      c.height = SHEET.py;
      const g = c.getContext('2d')!;
      g.fillStyle = '#fbfaf4';
      g.fillRect(0, 0, SHEET.px, SHEET.py);
      g.fillStyle = '#1b1b1b';
      g.font = `700 54px ${PRINT}`;
      g.fillText('Final exam', 92, 120);
      g.font = `38px ${PRINT}`;
      g.fillText(`${this.day.subject} · Day ${this.number + 1}`, 92, 180);
      g.fillRect(92, 214, SHEET.px - 184, 3);
      g.font = `italic 28px ${PRINT}`;
      g.fillStyle = '#555';
      g.fillText('Write what you know. Do not write poetry.', 92, 262);
      this.questions.forEach((q, i) => {
        const y = lineAt(i);
        g.fillStyle = '#1b1b1b';
        g.font = `600 45px ${PRINT}`;
        g.fillText(`${i + 1}.  ${q.fact.ask}`, 92, y - 116, SHEET.px - 170);
        g.fillStyle = '#9fb3cf';
        g.fillRect(92, y + 40, SHEET.px - 184, 2);
      });
      g.fillStyle = '#777';
      g.font = `24px ${PRINT}`;
      g.fillText('Use a pen. Tears are not ink.', 92, SHEET.py - 56);
      map = set.own(new CanvasTexture(c));
      map.colorSpace = SRGBColorSpace;
      map.anisotropy = 8;
    }
    const plane = set.own(new PlaneGeometry(A4.w, A4.h).rotateX(-Math.PI / 2));
    for (const side of [FrontSide, BackSide] as const) {
      const m = new Mesh(
        plane,
        set.own(
          new MeshStandardMaterial({
            map: side === FrontSide ? map : null,
            color: side === FrontSide ? '#ffffff' : '#f4f1e8',
            roughness: 0.93,
            side,
          }),
        ),
      );
      m.receiveShadow = m.castShadow = true;
      this.sheet.add(m);
    }
  }

  /** The word that is in the head: very faint on the line. */
  private guide({ strip: { g, texture }, tracer, known }: Question) {
    if (!g || !texture || !tracer) return;
    g.clearRect(0, 0, LINE.px, LINE.py);
    g.strokeStyle = known ? '#5b6f9c55' : '#7a7a7a45';
    g.lineWidth = 9;
    g.lineCap = g.lineJoin = 'round';
    for (const s of tracer.strokes) this.draw(g, s, 0);
    texture.needsUpdate = true;
  }
  private draw(
    g: CanvasRenderingContext2D,
    line: readonly Point[],
    wild: number,
  ) {
    g.beginPath();
    line.forEach(([x, y], i) => {
      const px = LINE.x + x * LINE.tall + (this.w.random() - 0.5) * wild,
        py = LINE.base - y * LINE.tall + (this.w.random() - 0.5) * wild;
      if (i) g.lineTo(px, py);
      else g.moveTo(px, py);
    });
    g.stroke();
  }

  /** Papers of the others, face down or turned. */
  private lay() {
    const { one, sheets } = this;
    this.mates.forEach((s, i) => {
      const t = smooth(this.flip * 1.3 - ((i * 0.37) % 1) * 0.3);
      one.position.set(
        s.x - 0.02,
        DESK + 0.002 + Math.sin(Math.PI * t) * 0.11,
        s.z - 0.45,
      );
      one.rotation.set(0, ((i * 0.61) % 1) * 0.16 - 0.08, Math.PI * (1 - t));
      one.updateMatrix();
      sheets.setMatrixAt(i, one.matrix);
    });
    sheets.instanceMatrix.needsUpdate = true;
  }

  // --------------------------------------------------------------- controls

  move(ray: Ray) {
    const p = this.tmp.copy(ray.origin);
    const d = ray.direction;
    const y = this.stage.world(0, DESK, 0)[1];
    if (d.y > -0.02) return;
    p.addScaledVector(d, (y - p.y) / d.y);
    this.root.worldToLocal(p);
    if (Math.abs(p.x) < 0.5 && p.z > -1 && p.z < 0.1) this.at.copy(p);
  }
  press(ray: Ray) {
    this.move(ray);
    this.down = true;
    this.was.copy(this.at);
    if (this.part === 'turn') this.turn();
  }
  release() {
    this.down = false;
  }
  key(code: string): boolean {
    if (code !== 'Space') return false;
    if (this.part === 'turn') this.turn();
    else if (this.part === 'write') {
      if (this.ink <= 0) this.rattle(0.36);
      else if (this.drowsy.jerk()) {
        fxPlay('fx-exam-gasp');
        shake(0.012, 0.25);
      }
    }
    return true;
  }
  choose(i: number) {
    const q = this.questions[this.now];
    if (this.part !== 'write' || !q || q.chosen || !q.options[i]) return;
    q.chosen = q.options[i];
    q.tracer = new Tracer(q.chosen);
    this.guide(q);
    this.down = false;
  }

  private turn() {
    if (this.flipped) return;
    this.flipped = true;
    fxPlay('fx-exam-page');
  }
  /** The pen is dry: shake it. */
  private rattle(much: number) {
    this.shaken += much;
    if (this.t - this.lastRattle > 0.16) {
      this.lastRattle = this.t;
      fxPlay('fx-exam-rattle');
    }
    if (this.shaken < 1) return;
    this.ink = 1;
    this.w.set.talk.cheer('It writes again!', true, 1);
  }
  private lastRattle = 0;

  // ------------------------------------------------------------------- frame

  update(dt: number) {
    this.time += dt;
    this.t += dt;
    headless(this.you);
    const { part, stage } = this;
    if (part === 'wait') this.waiting();
    else if (part === 'turn') this.turning(dt);
    else if (part === 'write') this.writing(dt);
    else if (part === 'down') this.pensDown(dt);
    else if (part === 'mark') this.marking();
    else if (part === 'party') this.feast(dt);
    this.teacher.update(dt, this.seat.x, this.seat.z);
    if (this.teacher.body.footfall)
      stage.sound('step-tile', this.teacher.x, 0, this.teacher.z, 0.6);
    this.arms(dt);
    this.camera(dt);
    stage.update(dt);
    const lids = part === 'write' ? this.drowsy.lids * 0.93 : 0;
    const { eyes } = this.w;
    eyes.lids +=
      (lids - eyes.lids) * Math.min(1, dt * (lids < eyes.lids ? 7 : 5));
  }

  private begin(part: Part) {
    this.part = part;
    this.t = 0;
  }

  private waiting() {
    const { set } = this.w;
    if (this.t > 0.7 && !this.asked) {
      this.asked = true;
      set.say(
        'Invigilator',
        'Bags in front. Phones off. Himmat karo.',
        undefined,
      );
    }
    if (this.t < 3) return;
    set.sound('bell', undefined, 0.6);
    set.say(
      'Invigilator',
      'You may turn your papers… NOW!',
      undefined,
      'shout',
    );
    this.begin('turn');
    this.goal = 'Click: turn your paper';
  }

  private turning(dt: number) {
    const before = this.flip;
    this.flip = Math.min(1, this.flip + dt * 0.95);
    if (before === 0) fxPlay('fx-exam-turnall');
    this.lay();
    if (this.t > 3) this.turn();
    if (!this.flipped) return;
    this.own = Math.min(1, this.own + dt * 1.9);
    const k = smooth(this.own);
    this.sheet.rotation.z = Math.PI * (1 - k);
    this.sheet.position.y = DESK + 0.0015 + Math.sin(Math.PI * k) * 0.1;
    if (this.own < 1 || this.flip < 1) return;
    this.begin('write');
    this.stage.work = 'write';
    this.pens.set({ gain: 1 });
    // The invigilator goes on a round.
    this.teacher.walk(this.seat.x - 1, this.seat.z);
  }
  private own = 0;

  private writing(dt: number) {
    const { set } = this.w;
    const q = this.questions[this.now]!;
    this.left = Math.max(0, this.left - dt);
    if (this.hush > 0 && (this.hush -= dt) <= 0)
      set.say('Invigilator', 'Shh!', undefined, 'whisper');
    if (this.drowsy.update(dt, this.tired * 0.75 - 0.12)) {
      // Asleep on the paper for five seconds of the exam.
      fxPlay('fx-exam-thud');
      shake(0.04, 0.4);
      this.left = Math.max(0, this.left - 5);
      this.drowsy.value = 0.1;
      this.w.eyes.lids = 1;
      set.talk.cheer(
        'You slept on question ' + String(this.now + 1) + '. 5 seconds!',
        false,
        1.8,
      );
    }
    lookTo({ blur: this.drowsy.lids > 0.3 ? this.drowsy.lids * 2 : 0 }, 0.3);
    if (this.all - this.left > 19 && !this.extra) {
      this.extra = true;
      const mate = this.stage.mates[2];
      if (mate) this.stage.play(mate, 'study.raise', 3.4);
      set.say('Somebody', 'Sir! Extra sheet!', undefined, 'shout');
    }
    let gain = 0;
    const push = 0.8 * (this.zOf(lineAt(this.now)) - this.zOf(lineAt(0)));
    if (this.pushed < push) {
      this.pushed = Math.min(push, this.pushed + dt * 0.22);
      this.was.copy(this.at);
    }
    this.sheet.position.z = SHEET.z - this.pushed;
    if (this.rest > 0) {
      // A finished answer: a short breath, then on to the next line.
      this.rest -= dt;
      if (this.rest <= 0) {
        this.now += 1;
        this.down = false;
        if (this.now >= this.questions.length) {
          this.now = this.questions.length - 1;
          this.stop();
          return;
        }
      }
    } else if (q.tracer) gain = this.write(q, dt);
    this.scratch += (gain - this.scratch) * Math.min(1, dt * 16);
    this.penLoop.set({
      gain: this.scratch,
      rate: 0.9 + 0.2 * Math.sin(this.t * 13),
    });
    this.start.visible = false;
    const next = q.tracer?.next;
    if (next && this.rest <= 0) {
      this.start.visible = true;
      this.toDesk(next, this.start.position);
      this.start.position.y = DESK + 0.0045;
      this.start.scale.setScalar(1 + 0.3 * Math.sin(this.time * 7));
    }
    this.goal =
      this.ink <= 0
        ? 'The pen is dry! Shake it: Space, Space, Space'
        : this.drowsy.value > 0.55
          ? 'Do not sleep now: Space!'
          : !q.chosen
            ? 'You did not read this. Guess: 1, 2 or 3'
            : this.rest > 0
              ? 'Next question'
              : 'Hold the mouse and write along the letters';
    if (this.left <= 0) this.stop();
  }
  private extra = false;

  /** The paper goes up with every answer: the hand stays where it is. */
  private pushed = 0;
  private get line() {
    return SHEET.z - this.pushed + this.zOf(lineAt(this.now));
  }

  /** Letters on the line of the present question → place on the desk. */
  private toDesk([x, y]: Point, out: Vector3) {
    return out.set(
      SHEET.x - LINE.w / 2 + (LINE.x + x * LINE.tall) * UNIT,
      DESK,
      this.line + (LINE.base - y * LINE.tall - LINE.py / 2) * UNIT,
    );
  }

  private write(q: Question, dt: number): number {
    const { at, was, tmp } = this;
    const moved = Math.hypot(at.x - was.x, at.z - was.z);
    if (this.ink <= 0) {
      if (moved > 0.004) this.rattle(moved * 2.2);
      was.copy(at);
      return 0;
    }
    if (!this.down) {
      was.copy(at);
      return 0;
    }
    let gain = 0;
    // The mouse may be fast: every few millimetres count.
    const n = Math.max(1, Math.min(12, Math.ceil(moved / 0.003)));
    const wild = this.shaky * 0.0052;
    for (let i = 1; i <= n && !q.tracer!.done; i += 1) {
      tmp.lerpVectors(was, at, i / n);
      tmp.x += Math.sin(this.time * 31) * wild;
      tmp.z += Math.cos(this.time * 37) * wild;
      const x = ((tmp.x - SHEET.x + LINE.w / 2) / UNIT - LINE.x) / LINE.tall,
        y = (LINE.base - LINE.py / 2 - (tmp.z - this.line) / UNIT) / LINE.tall;
      const got = q.tracer!.touch(x, y);
      if (!got) continue;
      gain = 1;
      const { g, texture } = q.strip;
      if (g && texture) {
        g.strokeStyle = '#1a2f7d';
        g.lineWidth = 7.5;
        g.lineCap = g.lineJoin = 'round';
        this.draw(g, got.line, 1.5 + this.shaky * 9);
        texture.needsUpdate = true;
      }
      if (got.end) fxPlay('fx-exam-down', { gain: 0.16, rate: 1.7 });
      if (!this.dried && this.now === 1 && q.tracer!.share > 0.4) {
        this.dried = true;
        this.ink = 0;
        this.shaken = 0;
        break;
      }
    }
    was.copy(at);
    if (q.tracer!.done) {
      this.rest = 0.7;
      const right = q.chosen === q.fact.answer;
      fxPlay('fx-exam-got', { gain: 0.6 });
      this.w.set.talk.cheer(
        q.known ? PRAISE[this.now % 3]! : right ? 'Maybe…' : 'Well… next one.',
        right,
        1.1,
      );
      if (!right) this.amused();
    }
    return gain * Math.min(1, 0.4 + moved / Math.max(dt, 0.004) / 0.12);
  }

  /** Whoever sits behind you has read the answer. Once in every exam. */
  private amused() {
    const behind = this.mates.find(
      (s) => s.z > this.seat.z && Math.abs(s.x - this.seat.x) < 1.6,
    );
    if (this.snorted || !behind) return;
    this.snorted = true;
    fxPlay('fx-laugh-snort', {
      at: this.stage.world(behind.x, 1.2, behind.z),
      delay: 0.35,
    });
    this.hush = 1.3;
  }
  private snorted = false;
  /** Seconds until the invigilator says "Shh!". */
  private hush = 0;

  /** Time is over, or everything is written. */
  private stop() {
    const { set } = this.w;
    const early = this.left > 0;
    this.begin('down');
    this.held = this.down && !early;
    this.stage.work = undefined;
    this.pens.set({ gain: 0 });
    this.penLoop.set({ gain: 0 });
    this.start.visible = false;
    lookTo({ blur: 0 }, 0.3);
    set.sound('bell', undefined, 0.7);
    set.say('Invigilator', 'Pens down! Pens DOWN!', undefined, 'shout');
    fxPlay('fx-exam-down');
    this.goal = this.held ? 'Pens down! Let the mouse go' : 'Pens down';
    this.stage.attention.set(0, 1.5, 1);
    this.teacher.stay(
      clamp(this.seat.x - 0.75, -3, 3),
      this.seat.z - 1.25,
      this.seat.x,
      this.seat.z,
    );
  }
  private held = false;

  private pensDown(dt: number) {
    const { sheet } = this;
    if (this.held && this.down && this.t > 1.5 && !this.yanked) {
      this.yanked = true;
      fxPlay('fx-exam-yank');
      shake(0.03, 0.3);
      this.w.set.say('Invigilator', 'I said DOWN, beta.', undefined, 'shout');
    } else if (this.t > 2 && !this.yanked) {
      this.yanked = true;
      fxPlay('fx-exam-page');
    }
    if (this.yanked) {
      this.away = Math.min(1, this.away + dt * 2.6);
      const k = this.away * this.away;
      sheet.position.set(
        SHEET.x - 0.1 * k,
        DESK + 0.05 * k,
        SHEET.z - this.pushed - 0.75 * k,
      );
      sheet.rotation.y = 0.5 * k;
    }
    if (this.t < 3.1) return;
    this.begin('mark');
    this.goal = 'Two days later: the red pen';
    lookTo({ black: 1 }, 0);
    lookTo({ black: 0 }, 0.5);
    this.w.set.cut();
    sheet.position.set(SHEET.x, DESK + 0.0015, SHEET.z);
    sheet.rotation.y = 0;
    const answers = this.answers;
    this.mark = markOf(answers);
  }
  private away = 0;

  private get answers(): Answer[] {
    return this.questions.map(({ tracer, chosen, fact }) => ({
      right: tracer && tracer.share > 0 ? chosen === fact.answer : undefined,
      done: tracer?.share ?? 0,
      neat: tracer?.neat ?? 0,
    }));
  }

  private marking() {
    const { set } = this.w;
    const step = Math.floor((this.t - 0.7) / 0.75);
    if (step >= this.marks && this.marks < 3) {
      const q = this.questions[this.marks]!;
      const a = this.answers[this.marks]!;
      const good = a.right && a.done > 0.6;
      const { g, texture } = q.strip;
      if (g && texture) {
        g.strokeStyle = '#d3261f';
        g.lineWidth = 11;
        g.lineCap = g.lineJoin = 'round';
        g.beginPath();
        const x = 600;
        if (good) {
          g.moveTo(x, 92);
          g.lineTo(x + 34, 134);
          g.lineTo(x + 120, 20);
        } else {
          g.moveTo(x + 10, 34);
          g.lineTo(x + 100, 132);
          g.moveTo(x + 104, 30);
          g.lineTo(x + 6, 136);
        }
        g.stroke();
        texture.needsUpdate = true;
      }
      fxPlay('fx-exam-tick', { rate: good ? 1 : 0.82 });
      this.marks += 1;
      return;
    }
    if (this.marks === 3 && this.t > 3.2) {
      this.marks = 4;
      const { g, texture } = this.note;
      if (g && texture) {
        g.strokeStyle = g.fillStyle = '#d3261f';
        g.lineWidth = 7;
        g.font = `700 ${this.mark > 9 ? 74 : 92}px ${HAND}`;
        g.textAlign = 'center';
        g.fillText(`${this.mark}/10`, 150, 124);
        g.beginPath();
        g.ellipse(150, 94, 136, 82, -0.06, 0.3, 6.9);
        g.stroke();
        texture.needsUpdate = true;
      }
      fxPlay('fx-exam-tick', { gain: 1.2 });
      // On the sign above, so that no answer is covered.
      this.goal =
        this.mark >= 9
          ? `${this.mark} of 10. MashaAllah!`
          : this.mark >= 6
            ? `${this.mark} of 10. Ammi will be happy.`
            : this.mark >= 3
              ? `${this.mark} of 10. It is a number.`
              : `${this.mark} of 10. The name was correct.`;
      this.tell(this.mark);
    }
    if (this.t < 6.2) return;
    if (this.party) {
      this.begin('party');
      this.goal = 'It is over. OVER!';
      set.cut();
      slowMotion(0.45, 1.6);
      fxPlay('fx-exam-papersup', { gain: 1.2 });
      set.sound('crowd-roar', undefined, 0.6);
      // Over before the marks of the week are shown.
      fxPlay('fx-laugh-four', { gain: 1.3, delay: 0.6 });
      set.say('Everybody', 'EXAMS KHATAM!!!', undefined, 'shout');
      for (const s of [...this.mates, this.seat])
        this.party.burst(s.x, 1.2, s.z - 0.3, 0, 6, 4.6, 0.9);
      this.sheets.visible = false;
      for (const m of this.stage.mates)
        this.stage.play(m, 'crowd.sitCheer', 4.5, this.w.random() * 0.25);
    } else this.finish();
  }

  private feast(dt: number) {
    this.party!.update(dt);
    if (this.t > 4.6) this.finish();
  }
  private finish() {
    this.begin('over');
    this.done = true;
  }

  private arms(dt: number) {
    const { hands, at } = this;
    if (this.part === 'write' && this.ink <= 0)
      // The dry pen is shaken over the paper.
      hands.write(
        dt,
        0.05 +
          Math.sin(this.time * 34) *
            0.02 *
            (this.t - this.lastRattle < 0.3 ? 1 : 0),
        DESK + 0.12,
        this.line + 0.02,
        24,
      );
    else if (this.part === 'write') {
      const wild = this.shaky * 0.0045;
      hands.write(
        dt,
        clamp(at.x, -0.2, 0.3) + Math.sin(this.time * 31) * wild,
        DESK + 0.002 + (this.down ? 0 : 0.014),
        clamp(at.z, -0.7, -0.25) + Math.cos(this.time * 37) * wild,
        28,
      );
    } else if (this.part === 'turn' && this.flipped)
      hands.empty(
        dt,
        SHEET.x + 0.16 - 0.2 * smooth(this.own),
        DESK + 0.12,
        -0.34,
        28,
        0.5,
        DESK,
      );
    else hands.empty(dt, 0.26, DESK + 0.035, -0.26, 7, 1, DESK);
    hands.other(dt, -0.23, DESK + 0.035, -0.32, 7);
    this.you.root.visible = !['down', 'mark', 'party', 'over'].includes(
      this.part,
    );
    hands.pen.visible = this.you.root.visible;
  }

  private camera(dt: number) {
    const { eye, look, stage, root } = this;
    const { set } = this.w;
    let fov = 50,
      rate = 4.5;
    set.roll *= 1 - Math.min(1, dt * 5);
    if (this.part === 'wait' || (this.part === 'turn' && !this.flipped)) {
      eye.set(0, 1.23, 0.02);
      look.set(
        0.35 - this.seat.x * 0.8,
        1.02 - 0.2 * Number(this.part === 'turn'),
        -3,
      );
      fov = 56;
    } else if (this.part === 'turn' || this.part === 'write') {
      const z = this.line;
      const sink = this.drowsy.lids * 0.09;
      eye.set(SHEET.x + ABOVE.side, 1.17 - sink, z + ABOVE.back - sink * 0.3);
      look.set(SHEET.x + ABOVE.side, DESK, z + ABOVE.look);
      if (this.part === 'write') fov = 36;
      set.roll = sink * 1.2 * Math.sin(this.time * 1.3);
    } else if (this.part === 'down') {
      eye.set(0.1, 1.2, 0.05);
      look.set(-0.35, 1.2, -1.6);
      fov = 60;
    } else if (this.part === 'mark') {
      // The mark is written at the top: keep it below the lines of the HUD.
      eye.set(SHEET.x, 1.27 - 0.012 * this.t, SHEET.z + 0.05);
      look.set(SHEET.x, DESK, SHEET.z - 0.055);
      fov = 40;
    } else {
      // From beside the board: the whole class and the papers over it.
      const x = -this.seat.x,
        z = -this.seat.z;
      eye.set(x - 1.6 + this.t * 0.12, 1.75, z + 1.1);
      look.set(x + 0.3, 1.5 + 0.35 * smooth(this.t / 2), z + 4.6);
      fov = 62;
      rate = 5;
    }
    root.localToWorld(eye);
    root.localToWorld(look);
    set.film(dt, eye, look, fov, rate);
    const p = stage.world(this.seat.x, 0, this.seat.z);
    set.bring(...p);
  }

  // --------------------------------------------------------------------- hud

  get clock() {
    return this.part === 'write'
      ? { left: this.left, total: this.all, label: 'Time' }
      : undefined;
  }
  get question() {
    const q = this.questions[this.now];
    if (this.part !== 'write' || !q || q.chosen) return undefined;
    return {
      text: q.fact.ask,
      options: q.options,
      left: 1,

      note: 'You did not read this page.',
      slim: true,
    };
  }
  get chips() {
    return [
      { label: 'Question', value: `${this.now + 1} of 3` },
      {
        label: 'Pen',
        value: this.ink > 0 ? (this.shaky > 0.6 ? 'shaking' : 'fine') : 'dry',
        hot: this.ink <= 0,
      },
    ];
  }
  get keys() {
    if (this.part === 'turn')
      return [{ key: 'Click', label: 'turn the paper' }];
    if (this.part === 'down' && this.held && this.down && !this.yanked)
      return [{ key: 'Let go', label: 'pen down' }];
    if (this.part !== 'write') return [];
    if (this.ink <= 0) return [{ key: 'Space', label: 'shake the pen' }];
    return [
      this.question
        ? { key: '1 2 3', label: 'guess the answer' }
        : { key: 'Hold click', label: 'write along the letters' },
      ...(this.drowsy.sleepy ? [{ key: 'Space', label: 'head up!' }] : []),
    ];
  }
  get state() {
    return `exam:${this.part}:${this.now + 1}:${this.questions[this.now]?.tracer?.share.toFixed(2) ?? 'guess'}`;
  }
  /** Films and tests: where the mouse has to be now (world). */
  target(ahead = 3): Vector3 | undefined {
    const { tracer } = this.questions[this.now]!;
    const s = tracer?.strokes[tracer.stroke];
    if (!tracer || !s || this.rest > 0) return undefined;
    this.toDesk(s[Math.min(s.length - 1, tracer.at + ahead)]!, this.tmp);
    return this.root.localToWorld(this.tmp);
  }

  /** After the bodies have moved. */
  after() {
    if (this.you.root.visible) this.hands.grip();
  }

  dispose() {
    this.penLoop.stop();
    this.pens.stop();
    this.party?.dispose();
    this.you.root.visible = false;
    headless(this.you, false);
    globalThis.document?.documentElement?.classList.remove('playing-exam');
    this.w.set.roll = 0;
    this.root.removeFromParent();
    this.stage.dispose();
    // The stage takes this away with it; the story goes on.
    globalThis.document?.documentElement.classList.add('playing-class');
    lookTo({ blur: 0 }, 0.2);
  }
}
