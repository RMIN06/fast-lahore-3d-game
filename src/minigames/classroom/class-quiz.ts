import type { Answered, Rounds, RoundsView } from '../rounds';
import type { MiniGameContext } from '../types';
import { boardLines } from './board';
import { NOD, SHAKE } from './poses';
import { ownDesk } from './own-desk';
import { Projector } from './projector';
import { fillSeats, pickSeat } from './room';
import type { Seat } from './room';
import { ClassStage, onStage } from './stage';
import { TeacherActor } from './teacher';
import { TEACHERS } from './teachers';

// The class around the quiz "Five questions". The rules are those of rounds.ts;
// here the teacher writes the question on the board, the projector shows the
// answers, and the class writes, whispers, raises hands and reacts.

/** After an answer the class looks at it for so long before the next question (s). */
const REACT = 2.1;
/** So many come to this class. */
const CLASS = 32;
/** The question stands on the board after this time (s). */
const WRITES = 4.5;
/** Eyes of somebody who sits up straight (m). */
const EYES = 1.36;
const YES = [
  'Correct. Well done!',
  'Exactly right.',
  'Very good. Next one!',
  'Yes! Somebody has studied.',
];
const NO = ['No. It is @.', 'Not quite: @.', 'Sorry, @ was right.'];

export class ClassQuiz implements RoundsView {
  readonly ending = 2.6;
  private readonly stage: ClassStage;
  private readonly seat: Seat;
  private readonly teacher: TeacherActor;
  private readonly slide: Projector;
  private shown = -1;
  private wait = 0;
  private hands = Infinity;

  constructor(private readonly ctx: MiniGameContext) {
    const stage = (this.stage = new ClassStage(ctx));
    const { room } = stage;
    const seat = (this.seat = pickSeat(room, stage.ownSeat?.id));
    stage.work = 'write';
    // A full class: the player sits high enough to look over the heads in front.
    const others = fillSeats(
      room,
      undefined,
      Math.min(CLASS, room.seats.length - 3),
      `class:${room.spaceId}`,
      [seat],
    );
    stage.fill(others);
    stage.bring(others);
    ownDesk(stage, seat);
    this.slide = new Projector(stage);
    this.teacher = new TeacherActor(stage, TEACHERS[2]!, ctx.random);
  }

  get talk() {
    return this.stage.talk;
  }

  private pick<T>(list: readonly T[]) {
    return list[Math.floor(this.ctx.random() * list.length)]!;
  }

  /** Teacher and class hear the answer. */
  private hear({ question, option, right }: Answered) {
    const { stage, teacher, seat, ctx } = this;
    this.wait = REACT;
    this.hands = Infinity;
    teacher.look(REACT + 1, 0.55, true);
    teacher.body.play(right ? NOD : SHAKE);
    stage.talk.say(
      teacher.who.name,
      right
        ? this.pick(YES)
        : option === undefined
          ? `Time is up. ${question.options[question.answer]}!`
          : this.pick(NO).replace('@', question.options[question.answer]!),
      'top',
      'say',
      3.2,
    );
    if (right) {
      stage.talk.cheer('Right!');
      stage.sound('ui-confirm');
      stage.glance(0.6, seat.x, 1.15, seat.z, 1.7);
      stage.react('crowd.sitApplaud', 7, 2.2, ctx.random);
      stage.sound('applause', seat.x, 1, seat.z - 1.5, 0.3, 0.35);
    } else {
      stage.talk.cheer(
        option === undefined ? 'Too late' : 'Not this time',
        false,
      );
      stage.sound('ui-error');
      stage.glance(0.35, seat.x, 1.15, seat.z, 1.2);
      stage.react('crowd.sitOhNo', 3, 2.4, ctx.random);
    }
  }

  update(dt: number, r: Rounds, news: Answered | undefined) {
    const { stage, teacher, seat, ctx } = this;
    const { room } = stage;
    if (news) {
      this.hear(news);
      this.slide.show({
        question: news.question,
        index: r.index - 1,
        count: r.questions.length,
        left: 0,
        picked: news.option ?? -1,
      });
    }
    this.wait -= dt;
    if (this.wait <= 0 && !r.over) {
      const q = r.questions[r.index]!;
      if (this.shown !== r.index) {
        this.shown = r.index;
        teacher.board.ask(boardLines(`${r.index + 1}) ${q.text}`), WRITES);
        teacher.write(Infinity);
      }
      this.slide.show({
        question: q,
        index: r.index,
        count: r.questions.length,
        left: r.clock / r.perQuestion,
      });
      if (teacher.board.rest && teacher.doing === 'write') {
        // One step aside, so that everybody can read it.
        const { x1, z } = room.board;
        teacher.stay(x1 + 0.35, z + 0.95, seat.x, seat.z);
        this.hands = 0.9;
      }
      // The first hands go up; "Sir! Sir!"
      this.hands -= dt;
      if (this.hands <= 0) {
        this.hands = 4 + ctx.random() * 3;
        stage.react(
          'study.raise',
          2 + Math.floor(ctx.random() * 3),
          4.6,
          ctx.random,
        );
      }
    }
    teacher.update(dt, seat.x, seat.z);
    const writes = teacher.doing === 'write';
    stage.attention.set(
      writes ? teacher.board.pen.x : teacher.x,
      1.5,
      writes ? 0.15 : teacher.z,
    );
    stage.film(
      dt,
      seat.x,
      EYES,
      seat.z + 0.04,
      stage.view.yaw,
      -0.14 + stage.view.pitch,
      62,
      9,
    );
    stage.update(dt);
  }

  dispose() {
    this.stage.dispose();
  }
}

export const startClassQuiz = (ctx: MiniGameContext): RoundsView =>
  onStage(() => new ClassQuiz(ctx));
