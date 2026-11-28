import type {
  MiniGameContext,
  MiniGameHud,
  MiniGameResult,
  Session,
} from './types';
import {
  answer,
  newHunt,
  newRounds,
  pickQuestions,
  search,
  tickHunt,
  tickRounds,
} from './rounds';
import type { Hunt, Question, Rounds } from './rounds';

// Question games (class quiz, CS lab debugging puzzle) and the library book
// hunt. No world objects: they use the room you are in and the HUD.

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

export class QuestionGame implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = false;
  private rounds: Rounds;
  private done?: MiniGameResult;

  constructor(
    private ctx: MiniGameContext,
    bank: Question[],
    count: number,
    perQuestion: number,
    private noun: string,
  ) {
    this.rounds = newRounds(
      pickQuestions(bank, count, ctx.random),
      perQuestion,
    );
  }

  update(dt: number) {
    if (this.done) return;
    const r = this.rounds;
    CHOICES.forEach((c, i) => {
      if (this.ctx.input.consume(c)) answer(r, i);
    });
    tickRounds(r, dt);
    if (r.over)
      this.done = {
        summary: `${r.correct} of ${r.questions.length} ${this.noun} right`,
        score: { correct: r.correct, total: r.questions.length },
      };
  }

  /** The HUD's numbered buttons answer too. */
  choose(index: number) {
    answer(this.rounds, index);
  }

  hud(): MiniGameHud {
    const r = this.rounds;
    const q = r.questions[Math.min(r.index, r.questions.length - 1)];
    return {
      score: `${r.correct} / ${r.questions.length}`,
      status: `${r.over ? 'Done' : `Question ${r.index + 1} of ${r.questions.length} · ${Math.ceil(r.clock)} s`}${r.feedback ? ` · ${r.feedback}` : ''}`,
      help: '1–9 or click to answer · Esc exit',
      ...(q && !r.over
        ? {
            question: {
              text: q.code ? `${q.code}\n\n${q.text}` : q.text,
              options: q.options,
            },
          }
        : {}),
    };
  }

  result() {
    return this.done;
  }

  dispose() {}
}

export class BookHunt implements Session {
  readonly freeMovement = true;
  readonly ownsCamera = false;
  private hunt: Hunt;
  private message = '';
  private done?: MiniGameResult;

  constructor(
    private ctx: MiniGameContext,
    books: number,
    seconds: number,
  ) {
    this.hunt = newHunt(ctx.shelves, books, seconds, ctx.random);
  }

  update(dt: number) {
    if (this.done) return;
    const h = this.hunt;
    tickHunt(h, dt);
    if (this.ctx.input.consume('interact')) {
      const f = this.ctx.focus();
      if (f?.kind === 'shelf' && f.code) {
        const r = search(h, f.code);
        this.message =
          r === 'found'
            ? `Found it on shelf ${f.code}!`
            : `Not on shelf ${f.code} (−5 s)`;
      } else this.message = 'Search a shelf: face it and press E';
    }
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

  hud(): MiniGameHud {
    const h = this.hunt;
    const t = h.targets[h.found];
    return {
      score: `${h.found} / ${h.targets.length} books`,
      status: `${Math.ceil(h.clock)} s · ${t ? `Find ${t.call} (shelf ${t.shelf})` : 'All found'}${this.message ? ` · ${this.message}` : ''}`,
      help: 'Walk the shelves · E to search the one you face · Esc exit',
    };
  }

  result() {
    return this.done;
  }

  dispose() {}
}
