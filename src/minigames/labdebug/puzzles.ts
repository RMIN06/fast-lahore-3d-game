import { z } from 'zod';
import debugJson from '../../../data/classroom/debug.json';
import { shuffled } from '../classroom/quiz-rules';
import { runPython } from './mini-python';
import type { Run } from './mini-python';

// Rules of the lab puzzle: five programs, each with one wrong line. Find the
// line, choose the repair, run it. What happens then is not written anywhere:
// the program runs (mini-python.ts). Pure logic, unit tested.

export const SETS = 6,
  COUNT = 5;
/** Programs that have to run. */
export const PASS = 3;
/** For all five (s), and what a click on a good line costs. */
export const SECONDS = 300,
  WRONG_LINE = 10;

const programSchema = z
  .strictObject({
    task: z.string().min(5).max(40),
    code: z.array(z.string().max(40)).min(2).max(7),
    /** The wrong line, from 1. */
    line: z.number().int().positive(),
    /** The right repair is the first one. */
    fixes: z.array(z.string().min(3).max(40)).length(3),
    want: z.array(z.string()).min(1).max(5),
    why: z.string().min(10).max(48),
    inputs: z.array(z.string()).optional(),
  })
  .refine((p) => p.line <= p.code.length, 'line is outside the program');
export const debugSchema = z.strictObject({
  version: z.literal(1),
  sets: z
    .array(
      z.strictObject({
        name: z.string().min(3),
        programs: z.array(programSchema).length(COUNT),
      }),
    )
    .length(SETS),
});
export type Program = z.infer<typeof programSchema>;
export type DebugSet = z.infer<typeof debugSchema>['sets'][number];

let sets: DebugSet[] | undefined;
export const debugSets = () => (sets ??= debugSchema.parse(debugJson).sets);

/** The program with another line in the place of the wrong one. */
export const withLine = (p: Program, text: string): string[] =>
  p.code.map((l, i) => (i === p.line - 1 ? text : l));

export const run = (p: Program, code: readonly string[] = p.code): Run =>
  runPython(code, p.inputs);

/** The program did what was asked, and nothing else. */
export const good = (p: Program, r: Run): boolean =>
  !r.error &&
  !r.endless &&
  r.out.length === p.want.length &&
  r.out.every((l, i) => l === p.want[i]);

export type State = 'open' | 'fixed' | 'crashed';

/** One program on the player's screen. */
export class Puzzle {
  /** What the terminal shows before anybody has touched it. */
  readonly before: Run;
  /** Repairs in the order in which they are offered. */
  readonly offers: string[];
  /** The wrong line has been found. */
  found = false;
  /** Lines that were clicked and are fine. */
  readonly fine = new Set<number>();
  picked: number | undefined;
  state: State = 'open';

  constructor(
    readonly program: Program,
    random: () => number,
  ) {
    this.before = run(program);
    this.offers = shuffled(program.fixes, random);
  }

  get right() {
    return this.offers.indexOf(this.program.fixes[0]!);
  }
  /** The lines as they stand on the screen now. */
  get code(): string[] {
    const { program, picked } = this;
    return picked === undefined
      ? program.code
      : withLine(program, this.offers[picked]!);
  }
  /** A click on a line, from 1. */
  touch(line: number): 'found' | 'fine' | undefined {
    if (this.found || line < 1 || line > this.program.code.length)
      return undefined;
    if (line === this.program.line) {
      this.found = true;
      return 'found';
    }
    if (this.fine.has(line)) return undefined;
    this.fine.add(line);
    return 'fine';
  }
  pick(offer: number): boolean {
    if (!this.found || this.state !== 'open' || offer === this.picked)
      return false;
    if (offer < 0 || offer >= this.offers.length) return false;
    this.picked = offer;
    return true;
  }
  /** Runs what stands there; undefined: nothing has been repaired yet. */
  go(): (Run & { good: boolean }) | undefined {
    if (this.picked === undefined || this.state !== 'open') return undefined;
    const r = run(this.program, this.code);
    const ok = good(this.program, r);
    this.state = ok ? 'fixed' : 'crashed';
    return { ...r, good: ok };
  }
}

export const starsOf = (fixed: number) =>
  [PASS, 4, COUNT].filter((n) => fixed >= n).length;

export const remark = (fixed: number) =>
  fixed === COUNT
    ? 'All five run. You may teach the next lab.'
    : fixed === 4
      ? 'Four run. Very good.'
      : fixed === PASS
        ? 'Three run. That is a pass.'
        : fixed
          ? 'The lab assistant will need new computers.'
          : 'Please do not touch my laptop.';
