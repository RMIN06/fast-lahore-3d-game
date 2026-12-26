import type { ClassroomHud } from '../../minigames/classroom/hud';
import { Pointing } from '../../minigames/free/pointing';
import { EASY } from '../../minigames/sports/motion';
import type {
  MiniGameContext,
  MiniGameHud,
  MiniGameResult,
  Session,
  Vec3,
} from '../../minigames/types';
import { taskData } from '../../state/task-store';
import { reward } from '../../state/conduct-store';
import { fxWant } from '../../fx/sound';
import { clearFx, lookTo } from '../../fx/screen';
import { StoryTime } from '../kit/time';
import { Eyes } from '../scene/eyes';
import { FilmSet } from '../scene/set';
import type { StoryStart } from '../defs';
import { examData } from './data';
import type { ExamData } from './data';
import { ExamScene } from './exam';
import { keepWeek, keptWeek } from './keep';
import type { Week } from './keep';
import { NightScene } from './night';
import type { Night } from './rules';
import { RushScene } from './rush';
import type { Scene, World } from './scene';

// Exam week: three days, each with its night in the library, the run through
// the campus and the exam in the hall. The week is kept after every exam.

type Act = 'night' | 'rush' | 'exam';
/** The picture is black between two acts, so that the next place can load. */
const BLACK = 1.9;

export class ExamWeek implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  private readonly set: FilmSet;
  private readonly eyes = new Eyes();
  private readonly time = new StoryTime();
  private readonly point: Pointing;
  private readonly world: World;
  private readonly data: ExamData = examData();
  private readonly week: Week;
  private act_: Act = 'night';
  scene: Scene | undefined;
  /** Seconds until the next act can be seen. */
  private wait = 0;
  private next: Act | undefined;
  private night: Night = { read: [], glasses: 0, slept: 3, deep: 0.5 };
  private late = false;
  private notes: number[] = [];
  private over: MiniGameResult | undefined;

  constructor(
    private readonly ctx: MiniGameContext,
    mode: string,
  ) {
    fxWant('exam');
    this.week = mode === 'new' ? { version: 2, marks: [] } : keptWeek();
    this.set = new FilmSet(ctx);
    this.set.group.add(this.eyes.mesh);
    const { set } = this;
    // Cheers stand low: there is always something to read or to catch in the middle.
    const page = globalThis.document?.documentElement;
    page?.classList.add('playing-rush');
    set.onEnd(() => {
      this.time.release();
      page?.classList.remove('playing-rush');
    });
    this.point = new Pointing(ctx, {
      move: (ray) => this.scene?.move?.(ray),
      press: (ray) => {
        if (!this.next) this.scene?.press?.(ray);
      },
      release: () => this.scene?.release?.(),
      key: (code, again) =>
        !again && !this.next && Boolean(this.scene?.key?.(code)),
    });
    const [seat, across] = this.seats();
    this.world = {
      set,
      eyes: this.eyes,
      random: ctx.random,
      you: set.person('you', 'male', set.avatar.outfitColor, EASY, {
        you: true,
      }),
      across: across.position,
      acrossYaw: across.yaw,
      held: this.point.held,
      hold: (hour) =>
        this.time.hold(this.day.day, Math.min(1439, Math.round(hour * 60))),
    };
    this.world.you.root.visible = false;
    // The start card stands in front of the library at night.
    this.seat = seat;
    this.open('night');
    lookTo({ black: 0 }, 0);
    this.eyes.lids = 0;
    void this.set.warm();
  }
  private readonly seat: { position: Vec3; yaw: number };

  private get today() {
    return this.week.marks.length;
  }
  private get day() {
    return this.data.days[Math.min(2, this.today)]!;
  }

  /** A seat in the library and the one opposite. */
  private seats() {
    const seats = taskData().fixtures.filter(
      (f) => f.kind === 'seat' && f.spaceId === this.data.library,
    );
    const pairs = seats.flatMap((a) =>
      seats
        .filter((b) => {
          const dx = b.position[0] - a.position[0],
            dz = b.position[2] - a.position[2];
          const ahead = -Math.sin(a.yaw) * dx - Math.cos(a.yaw) * dz;
          return (
            ahead > 1 &&
            ahead < 2.2 &&
            Math.hypot(dx, dz) < ahead + 0.12 &&
            Math.cos(a.yaw - b.yaw) < -0.9
          );
        })
        .map((b) => [a, b] as const),
    );
    const pair = pairs[Math.floor(pairs.length / 2)];
    if (!pair) throw new Error('The library has no table with two sides.');
    return pair;
  }

  // ------------------------------------------------------------------- acts

  private open(act: Act) {
    this.scene?.dispose();
    this.scene = undefined;
    this.act_ = act;
    this.set.talk.clear();
    this.set.cut();
    const { world, day } = this;
    if (act === 'night') {
      this.notes = [];
      world.hold(21);
      this.scene = new NightScene(world, day, this.seat);
    } else if (act === 'rush') {
      world.hold(7.94);
      this.scene = new RushScene(world, day, this.seat.position, (r) => {
        this.late = r.late;
        this.notes = r.notes ? this.spare(r.notes) : [];
      });
    } else {
      world.hold(8);
      const known = [...this.night.read, ...this.notes];
      this.scene = new ExamScene(
        this.ctx,
        world,
        day,
        this.today,
        { ...this.night, read: known },
        this.late,
        (mark) => this.marked(mark),
      );
    }
  }

  /** Pages from somebody else: facts that one has not read. */
  private spare(count: number): number[] {
    return this.day.facts
      .map((_, i) => i)
      .filter((i) => !this.night.read.includes(i))
      .slice(0, count);
  }

  private go(act: Act) {
    this.next = act;
    this.wait = BLACK;
    lookTo({ black: 1, blur: 0 }, 0.3);
    const { subject } = this.data.days[Math.min(2, this.today)]!;
    this.titleIn = 0.5;
    this.title =
      act === 'night'
        ? `Tomorrow: ${subject}`
        : act === 'rush'
          ? '7:56. The exam is at eight.'
          : `${subject}. Good luck.`;
  }
  private title = '';
  private titleIn = 0;

  private marked(mark: number) {
    const { marks } = this.week;
    marks.push(mark);
    keepWeek(this.week);
    // At once: whoever leaves during the last cheer has done the week too.
    if (marks.length !== 3) return;
    reward({
      mission: 'examweek',
      points: 10,
      bombs: 1,
      text: 'Mission done: +1 bomb',
    });
  }

  update(dt: number) {
    // Start was faster than the graphics chip: the night waits a moment.
    if (this.set.cold) return this.whileCard(dt);
    this.time.tick(dt);
    const { ctx, scene, set } = this;
    for (let i = 0; i < 3; i += 1)
      if (ctx.input.consume(`choice${(i + 1) as 1}`)) scene?.choose?.(i);
    // Unit tests have no mouse and no keyboard of their own.
    if (ctx.input.consume('jump') && !set.drawn) scene?.key?.('Space');
    if (this.wait > 0) {
      this.wait -= dt;
      if (this.titleIn > 0 && (this.titleIn -= dt) <= 0)
        set.talk.cheer(this.title, true, BLACK + 0.3);
      if (this.next && this.wait <= BLACK - 0.6) {
        this.open(this.next);
        this.next = undefined;
        set.talk.cheer(this.title, true, BLACK - 0.4);
        lookTo({ black: 1 }, 0);
      }
      if (this.wait <= 0) lookTo({ black: 0 }, 0.7);
      this.scene?.update(Math.min(dt, 0.02));
      set.update(dt);
      this.scene?.after?.();
      this.eyes.update(dt);
      return;
    }
    scene?.update(dt);
    set.update(dt);
    scene?.after?.();
    this.eyes.update(dt);
    if (!scene?.done || this.over) return;
    if (this.act_ === 'night') {
      this.night = (scene as NightScene).result;
      this.go('rush');
    } else if (this.act_ === 'rush') this.go('exam');
    else if (this.today >= 3) this.finish();
    else this.go('night');
  }

  /** Behind the start card the lamp burns and the camera breathes. */
  whileCard(dt: number) {
    this.scene?.update(Math.min(dt, 0.05) * 0.05);
    this.set.update(dt);
    this.scene?.after?.();
    this.eyes.lids = 0;
    this.eyes.update(dt);
  }

  private finish() {
    const { marks } = this.week;
    const sum = marks.reduce((a, b) => a + b, 0);
    const end =
      this.data.endings.find((e) => sum >= e.from) ?? this.data.endings.at(-1)!;
    this.over = {
      summary: end.title,
      score: { marks: sum, days: marks.length },
      details: [
        end.text,
        ...marks.map((m, i) => `${this.data.days[i]!.subject}: ${m} of 10`),
      ],
    };
  }

  hud(): MiniGameHud {
    const { scene, set } = this;
    const quiet = this.wait > 0;
    const { talk } = set;
    const classroom: ClassroomHud = {
      chips: quiet || !scene ? [] : scene.chips,
      clock: quiet ? undefined : scene?.clock,
      meters: [],
      captions: quiet ? [] : talk.shown,
      question: quiet ? undefined : scene?.question,
      toast: talk.toast,
      keys: quiet || !scene ? [] : scene.keys,
      compact: true,
      state: `day${this.today + 1}:${quiet ? 'black' : (scene?.state ?? '')}`,
    };
    return {
      score: `Day ${Math.min(3, this.today + 1)} of 3`,
      status: this.day.subject,
      help: 'Esc pauses',
      goal: quiet ? this.title : (scene?.goal ?? ''),
      classroom,
    };
  }

  result() {
    return this.over;
  }

  dispose() {
    this.scene?.dispose();
    this.scene = undefined;
    this.point.dispose();
    this.eyes.dispose();
    this.set.dispose();
    clearFx();
  }
}

export const start: StoryStart = (ctx, mode) => {
  const week = new ExamWeek(ctx, mode);
  // For films and hand tests on the developer's computer only.
  if (import.meta.env.DEV) (globalThis as { exam?: ExamWeek }).exam = week;
  return week;
};
