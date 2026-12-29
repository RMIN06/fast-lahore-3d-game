import type {
  MiniGameContext,
  MiniGameHud,
  MiniGameResult,
  Session,
} from './types';
import {
  MISS_PENALTY,
  answer,
  foundByFriend,
  missedByFriend,
  newHunt,
  newRounds,
  pickQuestions,
  search,
  shareHunt,
  tickHunt,
  tickRounds,
} from './rounds';
import type {
  Answered,
  Hunt,
  HuntNews,
  HuntView,
  Question,
  Rounds,
  RoundsView,
} from './rounds';

// Question games (class quiz, CS lab debugging puzzle) and the library book
// hunt. The rules and the HUD are here; the room around them comes a moment later
// (classroom/class-quiz.ts, classroom/lab-class.ts, bookhunt/shelves.ts).

const CHOICES = [
  'choice1',
  'choice2',
  'choice3',
  'choice4',
  'choice5',
  'choice6',
  'choice7',
  'choice8',
  'choice9',
] as const;

/** Where the code of a room comes from; it is fetched when the game starts. */
export type Scene<View, Rules = Rounds> = () => Promise<
  (ctx: MiniGameContext, rules: Rules) => View
>;

/**
 * Fetches the room and starts it, unless the game is already over by then.
 * Without it (no net, no board in this room) the game still works.
 */
function bring<View, Rules>(
  scene: Scene<View, Rules> | undefined,
  ctx: MiniGameContext,
  rules: Rules,
  wanted: () => boolean,
  here: (view: View) => void,
) {
  scene?.()
    .then((start) => {
      if (wanted()) here(start(ctx, rules));
    })
    .catch((error: unknown) =>
      console.warn('The room of a game could not be shown:', error),
    );
}

export class QuestionGame implements Session {
  readonly freeMovement = false;
  private rounds: Rounds;
  private done?: MiniGameResult;
  private view: RoundsView | undefined;
  private news: Answered | undefined;
  private gone = false;
  /** Seconds until the room closes after the last answer. */
  private ending: number | undefined;

  constructor(
    private ctx: MiniGameContext,
    bank: Question[],
    count: number,
    perQuestion: number,
    private noun: string,
    scene?: Scene<RoundsView>,
    /** The code can be read in the room itself. */
    private readonly codeInRoom = false,
  ) {
    this.rounds = newRounds(
      pickQuestions(bank, count, ctx.random),
      perQuestion,
    );
    bring(
      scene,
      ctx,
      this.rounds,
      () => !this.gone,
      (view) => (this.view = view),
    );
  }

  /** The player stands where they are until there is a chair for them. */
  get ownsCamera() {
    return this.view !== undefined;
  }

  update(dt: number) {
    if (this.done) return;
    const r = this.rounds;
    CHOICES.forEach((c, i) => {
      if (this.ctx.input.consume(c)) this.choose(i);
    });
    const { index } = r;
    tickRounds(r, dt);
    if (r.index !== index)
      this.news = {
        question: r.questions[index]!,
        option: undefined,
        right: false,
      };
    this.view?.update(dt, r, this.news);
    this.news = undefined;
    if (!r.over) return;
    this.ending = (this.ending ?? this.view?.ending ?? 0) - dt;
    if (this.ending <= 0)
      this.done = {
        summary: `${r.correct} of ${r.questions.length} ${this.noun} right`,
        score: { correct: r.correct, total: r.questions.length },
      };
  }

  /** The HUD's numbered buttons answer too. */
  choose(index: number) {
    const r = this.rounds;
    const question = r.questions[r.index],
      before = r.index;
    answer(r, index);
    if (question && r.index !== before)
      this.news = {
        question,
        option: index,
        right: index === question.answer,
      };
  }

  hud(): MiniGameHud {
    const r = this.rounds;
    const q = r.over ? undefined : r.questions[r.index];
    const question = q && {
      text:
        q.code && !(this.view && this.codeInRoom)
          ? `${q.code}\n\n${q.text}`
          : q.text,
      options: q.options,
    };
    const talk = this.view?.talk;
    return {
      score: `${r.correct} / ${r.questions.length}`,
      status: `${r.over ? 'Done' : `Question ${r.index + 1} of ${r.questions.length} · ${Math.ceil(r.clock)} s`}${r.feedback ? ` · ${r.feedback}` : ''}`,
      help: '1–9 or click to answer · Esc exit',
      ...(question ? { question } : {}),
      classroom: {
        chips: [
          { label: 'Right', value: `${r.correct}` },
          {
            label: 'Question',
            value: `${Math.min(r.index + 1, r.questions.length)} of ${r.questions.length}`,
          },
        ],
        clock: q
          ? { left: r.clock, total: r.perQuestion, label: 'seconds' }
          : undefined,
        meters: [],
        captions: talk?.shown ?? [],
        toast: talk?.toast,
        question: question && {
          ...question,
          left: r.clock / r.perQuestion,
          slim: true,
          // Without a teacher the reason stands below the next question.
          note: this.view ? undefined : r.feedback,
        },
        keys: [],
        state: [r.over ? 'end' : 'ask', r.index, r.correct].join('|'),
      },
    };
  }

  result() {
    return this.done;
  }

  dispose() {
    this.gone = true;
    this.view?.dispose();
    this.view = undefined;
  }
}

/** More books for each friend who helps, and from here on the facts are wrong shelves. */
const MORE_BOOKS = 3,
  MISSES = 100;

export class BookHunt implements Session {
  readonly freeMovement = true;
  readonly ownsCamera = false;
  private hunt: Hunt;
  private readonly seconds: number;
  private view: HuntView | undefined;
  private gone = false;
  private message = '';
  /** The call numbers as all friends have them, and what you did for the others. */
  private readonly list: readonly string[];
  private readonly facts: number[] = [];
  private done?: MiniGameResult;

  /** The book that is wanted now, and the time that is left. */
  get wanted(): { call: string; shelf: string; left: number } | undefined {
    const t = this.hunt.targets[this.hunt.found];
    return t && !this.done ? { ...t, left: this.hunt.clock } : undefined;
  }

  constructor(
    private ctx: MiniGameContext,
    books: number,
    seconds: number,
    scene?: Scene<HuntView, Hunt>,
  ) {
    const { count, index } = ctx.friends ?? { count: 1, index: 0 };
    this.hunt = newHunt(
      ctx.shelves,
      books + (count - 1) * MORE_BOOKS,
      seconds,
      ctx.random,
    );
    this.list = this.hunt.targets.map((t) => t.call);
    shareHunt(this.hunt, index, count);
    this.seconds = seconds;
    bring(
      scene,
      ctx,
      this.hunt,
      () => !this.gone,
      (view) => (this.view = view),
    );
  }

  update(dt: number) {
    if (this.done) return;
    const h = this.hunt;
    tickHunt(h, dt);
    let news: HuntNews | undefined;
    const f = this.ctx.focus();
    if (this.ctx.input.consume('interact')) {
      if (f?.kind === 'shelf' && f.code) {
        const wanted = h.targets[h.found]?.call ?? '';
        const r = search(h, f.code);
        if (r === 'found') this.facts.push(this.list.indexOf(wanted));
        if (r === 'wrong') this.facts.push(MISSES + h.misses);
        news = { shelf: f.code, found: r === 'found' };
        this.message =
          r === 'found'
            ? `Found it on shelf ${f.code}!`
            : `Not on shelf ${f.code} (−5 s)`;
      } else this.message = 'Search a shelf: face it and press E';
    }
    this.view?.update(dt, h, f?.kind === 'shelf' ? f.code : undefined, news);
    if (h.over)
      this.done = {
        summary:
          h.found === h.targets.length
            ? `Found all ${h.found} books with ${Math.floor(h.clock)} s to spare`
            : `Found ${h.found} of ${h.targets.length} books`,
        score: {
          found: h.found,
          total: h.targets.length,
          secondsLeft: Math.floor(h.clock),
          misses: h.misses,
        },
      };
  }

  forFriends() {
    return this.facts;
  }
  fromFriend(fact: number, name: string) {
    const h = this.hunt;
    if (fact >= MISSES) {
      missedByFriend(h);
      this.message = `${name} was at a wrong shelf (−${MISS_PENALTY} s for all)`;
    } else if (foundByFriend(h, this.list[fact] ?? ''))
      this.message = `${name} found ${this.list[fact]}`;
    return true;
  }

  hud(): MiniGameHud {
    const h = this.hunt;
    const t = h.targets[h.found];
    return {
      score: `${h.found} / ${h.targets.length} books`,
      status: `${Math.ceil(h.clock)} s · ${t ? `Find ${t.call} (shelf ${t.shelf})` : 'All found'}${this.message ? ` · ${this.message}` : ''}`,
      help: 'Walk the shelves · E to search the one you face · Esc exit',
      ...(this.view
        ? {
            classroom: {
              chips: [
                { label: 'Books', value: `${h.found} of ${h.targets.length}` },
                { label: 'Number', value: t?.call ?? '✓', hot: true },
                { label: 'Shelf', value: t?.shelf ?? '✓', hot: true },
              ],
              clock: { left: h.clock, total: this.seconds, label: 'seconds' },
              meters: [],
              captions: this.view.talk.shown,
              toast: this.view.talk.toast,
              keys: [{ key: 'E', label: 'take the book' }],
              state: ['hunt', h.found, h.misses].join('|'),
            },
          }
        : {}),
    };
  }

  result() {
    return this.done;
  }

  dispose() {
    this.gone = true;
    this.view?.dispose();
    this.view = undefined;
  }
}
