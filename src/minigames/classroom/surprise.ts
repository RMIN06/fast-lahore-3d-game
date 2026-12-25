import {
  CanvasTexture,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import { useAppStore } from '../../state/app-store';
import type { Athlete } from '../sports/athlete';
import type { MiniGameContext, MiniGameResult, Session } from '../types';
import { HAND } from './board';
import type { Card, ClassroomHud } from './hud';
import { ownDesk } from './own-desk';
import { Projector } from './projector';
import { Mind, newWatch, sight, starsFor, tickWatch } from './mind';
import type { Step } from './mind';
import { SIT_LISTEN, whisper } from './poses';
import {
  COUNT,
  DEPARTMENTS,
  HONESTY,
  QUIZ_GOALS,
  quizFor,
  quizPoints,
  secondsFor,
  shuffled,
  tipOf,
} from './quiz-rules';
import type { QuizQuestion, Tip } from './quiz-rules';
import { fillSeats, neighbours, pickSeat } from './room';
import type { Seat } from './room';
import { ClassStage, ease, onStage } from './stage';
import { TeacherActor } from './teacher';
import { TEACHERS } from './teachers';

// Surprise quiz: eight questions, a clock that gets shorter, and neighbours who
// whisper. One of them is nearly always right, one guesses, one is wrong with
// great confidence; who is who changes every time.

type Phase = 'intro' | 'ask' | 'shown' | 'caught' | 'end';
type Side = 'left' | 'right' | 'back';

interface Mate {
  name: string;
  side: Side;
  seat: Seat;
  body: Athlete;
  honesty: number;
  tip: Tip | undefined;
  /** Has whispered for this question. */
  told: boolean;
  right: number;
  wrong: number;
}

const LEAN = 0.75;
/** Above the heads of those in front (m). */
const EYES = 1.34;
const SHOW = 3;
const SURE = [
  'Pakka: @',
  '@. Trust me.',
  "It's @, I am sure.",
  '@, hundred per cent!',
];
const UNSURE = ['Umm… @?', 'Maybe @?', '@, I think…', 'Shayad @?'];
const KEY: Record<Side, string> = { left: 'A', right: 'D', back: 'S' };

export class SurpriseQuiz implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  private readonly stage: ClassStage;
  private readonly seat: Seat;
  private readonly teacher: TeacherActor;
  private readonly slide: Projector;
  private readonly mind: Mind;
  readonly mates: Mate[] = [];
  private readonly watch = newWatch();
  private step: Step | undefined;
  private questions: QuizQuestion[] = [];
  private index = 0;
  private phase: Phase = 'intro';
  private t = 0;
  private left = 1;
  private points = 0;
  private correct = 0;
  private streak = 0;
  private caught = 0;
  private picked: number | undefined;
  private leaning: Mate | undefined;
  private leanFor = 0;
  private lean = 0;
  private offer = 0;
  private seen = 0;
  private outcome: MiniGameResult | undefined;

  constructor(private readonly ctx: MiniGameContext) {
    const stage = (this.stage = new ClassStage(ctx));
    const { room } = stage;
    const seat = (this.seat = pickSeat(room, stage.ownSeat?.id));
    const you = stage.athlete(
      'you',
      'male',
      stage.avatar.outfitColor,
      SIT_LISTEN,
      { you: true },
    );
    you.place(seat.x, 0, seat.z, 0);
    // Seen from inside the head: only arms and desk are wanted.
    you.root.visible = false;
    const near = neighbours(room, seat);
    const honesty = shuffled(HONESTY, ctx.random);
    (
      [
        ['left', near.left, 'Zoya', 'female', '#2c7a80'],
        ['right', near.right, 'Danish', 'male', '#8a3b34'],
        ['back', near.back, 'Usman', 'male', '#33415c'],
      ] as const
    ).forEach(([side, at, name, body, shirt], i) => {
      if (!at) return;
      const a = stage.athlete(`mate:${name}`, body, shirt, SIT_LISTEN);
      a.place(at.x, 0, at.z, 0);
      this.mates.push({
        name,
        side,
        seat: at,
        body: a,
        honesty: honesty[i]!,
        tip: undefined,
        told: false,
        right: 0,
        wrong: 0,
      });
    });
    stage.work = 'write';
    const near3 = this.mates.map((m) => m.seat);
    const others = fillSeats(
      room,
      undefined,
      Math.min(24, room.seats.length - 5),
      `quiz:${room.spaceId}`,
      // The teacher's hands stay in sight.
      [
        seat,
        ...near3,
        ...room.seats.filter(
          (s) => s.row === 0 && Math.abs(s.x - seat.x) < 0.9,
        ),
      ],
    );
    stage.fill(others);
    stage.bring([...others, ...near3]);
    ownDesk(stage, seat, { paper: true });
    this.slide = new Projector(stage, 'SURPRISE QUIZ');
    this.teacher = new TeacherActor(stage, TEACHERS[1]!, ctx.random);
    this.teacher.board.fill(1);
    this.teacher.write(Infinity);
    this.mind = new Mind(
      {
        ...TEACHERS[1]!.habits,
        write: [
          [3.5, 6],
          [2.5, 4.5],
        ],
        walk: 0.2,
      },
      ctx.luck?.('teacher') ?? ctx.random,
    );
    if (!room.tablet) this.sheet();
    this.deal();
  }

  /** The quiz paper on the desk. */
  private sheet() {
    if (typeof document === 'undefined') return;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 362;
    const g = c.getContext('2d')!;
    g.fillStyle = '#f7f5ee';
    g.fillRect(0, 0, 256, 362);
    g.fillStyle = '#20264d';
    g.font = `600 22px ${HAND}`;
    g.fillText('Surprise quiz', 22, 36);
    g.fillStyle = '#7a7f98';
    for (let i = 0; i < 8; i += 1) {
      g.fillRect(22, 66 + i * 36, 190 - ((i * 37) % 60), 4);
      for (let k = 0; k < 4; k += 1) {
        g.strokeStyle = '#7a7f98';
        g.strokeRect(24 + k * 48, 78 + i * 36, 9, 9);
      }
    }
    const map = this.stage.own(new CanvasTexture(c));
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 4;
    const m = new Mesh(
      this.stage.own(new PlaneGeometry(0.21, 0.297)),
      this.stage.own(new MeshStandardMaterial({ map, roughness: 0.9 })),
    );
    m.rotation.set(-Math.PI / 2, 0, 0.06);
    m.position.set(this.seat.x, 0.766, this.seat.z - 0.52);
    m.receiveShadow = true;
    this.stage.frame.add(m);
  }

  private deal() {
    const { profile } = useAppStore.getState();
    const { luck, random } = this.ctx;
    // Friends of all departments get the questions of one.
    const department = luck
      ? shuffled(DEPARTMENTS.slice(1), luck('department'))[0]!
      : (profile?.departmentId ?? 'cs');
    this.questions = quizFor(department, random);
    this.index = this.points = this.correct = this.streak = this.caught = 0;
    for (const m of this.mates) m.right = m.wrong = 0;
  }

  get question() {
    return this.questions[this.index]!;
  }

  private go(phase: Phase) {
    this.phase = phase;
    this.t = 0;
    this.stage.forget();
  }

  private ask() {
    this.left = secondsFor(this.index);
    this.picked = undefined;
    this.leaning = undefined;
    const { index, ctx } = this;
    const luck = ctx.luck?.(`question ${index}`) ?? ctx.random;
    for (const m of this.mates) {
      m.tip = tipOf(this.question, m.honesty, luck);
      m.told = false;
    }
    // Sometimes a neighbour helps (or "helps") without being asked.
    this.offer = luck() < 0.5 ? 3 + luck() * 4 : Infinity;
    this.stage.sound('map-open', undefined, 0, 0, 0.5);
    this.go('ask');
  }

  private tell(m: Mate) {
    if (m.told || !m.tip) return;
    m.told = true;
    const lines = m.tip.sure ? SURE : UNSURE;
    const line = lines[Math.floor(this.ctx.random() * lines.length)]!;
    const side = m.side === 'back' ? 'top' : m.side;
    this.stage.talk.say(
      m.name,
      line.replace(
        '@',
        `${m.tip.option + 1}, "${this.question.options[m.tip.option]}"`,
      ),
      side,
      'whisper',
      6,
    );
    m.body.play(whisper(m.side === 'left' ? 1 : -1));
    this.stage.sound('whisper', m.seat.x, 1.1, m.seat.z, 0.9);
  }

  answer(option: number | undefined) {
    if (this.phase !== 'ask') return;
    const { question, stage, mates } = this;
    this.picked = option;
    this.leaning = undefined;
    const right = option === question.answer;
    if (right) {
      this.correct += 1;
      this.streak += 1;
      stage.react('crowd.sitApplaud', 4, 2, this.ctx.random);
      const won = quizPoints(this.left, secondsFor(this.index), this.streak);
      this.points += won;
      stage.talk.cheer(`Right! +${won}`);
      stage.sound('ui-confirm');
    } else {
      this.streak = 0;
      stage.react('crowd.sitOhNo', 2, 2.4, this.ctx.random);
      stage.talk.cheer(option === undefined ? 'Too late!' : 'Wrong', false);
      stage.sound('ui-error');
    }
    for (const m of mates)
      if (m.told) {
        if (m.tip!.option === question.answer) m.right += 1;
        else m.wrong += 1;
      }
    this.go('shown');
  }

  private next() {
    this.watch.suspicion = Math.min(this.watch.suspicion, 0.3);
    if (this.index + 1 >= this.questions.length) {
      this.stage.sound('bell', 0, 2.8, this.stage.room.depth, 0.45);
      this.go('end');
    } else {
      this.index += 1;
      this.ask();
    }
  }

  // ------------------------------------------------------------------- frame

  update(dt: number) {
    const { stage, teacher, seat, watch, ctx } = this;
    this.t += dt;
    if (this.phase === 'ask') this.asking(dt);
    else if (this.phase === 'shown' && this.t > SHOW) this.next();
    else if (this.phase === 'caught' && teacher.done) {
      teacher.write(3);
      this.step = { do: 'write', seconds: 3 };
      this.next();
    } else if (
      (this.phase === 'intro' || this.phase === 'end') &&
      this.t > 0.5
    ) {
      if (
        stage.space() ||
        ctx.input.consume('primary') ||
        ctx.input.consume('choice1') ||
        stage.pressed('Enter')
      )
        this.act(this.phase === 'intro' ? 'go' : 'again');
      else if (this.phase === 'end' && ctx.input.consume('choice2'))
        this.act('leave');
    }
    if (this.phase === 'ask' || this.phase === 'shown') {
      if (!this.step || teacher.done) this.decide();
    }
    if (this.phase !== 'ask') {
      watch.wanted = false;
      tickWatch(watch, dt, 0, 0);
      this.seen = 0;
    }
    teacher.update(dt, seat.x, seat.z);
    const writes = teacher.doing === 'write';
    if (this.phase === 'caught') stage.attention.set(seat.x, 1.1, seat.z);
    else
      stage.attention.set(
        writes ? teacher.board.pen.x : teacher.x,
        1.5,
        writes ? 0.15 : teacher.z,
      );
    for (const m of this.mates) {
      // They look at their paper, or at somebody who asks.
      if (m === this.leaning || m.body.busy)
        m.body.look.set(seat.x, 1.1, seat.z - 0.2);
      else if (this.phase === 'caught') m.body.look.copy(stage.attention);
      else m.body.look.set(m.seat.x, 0.72, m.seat.z - 0.6);
    }
    if (this.phase !== 'intro' && this.phase !== 'end')
      this.slide.show({
        question: this.question,
        index: this.index,
        count: this.questions.length,
        left: this.phase === 'ask' ? this.left / secondsFor(this.index) : 0,
        picked: this.phase === 'shown' ? (this.picked ?? -1) : undefined,
      });
    this.camera(dt);
    stage.update(dt);
  }

  private asking(dt: number) {
    const { stage, ctx, watch, seat, teacher } = this;
    this.left -= dt;
    if (this.left <= 0) return this.answer(undefined);
    for (let i = 0; i < 4; i += 1)
      if (ctx.input.consume(`choice${(i + 1) as 1 | 2 | 3 | 4}`))
        return this.answer(i);
    // ---- leaning over
    const by = (side: Side) => this.mates.find((m) => m.side === side);
    const who =
      stage.held('KeyA', 'ArrowLeft') && by('left')
        ? by('left')
        : stage.held('KeyD', 'ArrowRight') && by('right')
          ? by('right')
          : stage.held('KeyS', 'ArrowDown')
            ? by('back')
            : undefined;
    if (who !== this.leaning) {
      this.leaning = who;
      this.leanFor = 0;
    }
    if (who) {
      this.leanFor += dt;
      if (this.leanFor > LEAN) this.tell(who);
    }
    if (this.left < secondsFor(this.index) - this.offer) {
      this.offer = Infinity;
      const quiet = this.mates.filter((m) => !m.told);
      const m = quiet[Math.floor(ctx.random() * quiet.length)];
      if (m) this.tell(m);
    }
    this.seen = sight(
      teacher.angleTo(seat.x, seat.z),
      Math.hypot(seat.x - teacher.x, seat.z - teacher.z),
    );
    watch.wanted = Boolean(who);
    if (tickWatch(watch, dt, this.seen, teacher.who.habits.eyes)) {
      this.caught += 1;
      this.streak = 0;
      this.leaning = undefined;
      watch.suspicion = 0;
      stage.glance(0.9, seat.x, 1.1, seat.z, 2.6);
      teacher.scold(seat.x, seat.z, 2.9, true);
      stage.sound('desk-slap');
      stage.talk.clear();
      stage.talk.say(
        teacher.who.name,
        [
          'Eyes on your own paper! This question is gone.',
          'Is it a quiz or a group project? Next question!',
          'Your neighbour does not know it either, beta. Next!',
        ][(this.caught - 1) % 3]!,
        'top',
        'shout',
        2.8,
      );
      this.go('caught');
    }
  }

  private decide() {
    const { teacher } = this;
    const step = (this.step = this.mind.next(this.index / COUNT));
    if (step.do === 'write') teacher.write(step.seconds);
    else if (step.do === 'tell') teacher.tell(step.tell, step.seconds);
    else if (step.do === 'half') teacher.half(teacher.who.habits.turn);
    else if (step.do === 'walk') teacher.walk(this.seat.x, this.seat.z);
    else teacher.look(step.seconds, teacher.who.habits.turn, step.quick);
  }

  private camera(dt: number) {
    const { stage, seat, leaning } = this;
    const side =
      leaning?.side === 'left' ? -1 : leaning?.side === 'right' ? 1 : 0;
    this.lean += (side - this.lean) * ease(6, dt);
    const back = leaning?.side === 'back' ? 0.14 : 0;
    stage.film(
      dt,
      seat.x + this.lean * 0.2,
      EYES + back * 0.4 - Math.abs(this.lean) * 0.04,
      seat.z - 0.14 + back + Math.abs(this.lean) * 0.16,
      // The neighbour at one edge of the picture, the teacher at the other.
      stage.view.yaw + this.lean * 0.84,
      -0.15 + stage.view.pitch + back,
      64,
      9,
    );
  }

  // --------------------------------------------------------------------- hud

  act(id: string) {
    if (id === 'go' && this.phase === 'intro') this.ask();
    else if (id === 'again' && this.phase === 'end') {
      const honesty = shuffled(HONESTY, this.ctx.random);
      this.mates.forEach((m, i) => {
        m.honesty = honesty[i]!;
      });
      this.deal();
      this.ask();
    } else if (id === 'leave' && this.phase === 'end')
      this.outcome = {
        summary: `${this.correct} of ${this.questions.length} right, ${this.points} points`,
        score: {
          correct: this.correct,
          points: this.points,
          caught: this.caught,
          stars: starsFor(this.points, QUIZ_GOALS),
        },
      };
  }

  private card(): Card | undefined {
    if (this.phase === 'intro')
      return {
        kicker: `${this.teacher.who.name} closes the door`,
        title: 'Surprise quiz!',
        lines: [
          `${COUNT} questions from ${this.ctx.luck ? 'one subject, the same for all of you' : 'your own subject'}, and less time for each.`,
          'Your neighbours whisper if you lean over. One of them is nearly always right. One of them is very sure and very wrong. Find out who.',
        ],
        keys: [
          { key: '1 – 4', label: 'answer' },
          {
            key: 'A D S',
            label: 'hold: lean left, right or back for a whisper',
          },
        ],
        actions: [{ id: 'go', label: 'Turn the paper over', key: 'Space' }],
      };
    if (this.phase !== 'end') return undefined;
    const best = [...this.mates].sort((a, b) => b.honesty - a.honesty);
    const share = this.correct / this.questions.length;
    return {
      kicker: `${this.correct} of ${this.questions.length} right`,
      title:
        share >= 0.9
          ? 'Topper of the class'
          : share >= 0.6
            ? 'Passed, and nobody is more surprised'
            : 'See you in the retake',
      lines: [
        `The one to trust was ${best[0]!.name}. ${best[best.length - 1]!.name} was only confident.`,
      ],
      stars: starsFor(this.points, QUIZ_GOALS),
      stats: [
        { label: 'Points', value: String(this.points) },
        { label: 'Right', value: `${this.correct}` },
        { label: 'Caught', value: String(this.caught) },
      ],
      actions: [
        { id: 'again', label: 'New quiz', key: 'Space' },
        { id: 'leave', label: 'Hand it in', key: '2' },
      ],
    };
  }

  hud() {
    const { phase, stage } = this;
    const live = phase === 'ask' || phase === 'shown' || phase === 'caught';
    const q = this.question;
    const classroom: ClassroomHud = {
      chips: live
        ? [
            { label: 'Points', value: String(this.points) },
            {
              label: 'Question',
              value: `${this.index + 1} of ${this.questions.length}`,
            },
            // What the player has found out about everybody.
            ...this.mates.map((m) => ({
              label: `${KEY[m.side]} · ${m.name}`,
              value: m.right + m.wrong ? `${m.right}✓ ${m.wrong}✗` : '?',
            })),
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
          ]
        : [],
      captions: stage.talk.shown,
      toast: stage.talk.toast,
      card: this.card(),
      question:
        phase === 'ask' || phase === 'shown'
          ? {
              text: q.text,
              options: q.options,
              left: phase === 'ask' ? this.left / secondsFor(this.index) : 0,
              picked: phase === 'shown' ? this.picked : undefined,
              right: phase === 'shown' ? q.answer : undefined,
              note: phase === 'shown' ? q.explain : undefined,
              slim: true,
            }
          : undefined,
      keys:
        phase === 'ask'
          ? this.mates.map((m) => ({
              key: KEY[m.side],
              label: `lean to ${m.name}`,
            }))
          : [],
      watched: phase === 'ask' && this.leaning ? Math.min(1, this.seen) : 0,
      state: [
        phase,
        this.teacher.doing,
        this.index,
        this.correct,
        q.answer,
        this.caught,
      ].join('|'),
    };
    return {
      score: `${this.points} points`,
      status: live
        ? `Question ${this.index + 1} of ${this.questions.length}`
        : '',
      help: '1–4 answer · hold A, D or S for a whisper · Esc exit',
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

export const startSurprise = (ctx: MiniGameContext): Session =>
  onStage(() => new SurpriseQuiz(ctx));
