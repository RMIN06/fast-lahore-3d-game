import type { Answered, Rounds, RoundsView } from '../rounds';
import type { MiniGameContext } from '../types';
import { fileName } from './code-view';
import { Editor, LabScreens, SCREENS } from './lab-screens';
import type { Verdict } from './lab-screens';
import { ownDesk } from './own-desk';
import { NOD, SHAKE } from './poses';
import { Projector } from './projector';
import { fillSeats, pickSeat } from './room';
import type { Seat } from './room';
import { ClassStage, onStage } from './stage';
import { TeacherActor } from './teacher';
import { TEACHERS } from './teachers';

// The CS lab around the debugging puzzle: the player sits at a computer and
// reads the code on its screen; the others type, look at their screens and
// lean back, the teacher goes round. The rules are those of rounds.ts.

/** So long the terminal shows what became of the last answer (s). */
const SHOWS = 4.5;
/** Eyes above the floor, and behind the front edge of the desk (m). */
const EYES = { y: 1.29, z: -0.09 };

export class LabClass implements RoundsView {
  readonly ending = 2.8;
  private readonly stage: ClassStage;
  private readonly seat: Seat;
  private readonly teacher: TeacherActor;
  private readonly editor: Editor;
  private readonly screens: LabScreens;
  private readonly slide: Projector;
  private readonly side: number;
  private time = 0;
  private last: (Verdict & { left: number }) | undefined;
  private walks = false;
  private stands = 0;

  constructor(private readonly ctx: MiniGameContext) {
    const stage = (this.stage = new ClassStage(ctx));
    const { room } = stage;
    const seat = (this.seat = pickSeat(room, stage.ownSeat?.id));
    stage.work = 'type';
    const others = fillSeats(
      room,
      undefined,
      Math.min(26, Math.ceil(room.seats.length * 0.8)),
      `lab:${room.spaceId}`,
      [seat],
    );
    stage.fill(others);
    stage.bring(others);
    ownDesk(stage, seat, {
      paper: true,
      bottle: room.pc === 'desk' ? [-0.33, -0.5] : [-0.41, -0.6],
    });
    this.side = SCREENS[room.pc ?? 'bench'].x;
    this.editor = new Editor(stage, seat);
    this.slide = new Projector(stage, 'FIND THE BUG');
    this.screens = new LabScreens(stage, seat, others);
    this.teacher = new TeacherActor(stage, TEACHERS[0]!, ctx.random);
    this.teacher.board.ask(['Lab task:', 'find the bug,', 'fix it, run it'], 9);
    this.teacher.write(Infinity);
    stage.limit.yaw = 1.5;
    stage.limit.down = 0.35;
  }

  get talk() {
    return this.stage.talk;
  }

  private hear({ question, right }: Answered, index: number) {
    const { stage, seat, ctx, teacher } = this;
    this.last = {
      right,
      file: fileName(question.code ?? '', index),
      text: `${right ? 'fixed' : 'the fix'}: ${question.options[question.answer]}`,
      left: SHOWS,
    };
    if (right) {
      stage.sound('ui-confirm');
      stage.react('crowd.sitApplaud', 3, 2, ctx.random);
      stage.glance(0.5, seat.x, 1.1, seat.z, 1.6);
    } else {
      stage.sound('ui-error');
      stage.react('crowd.sitOhNo', 2, 2.4, ctx.random);
    }
    if (question.explain)
      stage.talk.say(teacher.who.name, question.explain, 'top', 'say', 4.4);
    if (teacher.facing && !teacher.body.busy)
      teacher.body.play(right ? NOD : SHAKE);
  }

  update(dt: number, r: Rounds, news: Answered | undefined) {
    const { stage, teacher, seat, last } = this;
    this.time += dt;
    if (news) this.hear(news, r.index - 1);
    else if (last && (last.left -= dt) <= 0 && !r.over) this.last = undefined;
    const index = Math.min(r.index, r.questions.length - 1);
    this.editor.show(r.questions[index]!, index, this.time, this.last);
    this.screens.update(dt);
    if (!r.over)
      this.slide.show({
        question: r.questions[index]!,
        index,
        count: r.questions.length,
        left: r.clock / r.perQuestion,
      });
    this.stands -= dt;
    const done =
      teacher.doing === 'write'
        ? teacher.board.rest
        : teacher.doing === 'free'
          ? this.stands <= 0
          : teacher.done;
    // From the board to the class, once round, and again.
    if (done) {
      this.walks = !this.walks;
      if (this.walks) {
        const { x1, z } = stage.room.board;
        teacher.stay(x1 + 0.3, z + 0.6, seat.x, seat.z);
        this.stands = 7;
      } else teacher.walk(seat.x, seat.z);
    }
    teacher.update(dt, seat.x, seat.z);
    // Whoever does not type looks at the own screen; heads turn for the teacher.
    stage.attention.set(teacher.x, 1.5, teacher.z);
    stage.film(
      dt,
      seat.x + this.side,
      EYES.y,
      seat.z + EYES.z,
      stage.view.yaw,
      -0.27 + stage.view.pitch,
      57,
      9,
    );
    stage.update(dt);
  }

  dispose() {
    this.stage.dispose();
  }
}

export const startLabClass = (ctx: MiniGameContext): RoundsView =>
  onStage(() => new LabClass(ctx));
