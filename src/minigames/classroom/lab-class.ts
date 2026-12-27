import {
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { heartbeat, lookTo, shake } from '../../fx/screen';
import { fxPlay, fxWant } from '../../fx/sound';
import { reward } from '../../state/conduct-store';
import {
  COUNT,
  PASS,
  Puzzle,
  SECONDS,
  WRONG_LINE,
  debugSets,
  remark,
  starsOf,
} from '../labdebug/puzzles';
import { nextSet } from '../sets';
import type { Athlete, Stance } from '../sports/athlete';
import type { MiniGameContext, MiniGameResult, Session } from '../types';
import type { ClassroomHud } from './hud';
import { Crash } from './lab-crash';
import { Editor, LabScreens, SCREENS } from './lab-screens';
import type { Under } from './lab-screens';
import { ownDesk } from './own-desk';
import { NOD, SHAKE, SIT_LISTEN } from './poses';
import { fillSeats, pickSeat } from './room';
import type { Seat } from './room';
import { ClassStage, NAMES, clamp, ease, onStage } from './stage';
import { TeacherActor } from './teacher';
import { TEACHERS } from './teachers';
import { writingStance } from './writing-hand';

// The CS lab: five programs, each with one wrong line. The player finds it with
// the mouse on the real screen, chooses a new line and runs the program. It
// really runs (labdebug/mini-python.ts), or the computer gives up with sparks
// and smoke, and everybody turns round.

type Phase =
  'start' | 'find' | 'fix' | 'type' | 'run' | 'good' | 'crash' | 'end';

const ON = {
  start: 'onStart',
  find: 'onFind',
  fix: 'onFix',
  type: 'onType',
  run: 'onRun',
  good: 'onGood',
  crash: 'onCrash',
  end: 'onEnd',
} as const satisfies Record<Phase, string>;

/** Half the way of the mouse over the screen (rad). */
const REACH = { x: 0.42, y: 0.25 };
/** Letters a second when a line is written. */
const TYPES = 46;
/** Moments of a crash (s). */
const BANG = 1.1,
  BLUE = 2.3,
  AGAIN = 6.4;
/** Mouse and keyboard on the desk, seen from the chair; art/furniture.py. */
const DESK = {
  bench: { mouse: [0.3, -0.46], keys: [-0.04, -0.45] },
  desk: { mouse: [0.26, -0.45], keys: [-0.05, -0.44] },
} as const;
const TOP = 0.76;

const WOW = ['How did you see that?', 'Shabash yaar!', 'Send me that line.'];
const OHNO = [
  'Yaar, your PC is smoking!',
  'Save my work first, please!',
  'What did you press?',
];
const TELLS = [
  'Who did that? Ah. You.',
  'Switch the fan on. Again.',
  'That one was new in 2009!',
];

/** Both hands flat over keys and mouse. */
const HANDS: Stance = {
  ...writingStance(true),
  hold: false,
  tracks: {
    ...writingStance(true).tracks,
    twist: [[0, 0.6, 0.6]],
    wrist: [[0, -0.35, -0.35]],
    curl: [[0, 0.3, 0.3]],
  },
};
delete HANDS.tracks.dir;
delete HANDS.tracks.face;

const spot = new Vector3();

export class LabDebug implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  readonly puzzles: Puzzle[] = [];
  private readonly stage: ClassStage;
  private readonly seat: Seat;
  private readonly you: Athlete;
  private readonly teacher: TeacherActor;
  private readonly editor: Editor;
  private readonly screens: LabScreens;
  private readonly smoke: Crash;
  private readonly sheet: LabSheet;
  private readonly at: (typeof SCREENS)[keyof typeof SCREENS];
  private readonly spots: (typeof DESK)[keyof typeof DESK];
  private readonly set: number;
  private index = 0;
  private phase: Phase = 'start';
  private t = 0;
  private time = 0;
  private left = SECONDS;
  private lastTick = 99;
  private over: Under | undefined;
  /** The keys lead the arrow until the mouse moves again. */
  private keyed: { x: number; y: number } | undefined;
  private readonly seenView = { yaw: 0, pitch: 0 };
  private readonly arrow = { x: 0.5, y: 0.4 };
  private headUp = false;
  private typed: number | undefined;
  private lines: string[] = [];
  private shown = 0;
  private error: string | undefined;
  private wait = 0;
  private step = 0;
  /** 0 hand on the mouse … 1 both on the keys. */
  private keys = 0;
  private tap = 0;
  private back = 0;
  private low = 0;
  private walks = false;
  private stands = 0;
  private paid = false;
  private onCard = 0;
  private soon: { t: number; run: () => void }[] = [];
  private outcome: MiniGameResult | undefined;

  constructor(private readonly ctx: MiniGameContext) {
    const stage = (this.stage = new ClassStage(ctx));
    const { room } = stage;
    fxWant('lab');
    const seat = (this.seat = pickSeat(room, stage.ownSeat?.id));
    const kind = room.pc ?? 'bench';
    this.at = SCREENS[kind];
    this.spots = DESK[kind];
    stage.work = 'type';
    this.you = stage.athlete(
      'you',
      'male',
      stage.avatar.outfitColor,
      SIT_LISTEN,
      { you: true },
    );
    this.you.place(seat.x, 0, seat.z, 0);
    this.you.stand(HANDS);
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
    this.editor = new Editor(stage, seat);
    this.screens = new LabScreens(stage, seat, others);
    this.smoke = new Crash(stage, TOP, ctx.random);
    this.set = ctx.luck
      ? Math.floor(ctx.luck('set')() * debugSets().length)
      : nextSet('labdebug', debugSets().length, ctx.random);
    const set = debugSets()[this.set]!;
    for (const p of set.programs) this.puzzles.push(new Puzzle(p, ctx.random));
    this.index = (ctx.friends?.index ?? 0) % COUNT;
    this.sheet = new LabSheet(stage, set.name, this.puzzles);
    this.teacher = new TeacherActor(stage, TEACHERS[0]!, ctx.random);
    this.teacher.board.ask(
      ['Lab task:', 'find the line,', 'fix it, run it'],
      9,
    );
    this.teacher.write(Infinity);
    this.limits();
    this.editor.boot([]);
  }

  /** Friends split the programs up: what runs for one, runs for all. */
  forFriends() {
    return this.puzzles.flatMap((p, i) => (p.state === 'fixed' ? [i] : []));
  }
  fromFriend(fact: number, name: string) {
    const p = this.puzzles[fact];
    if (!p || p.state === 'fixed' || this.outcome) return true;
    const { phase } = this;
    if (fact === this.index && ['type', 'run', 'good', 'crash'].includes(phase))
      return false;
    p.state = 'fixed';
    this.sheet.draw();
    this.stage.sound('ui-confirm', undefined, 0, 0, 0.5);
    this.stage.talk.cheer(`${name} repaired program ${fact + 1}`);
    if (phase !== 'end' && fact === this.index) this.next();
    else if (phase !== 'end') this.draw();
    return true;
  }
  get puzzle() {
    return this.puzzles[Math.min(this.index, COUNT - 1)]!;
  }
  private get fixed() {
    return this.puzzles.filter((p) => p.state === 'fixed').length;
  }
  private pick<T>(list: readonly T[]) {
    return list[Math.floor(this.ctx.random() * list.length)]!;
  }
  private get key() {
    const e = this.ctx.input.consume('interact');
    return this.stage.pressed('KeyE', 'Enter') || e;
  }
  private get onScreen() {
    return {
      at: this.stage.world(this.seat.x + this.at.x, 0.95, this.seat.z - 0.6),
    };
  }
  private later(seconds: number, run: () => void) {
    this.soon.push({ t: seconds, run });
  }
  private go(phase: Phase) {
    this.phase = phase;
    this.t = this.wait = 0;
    this.step = 0;
    this.stage.forget();
    this.draw();
  }

  // ------------------------------------------------------------- the picture

  private draw() {
    const { puzzle, editor, phase } = this;
    if (phase === 'start' || phase === 'crash') return;
    const { program, before, picked, found } = puzzle;
    const ran = phase === 'run' || phase === 'good' || phase === 'end';
    editor.show({
      file: `task${Math.min(this.index, COUNT - 1) + 1}.py`,
      task: program.task,
      code: puzzle.code,
      open: found ? program.line : undefined,
      typed: phase === 'type' ? this.typed : undefined,
      fine: puzzle.fine,
      offers: phase === 'fix' || phase === 'type' ? puzzle.offers : undefined,
      picked,
      canRun: phase === 'fix' && picked !== undefined,
      got: ran
        ? this.lines.slice(Math.max(0, this.shown - 5), this.shown)
        : before.endless
          ? [...before.out.slice(0, 3), '… and so on. It never stops']
          : before.out,
      error: ran
        ? this.shown > this.lines.length
          ? this.error
          : undefined
        : before.error &&
          `${before.line ? `Line ${before.line}: ` : ''}${before.error}`,
      want: program.want,
      mood: phase === 'good' ? 'good' : 'plain',
      status: {
        find: 'Click the line that is wrong',
        fix:
          picked === undefined ? 'Choose the new line' : 'Press Run to try it',
        type: 'Writing …',
        run: 'Running …',
        good: 'It runs',
        end: 'Saved',
      }[phase],
    });
  }

  // --------------------------------------------------------------- the mouse

  private limits() {
    const { limit } = this.stage;
    limit.yaw = this.headUp ? 1.5 : REACH.x;
    limit.up = this.headUp ? 0.4 : REACH.y;
    limit.down = this.headUp ? 0.5 : REACH.y;
  }
  private look(up: boolean) {
    if (up === this.headUp) return;
    this.headUp = up;
    const { view } = this.stage;
    if (up) {
      this.seenView.yaw = view.yaw;
      this.seenView.pitch = view.pitch;
      view.yaw = view.pitch = 0;
    } else Object.assign(view, this.seenView);
    this.limits();
  }
  /** Mouse and arrow keys to a place on the screen. */
  private aim(dt: number) {
    const { stage, arrow, editor, puzzle } = this;
    const { view } = stage;
    const moved =
      Math.abs(view.yaw - this.seenView.yaw) +
        Math.abs(view.pitch - this.seenView.pitch) >
      0.004;
    if (moved && !this.headUp) this.keyed = undefined;
    if (!this.headUp) Object.assign(this.seenView, view);
    const down =
      Number(stage.pressed('ArrowDown', 'KeyS')) -
      Number(stage.pressed('ArrowUp', 'KeyW'));
    if (down) {
      const offers = this.phase === 'fix';
      const many = offers ? puzzle.offers.length : puzzle.code.length;
      const from =
        this.over?.on === (offers ? 'offer' : 'line')
          ? (this.over as { n: number }).n - Number(!offers)
          : down > 0
            ? -1
            : many;
      const n = clamp(from + down, 0, many - 1);
      this.keyed = editor.placeOf(
        offers ? { on: 'offer', n } : { on: 'line', n: n + 1 },
      );
    }
    const x = this.keyed?.x ?? 0.5 + view.yaw / (2 * REACH.x),
      y = this.keyed?.y ?? 0.5 - view.pitch / (2 * REACH.y);
    if (!this.headUp) {
      const e = this.keyed ? ease(22, dt) : 1;
      arrow.x += (clamp(x, 0.01, 0.99) - arrow.x) * e;
      arrow.y += (clamp(y, 0.01, 0.985) - arrow.y) * e;
    }
    const u = editor.under(this.keyed?.x ?? arrow.x, this.keyed?.y ?? arrow.y);
    const works =
      u &&
      (u.on === 'line'
        ? this.phase === 'find' && !puzzle.fine.has(u.n)
        : u.on === 'offer'
          ? this.phase === 'fix'
          : this.phase === 'fix' && puzzle.picked !== undefined);
    this.over = works ? u : undefined;
  }
  private press() {
    const { over } = this;
    fxPlay('fx-lab-click', this.onScreen);
    if (!over) return;
    if (over.on === 'line') this.touch(over.n);
    else if (over.on === 'offer') this.choose(over.n);
    else this.execute();
  }

  // --------------------------------------------------------------- the rules

  /** Clicks a line, from 1. */
  touch(line: number) {
    if (this.phase !== 'find') return;
    const { stage, puzzle } = this;
    const hit = puzzle.touch(line);
    if (hit === 'found') {
      stage.sound('ui-confirm', undefined, 0, 0, 0.5);
      this.keyed = undefined;
      this.go('fix');
    } else if (hit === 'fine') {
      this.left = Math.max(0, this.left - WRONG_LINE);
      stage.sound('ui-error', undefined, 0, 0, 0.5);
      stage.talk.cheer(
        `That line is fine. ${WRONG_LINE} seconds gone`,
        false,
        1.8,
      );
      this.draw();
    }
  }
  choose(offer: number) {
    if (this.phase !== 'fix' || !this.puzzle.pick(offer)) return;
    this.typed = 0;
    this.go('type');
  }
  private execute() {
    if (this.phase !== 'fix') return;
    const r = this.puzzle.go();
    if (!r) return;
    this.lines = r.endless ? r.out.slice(0, 40) : [...r.out];
    this.error = r.error && `${r.line ? `Line ${r.line}: ` : ''}${r.error}`;
    this.shown = 0;
    this.go('run');
  }

  // ------------------------------------------------------------------- frame

  whileCard(dt: number) {
    this.stage.warmOnCard((this.onCard += dt));
    this.scene(dt);
  }
  update(dt: number) {
    this.t += dt;
    this.time += dt;
    this[ON[this.phase]](dt);
    this.scene(dt);
  }

  private onStart() {
    const { stage, editor } = this;
    if (this.step === 0) {
      this.step = 1;
      fxPlay('fx-lab-boot', this.onScreen);
      if (this.puzzles.every((p) => p.state === 'open'))
        stage.talk.say(
          this.teacher.who.name,
          'Five programs, and none of them runs. Five minutes!',
          'top',
          'say',
          4,
        );
    }
    const words = ['CS lab, computer 14', 'Memory: enough', 'Starting …'];
    const n =
      this.t < 0.55 ? 0 : Math.min(3, 1 + Math.floor((this.t - 0.55) / 0.4));
    if (n + 1 !== this.step) {
      this.step = n + 1;
      editor.boot(words.slice(0, n));
    }
    if (this.t > 2 || (this.t > 0.6 && this.key)) this.go('find');
  }

  private clock(dt: number) {
    const before = this.left;
    this.left = Math.max(0, this.left - dt);
    if (before > 60 && this.left <= 60)
      this.stage.talk.say(
        this.teacher.who.name,
        'One minute. Then I switch off the lab.',
        'top',
        'shout',
        3,
      );
    if (this.left <= 10 && Math.ceil(this.left) < this.lastTick) {
      if (this.lastTick === 99) heartbeat(96, 0.5);
      this.lastTick = Math.ceil(this.left);
      this.stage.sound('go-tick', undefined, 0, 0, 0.5);
    }
    if (this.left > 0) return false;
    this.finish(true);
    return true;
  }
  private onFind(dt: number) {
    if (this.clock(dt)) return;
    this.aim(dt);
    if (this.ctx.input.consume('primary') || this.key) return this.press();
    // The lines have numbers, so the number keys work as well.
    for (let i = 1; i <= this.puzzle.code.length; i += 1)
      if (this.ctx.input.consume(`choice${i as 1}`)) return this.touch(i);
  }
  private onFix(dt: number) {
    if (this.clock(dt)) return;
    this.aim(dt);
    for (let i = 0; i < 3; i += 1)
      if (this.ctx.input.consume(`choice${(i + 1) as 1 | 2 | 3}`))
        return this.choose(i);
    if (this.stage.pressed('KeyR') && this.puzzle.picked !== undefined) {
      fxPlay('fx-lab-click', this.onScreen);
      return this.execute();
    }
    const enter = this.key;
    // E on nothing runs what has been written.
    if (enter && !this.over && this.puzzle.picked !== undefined)
      return this.execute();
    if (this.ctx.input.consume('primary') || enter) this.press();
  }
  private onType(dt: number) {
    this.aim(dt);
    const line = this.puzzle.code[this.puzzle.program.line - 1]!;
    const from = line.length - line.trimStart().length;
    const n = Math.min(line.length, from + Math.floor(this.t * TYPES));
    if (n !== this.typed) {
      if (Math.floor(n / 3) !== Math.floor((this.typed ?? 0) / 3)) {
        fxPlay('fx-lab-key', this.onKeys);
        this.tap = 1;
      }
      this.typed = n;
      this.draw();
    }
    if (this.t * TYPES > line.length - from + 6) {
      this.typed = undefined;
      // The arrow waits at Run.
      this.keyed = this.editor.placeOf({ on: 'run' });
      this.go('fix');
    }
  }
  private get onKeys() {
    const [x, z] = this.spots.keys;
    return { at: this.stage.world(this.seat.x + x, TOP, this.seat.z + z) };
  }

  private onRun() {
    const all = this.lines.length + Number(Boolean(this.error));
    const endless = this.lines.length > 9;
    const pace = endless ? 0.05 : 0.26;
    const n = Math.min(all, Math.max(0, Math.floor((this.t - 0.35) / pace)));
    if (n !== this.shown) {
      this.shown = n;
      fxPlay('fx-lab-line', this.onScreen);
      this.draw();
    }
    if (this.t < 0.35 + pace * (all + 1) + 0.35) return;
    if (this.puzzle.state === 'fixed') {
      this.go('good');
      this.praise();
    } else this.go('crash');
  }

  private neighbour() {
    const { stage, seat } = this;
    const near = [...stage.mates].sort(
      (a, b) =>
        Math.hypot(a.seat.x - seat.x, a.seat.z - seat.z) -
        Math.hypot(b.seat.x - seat.x, b.seat.z - seat.z),
    )[0];
    if (!near) return { name: 'Somebody', side: 'left' as const, mate: near };
    const names = NAMES[near.body];
    return {
      name: names[(near.seat.col * 3 + near.seat.row) % names.length]!,
      side: near.seat.x < seat.x ? ('left' as const) : ('right' as const),
      mate: near,
    };
  }
  private praise() {
    const { stage, seat, ctx, teacher } = this;
    stage.sound('ui-confirm');
    this.sheet.draw();
    stage.react('crowd.sitApplaud', 3, 1.8, ctx.random);
    stage.glance(0.4, seat.x, 1.1, seat.z, 1.6);
    const { name, side } = this.neighbour();
    stage.talk.say(name, this.pick(WOW), side, 'say', 2.4);
    if (teacher.facing && !teacher.body.busy) teacher.body.play(NOD);
  }
  private onGood() {
    if (this.t > 2.6 || (this.t > 0.6 && this.key)) this.next();
  }
  private next() {
    // Only a computer that was off has to start again.
    const crashed = this.puzzle.state === 'crashed';
    this.keyed = undefined;
    // The next one that nobody has done; alone that is simply the next.
    const open = this.puzzles.map((_, i) => (this.index + 1 + i) % COUNT);
    const next = open.find((i) => this.puzzles[i]!.state === 'open');
    if (next !== undefined) this.index = next;
    if (next === undefined) this.finish(false);
    else this.go(crashed ? 'start' : 'find');
  }

  // ---- it gives up
  private onCrash(dt: number) {
    const { stage, seat, ctx, editor, puzzle, teacher } = this;
    const x = seat.x + this.at.x,
      z = seat.z + this.at.z;
    if (this.step === 0) {
      this.step = 1;
      fxPlay('fx-lab-whine', this.onScreen);
      stage.glance(0.35, x, 1.1, z, 2.4);
    }
    if (this.t < BANG) {
      // At most eleven pictures a second, and none of them a white one.
      this.wait -= dt;
      if (this.wait <= 0) {
        this.wait = 0.09;
        editor.tear(this.t / BANG, ctx.random);
      }
      return;
    }
    if (this.step === 1) {
      this.step = 2;
      editor.boot([]);
      this.smoke.start(x, this.at.y - 0.17, z + 0.02);
      fxPlay('fx-lab-sparks', { ...this.onScreen, vital: true });
      fxPlay('fx-lab-hiss', { ...this.onScreen, delay: 0.25 });
      shake(0.045, 0.45);
      lookTo({ white: 0.3 }, 0);
      lookTo({ white: 0 }, 0.3);
      this.sheet.draw();
      stage.glance(1, x, 1.15, z, 4.2);
      stage.react('crowd.sitOhNo', 6, 2.4, ctx.random);
      const { name, side, mate } = this.neighbour();
      if (mate) stage.play(mate, 'crowd.sitOhNo', 2.6);
      this.later(0.45, () =>
        stage.talk.say(name, this.pick(OHNO), side, 'shout', 2.8),
      );
      this.later(0.5, () => this.smoke.burst(26));
      this.later(1.05, () => this.smoke.burst(18));
      this.later(1.3, () => {
        teacher.scold(seat.x, seat.z, 3, false);
        teacher.body.play(SHAKE);
        stage.talk.say(teacher.who.name, this.pick(TELLS), 'top', 'say', 3.2);
      });
    }
    if (this.t < BLUE) return;
    const n = 2 + Math.floor(((this.t - BLUE) / (AGAIN - BLUE)) * 20);
    if (n !== this.step) {
      this.step = n;
      editor.stopped(
        puzzle.program.fixes[0]!,
        puzzle.program.why,
        Math.min(1, (this.t - BLUE) / (AGAIN - BLUE - 0.3)),
      );
    }
    if (this.t > AGAIN || (this.t > BLUE + 0.8 && this.key)) this.next();
  }

  // ---- the end
  private finish(late: boolean) {
    const { stage, seat, ctx, teacher, fixed } = this;
    heartbeat(0);
    this.index = COUNT - 1;
    this.go('end');
    if (late) {
      this.editor.boot([]);
      stage.sound('power-down', undefined, 0, 0, 0.6);
    }
    this.sheet.draw(remark(fixed));
    stage.work = undefined;
    teacher.stay(1.1, 1.25, seat.x, seat.z);
    this.stands = Infinity;
    stage.talk.say(
      teacher.who.name,
      `${late ? 'Time! Hands off the keys. ' : ''}${remark(fixed)}`,
      'top',
      'say',
      5,
    );
    if (fixed >= PASS) {
      stage.react('crowd.sitApplaud', 12, 2.8, ctx.random);
      stage.sound('applause', seat.x, 1, seat.z - 1.5, 0.5, 0.35);
      stage.glance(0.7, seat.x, 1.1, seat.z, 3);
      this.later(1, () => this.pay());
    }
  }
  private pay() {
    if (this.paid || this.fixed < PASS) return;
    this.paid = true;
    reward({
      mission: 'labdebug',
      points: 10,
      bombs: 1,
      text: 'Mission done: +1 bomb',
    });
  }
  private onEnd() {
    if (this.t < 0.8 || !this.key) return;
    const { fixed, puzzles } = this;
    const smoke = puzzles.filter((p) => p.state === 'crashed').length;
    this.pay();
    this.outcome = {
      summary: `${fixed} of ${COUNT} programs run`,
      score: { fixed, crashed: smoke, stars: starsOf(fixed) },
      details: [
        debugSets()[this.set]!.name,
        smoke
          ? `${smoke} ${smoke === 1 ? 'computer' : 'computers'} gave up`
          : 'No computer was hurt',
        fixed >= PASS
          ? 'The next lab has other programs.'
          : `${PASS} programs are enough. The next lab has other ones.`,
      ],
    };
  }

  // ------------------------------------------------------- people and camera

  private scene(dt: number) {
    const { stage, teacher, seat } = this;
    if (this.soon.length) {
      const due = this.soon.filter((s) => (s.t -= dt) <= 0);
      if (due.length) {
        this.soon = this.soon.filter((s) => s.t > 0);
        for (const d of due) d.run();
      }
    }
    const plays = this.phase === 'find' || this.phase === 'fix';
    this.look(
      this.phase === 'crash' ||
        this.phase === 'end' ||
        (plays && stage.held('Space')),
    );
    this.editor.point(
      this.arrow.x,
      this.arrow.y,
      plays ? this.over : undefined,
      this.phase !== 'start' && this.phase !== 'crash',
    );
    this.screens.update(dt);
    // ---- the teacher: from the board to the class, once round, and again
    this.stands -= dt;
    const done =
      teacher.doing === 'write'
        ? teacher.board.rest
        : teacher.doing === 'free'
          ? this.stands <= 0
          : teacher.done;
    if (done) {
      this.walks = !this.walks;
      if (this.walks) {
        const { x1, z } = stage.room.board;
        teacher.stay(x1 + 0.3, z + 0.6, seat.x, seat.z);
        this.stands = 7;
      } else teacher.walk(seat.x, seat.z);
    }
    teacher.update(dt, seat.x, seat.z);
    stage.attention.set(teacher.x, 1.5, teacher.z);
    this.hands(dt);
    this.camera(dt);
    stage.update(dt);
    this.smoke.update(dt, this.ctx.camera, stage.room.yaw);
    // Seen from between the own eyes: no head, and no neck below the picture.
    for (const name of ['neck_01', 'head']) {
      const o = this.you.root.getObjectByName(name);
      if (o && o.scale.x > 0.5) o.scale.setScalar(1e-3);
    }
  }

  private place(side: 'handL' | 'handR', x: number, y: number, z: number) {
    const { you, seat } = this;
    const row = HANDS.tracks[side]![0]!;
    const k = you.solver.scale;
    you.local(spot.set(seat.x + x, y, seat.z + z), spot);
    row[1] = spot.x / k;
    row[2] = spot.y / k;
    row[3] = spot.z / k;
  }
  private hands(dt: number) {
    const { spots, arrow, phase } = this;
    this.keys +=
      (Number(phase === 'type' || phase === 'start') - this.keys) *
      ease(11, dt);
    this.tap = Math.max(0, this.tap - dt * 9);
    // Away from a computer that burns.
    this.back += (Number(phase === 'crash') - this.back) * ease(9, dt);
    const k = this.keys,
      b = this.back;
    const [mx, mz] = spots.mouse,
      [kx, kz] = spots.keys;
    const beat = Math.sin(this.time * 31) * 0.004 * k;
    this.place(
      'handR',
      (mx + (arrow.x - 0.5) * 0.03) * (1 - k) + (kx + 0.095) * k,
      TOP + 0.052 + 0.012 * k * this.tap + beat + 0.2 * b,
      (mz + 0.055 + (arrow.y - 0.5) * 0.02) * (1 - k) +
        (kz + 0.075) * k +
        0.17 * b,
    );
    this.place(
      'handL',
      kx - 0.1 - 0.02 * b,
      TOP + 0.05 + 0.012 * k * (1 - this.tap) - beat + 0.22 * b,
      kz + 0.075 + 0.16 * b,
    );
    this.you.look.set(this.seat.x, 1, this.seat.z - 1);
  }

  private camera(dt: number) {
    const { stage, seat, at, phase, arrow } = this;
    const { view } = stage;
    const s = stage.room.screen;
    // Close to read, back to see hands and smoke, up for the results.
    const wide = phase === 'crash' ? 1 : phase === 'type' ? 0.7 : 0;
    this.low += (wide - this.low) * ease(phase === 'crash' ? 7 : 4, dt);
    const w = this.low;
    const x = seat.x + at.x * (1 - w * 0.4);
    let yaw = (arrow.x - 0.5) * 0.05,
      pitch =
        -0.235 - (phase === 'crash' ? 0.13 : 0.3) * w - (arrow.y - 0.5) * 0.04,
      fov = 40 + (phase === 'crash' ? 24 : 32) * w;
    if (this.headUp) {
      yaw = view.yaw;
      pitch = -0.16 + view.pitch;
      fov = Math.max(fov, 55);
    }
    const y = 1.22 + 0.05 * w,
      z = seat.z - 0.03 - 0.02 * w;
    if (phase === 'end') {
      yaw += Math.atan2(s.x - x, z - s.z);
      pitch += 0.16 + Math.atan2(s.y - 1.3, Math.hypot(s.x - x, z - s.z));
      fov = 44;
    }
    stage.film(dt, x, phase === 'end' ? 1.3 : y, z, yaw, pitch, fov, 8);
  }

  // --------------------------------------------------------------------- hud

  private get goal(): string {
    const { phase, puzzle } = this;
    switch (phase) {
      case 'start':
        return 'The computer is starting';
      case 'find':
        return `Program ${this.index + 1} of ${COUNT}: click the line that is wrong`;
      case 'fix':
        return puzzle.picked === undefined
          ? 'Choose the new line: 1, 2 or 3'
          : 'Press Run: R';
      case 'type':
        return `Line ${puzzle.program.line} is written new`;
      case 'run':
        return 'Let us see what it does';
      case 'good':
        return 'It runs. On to the next one: E';
      case 'crash':
        return this.t < BLUE ? 'That repair was wrong' : 'Start it again: E';
      default:
        return 'The lab is over. Stand up: E';
    }
  }

  /** The keys that do something now. */
  private get keysNow(): ClassroomHud['keys'] {
    const { phase, puzzle, t } = this;
    const look = { key: 'Space', label: 'hold: look round' };
    switch (phase) {
      case 'find':
        return [
          { key: 'Click', label: 'click the wrong line' },
          { key: `1–${puzzle.code.length}`, label: 'or its number' },
          { key: '↑ ↓ E', label: 'or with arrows' },
          look,
        ];
      case 'fix':
        return puzzle.picked === undefined
          ? [{ key: '1 2 3 or click', label: 'choose the new line' }, look]
          : [
              { key: 'R', label: 'run it' },
              { key: '1 2 3', label: 'take another line' },
              look,
            ];
      case 'good':
        return t > 0.6 ? [{ key: 'E', label: 'next program' }] : [];
      case 'crash':
        return t > BLUE + 0.8 ? [{ key: 'E', label: 'start it again' }] : [];
      case 'end':
        return t > 0.8 ? [{ key: 'E', label: 'stand up' }] : [];
      default:
        return [];
    }
  }

  hud() {
    const { phase, stage, puzzle } = this;
    const live = phase === 'find' || phase === 'fix';
    const classroom: ClassroomHud = {
      chips: [
        { label: 'Programs that run', value: `${this.fixed} of ${COUNT}` },
      ],
      clock:
        phase === 'end'
          ? undefined
          : { left: this.left, total: SECONDS, label: 'seconds left' },
      meters: [],
      captions: stage.talk.shown,
      toast: stage.talk.toast,
      keys: this.keysNow,
      compact: true,
      reads: true,
      watched: 0,
      state: [
        phase,
        this.index,
        puzzle.program.line,
        puzzle.right + 1,
        this.fixed,
        live ? 'live' : '',
      ].join('|'),
    };
    return {
      score: `${this.fixed} of ${COUNT} programs run`,
      status: this.goal,
      help: '1–3 choose · R run · Esc menu',
      goal: this.goal,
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

const SIGN = "Bahnschrift, 'DIN Alternate', 'Roboto Condensed', sans-serif";
/** The list on the projector: what runs, what smokes. */
class LabSheet {
  private readonly g: CanvasRenderingContext2D | undefined;
  private readonly texture: CanvasTexture | undefined;

  constructor(
    stage: ClassStage,
    private readonly name: string,
    private readonly puzzles: readonly Puzzle[],
  ) {
    if (typeof document === 'undefined') return;
    const c = document.createElement('canvas');
    c.width = 800;
    c.height = 500;
    this.g = c.getContext('2d', { alpha: false })!;
    this.texture = stage.own(new CanvasTexture(c));
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 4;
    const s = stage.room.screen;
    const m = new Mesh(
      stage.own(new PlaneGeometry(s.width, s.height)),
      stage.own(new MeshBasicMaterial({ map: this.texture, color: 0xeeeeee })),
    );
    m.position.set(s.x, s.y, s.z + 0.012);
    m.name = 'lab-sheet';
    stage.frame.add(m);
    this.draw();
  }
  draw(last?: string) {
    const { g } = this;
    if (!g) return;
    g.fillStyle = '#f5f2e6';
    g.fillRect(0, 0, 800, 500);
    g.fillStyle = '#1d3f94';
    g.fillRect(0, 0, 800, 74);
    g.fillStyle = '#ffffff';
    g.font = `600 38px ${SIGN}`;
    g.fillText(this.name, 34, 51);
    this.puzzles.forEach((p, i) => {
      const y = 126 + i * 62;
      g.fillStyle = p.state === 'crashed' ? '#8b8896' : '#1b2148';
      g.font = `600 34px ${SIGN}`;
      g.fillText(`${i + 1}  ${p.program.task}`, 36, y, 560);
      g.textAlign = 'right';
      g.fillStyle =
        p.state === 'fixed'
          ? '#1f8a5b'
          : p.state === 'crashed'
            ? '#c5372c'
            : '#a5a3ad';
      g.fillText(
        p.state === 'fixed' ? 'runs' : p.state === 'crashed' ? 'smoke' : 'open',
        764,
        y,
      );
      g.textAlign = 'left';
      g.fillStyle = '#d8d3c2';
      g.fillRect(36, y + 17, 728, 2);
    });
    if (last) {
      g.fillStyle = '#1d3f94';
      g.font = `600 32px ${SIGN}`;
      g.fillText(last, 36, 462, 728);
    }
    this.texture!.needsUpdate = true;
  }
}

export const startLabDebug = (ctx: MiniGameContext): Session =>
  onStage(() => new LabDebug(ctx));
