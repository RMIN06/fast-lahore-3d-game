import { Commentator } from '../sports/commentary';
import type { Choice, Mouth, Tongue } from '../sports/commentary';
import words from './commentary-words.json';
import type { FutsalEvent, SaveKind } from './events';
import type { Team } from './rules';

// What the two commentators say about futsal: they hear the events of the match
// and remember what they need for the right words. A shot and what comes of it
// cut in; everything small is said only after a breath of silence. Who speaks
// and when: sports/commentary.ts. The lines are written in
// scripts/commentary/futsal-en.json and futsal-ur.json, and
// scripts/commentary-lines.mjs makes the words from them.

/** When something is said; a slot that ends in `+` is the answer. */
export type Slot = keyof typeof words.en;
export const LINES: Record<Tongue, Record<Slot, readonly string[]>> = words;

/** From here on a shot comes from far away (m). */
export const LONG = 10.5;
/** Passes of one side until somebody says a word about them. */
const PASSES = 3;
/** Nobody has said anything for so long (s). */
const QUIET = 9;
/** A breath before something small (s). */
const BREATHER = 0.7;
/** After so long without a break the second man keeps quiet (s). */
const ENOUGH = 8;
/** Then these pass without a word too: nothing has been decided yet. */
const CAN_WAIT: ReadonlySet<Slot> = new Set<Slot>([
  'shoot',
  'long-shot',
  'save-catch',
  'foul',
  'corner',
]);
/** Seconds until the same small thing is worth a word again. */
const EVERY: Partial<Record<Slot, number>> = {
  build: 6,
  attack: 8,
  tackle: 6,
  slide: 3,
  feint: 5,
  block: 4,
  'kick-in': 14,
};
/** The second man answers a save or a miss this often at most (s). */
const ANSWERS = 10;

const SAVES: Record<SaveKind, Slot> = {
  catch: 'save-catch',
  legs: 'save-feet',
  parry: 'save-dive',
  punch: 'save-dive',
};

type Goal = Extract<FutsalEvent, { type: 'goal' }>;
/** The words for a goal: `late` in the last seconds, `last` who scored before. */
export function goalSlot(
  e: Pick<Goal, 'team' | 'own' | 'how' | 'metres' | 'score'>,
  late: boolean,
  last: Team | undefined,
): Slot {
  if (late) return 'goal-late';
  if ((e.metres ?? 0) >= LONG) return 'goal-long';
  if (e.how === 'header' || e.how === 'volley') return 'goal-header-or-volley';
  if (e.score[0] === e.score[1]) return 'goal-equal';
  if (e.own) return 'goal-own';
  if (e.team === 1) return 'goal-them';
  return last === 0 ? 'goal-us-again' : 'goal-us';
}

export class Commentary extends Commentator<Slot> {
  /** Seconds since the beginning, and since somebody last spoke. */
  private time = 0;
  private still = 0;
  /** They have been speaking without a break for so long. */
  private talking = 0;
  /** When something small was last said. */
  private readonly at = new Map<Slot, number>();
  private answered = -Infinity;
  /** The leader has said something since they last changed. */
  private spoke = false;
  // The match so far.
  private half = 0;
  private late = false;
  private hurried = false;
  private last: Team | undefined;
  private side: Team | undefined;
  private passes = 0;

  constructor(
    choice: Choice,
    mouth: Mouth,
    random?: () => number,
    remember?: boolean,
  ) {
    super(LINES, choice, mouth, random, remember);
  }

  /** A new match. */
  begin() {
    this.silence();
    this.half = this.passes = 0;
    this.late = this.hurried = false;
    this.last = this.side = undefined;
  }

  override say(
    slots: Slot | readonly Slot[],
    how: { now?: boolean; fresh?: number; within?: number } = {},
  ): boolean {
    const first = typeof slots === 'string' ? slots : slots[0]!;
    if (this.talking > ENOUGH && CAN_WAIT.has(first)) return false;
    const said = super.say(slots, how);
    if (said && !first.endsWith('+')) this.spoke = true;
    return said;
  }

  /**
   * `playing`: the ball is in play. `run`: somebody runs free and is in front
   * of the goal after so many seconds; 0 when nobody does.
   */
  override update(dt: number, playing = false, run = 0) {
    super.update(dt);
    this.time += dt;
    this.still = this.busy ? 0 : this.still + dt;
    this.talking = this.busy ? this.talking + dt : 0;
    if (!playing || this.busy) return;
    if (run > 0) this.small('attack', { within: run, fresh: 0.3 });
    if (this.still > QUIET) this.small('quiet');
  }

  /** Only when nobody speaks, and not again and again. */
  private small(slot: Slot, how: { fresh?: number; within?: number } = {}) {
    if (this.busy || this.still < BREATHER) return false;
    const { time, at } = this;
    if (time - (at.get(slot) ?? -Infinity) < (EVERY[slot] ?? 0)) return false;
    const said = this.say(slot, { fresh: 0.5, ...how });
    if (said) at.set(slot, time);
    return said;
  }
  private answer(slot: Slot) {
    if (this.time - this.answered < ANSWERS || this.talking > ENOUGH) return;
    this.answered = this.time;
    this.say(slot, { fresh: 4 });
  }
  /** The other one leads from here on. */
  private swap() {
    if (this.spoke) this.turn();
    this.spoke = false;
  }
  private has(team: Team | undefined) {
    if (this.side !== team) this.passes = 0;
    this.side = team;
  }

  hear(e: FutsalEvent) {
    switch (e.type) {
      case 'walkin':
        this.begin();
        this.say('welcome', { now: true });
        this.say('welcome+', { fresh: 7 });
        return;
      case 'kickoff':
        this.swap();
        this.has(undefined);
        if (e.half === this.half) return;
        this.half = e.half;
        this.late = this.hurried = false;
        if (e.half === 1) this.say('kickoff', { now: true });
        else if (e.half === 2) this.say('second-half', { fresh: 4.5 });
        return;
      case 'pass':
        this.has(e.by.team);
        this.passes += 1;
        if (this.passes >= PASSES && this.small('build')) this.passes = 0;
        return;
      case 'control':
        return this.has(e.by.team);
      case 'shot':
        this.has(undefined);
        this.say(e.metres >= LONG ? 'long-shot' : 'shoot', {
          now: true,
          fresh: 0.3,
        });
        return;
      case 'save':
        this.say(SAVES[e.how], { now: true });
        if (e.how !== 'catch') this.answer('save+');
        return this.swap();
      case 'miss':
        this.say(e.way, { now: true });
        this.answer('miss+');
        return this.swap();
      case 'block': {
        // Right after the word for the shot.
        const { time, at } = this;
        if (time - (at.get('block') ?? -Infinity) < EVERY.block!) return;
        if (this.say('block', { fresh: 1.6 })) at.set('block', time);
        return;
      }
      case 'tackle':
        this.has(e.by.team);
        this.small(e.slide ? 'slide' : 'tackle');
        return;
      case 'feint':
        if (e.past) this.small('feint');
        return;
      case 'foul':
        this.say('foul', { fresh: 2 });
        return;
      case 'restart':
        this.has(undefined);
        this.swap();
        if (e.kind === 'corner') this.say('corner', { fresh: 2 });
        else if (e.kind === 'kickin') this.small('kick-in');
        return;
      case 'four-seconds':
        this.say('four-seconds', { fresh: 2 });
        return;
      case 'last-seconds':
        this.late = this.half > 1;
        // It comes every second: the first quiet one is taken.
        if (!this.hurried) this.hurried = this.small('last-seconds');
        return;
      case 'goal':
        this.has(undefined);
        this.say(goalSlot(e, this.late, this.last), { now: true });
        this.last = e.team;
        // Nobody makes fun of an own goal.
        if (e.own) return;
        this.answered = this.time;
        this.say('goal+', { fresh: 7 });
        return;
      case 'halftime':
        this.say('half-time', { now: true });
        this.say('half-time+', { fresh: 6 });
        return;
      case 'golden-goal':
        this.say('golden', { now: true });
        return;
      case 'full-time':
        // It goes on with penalties: they have their own words.
        if (e.shootout) return this.clear();
        return this.end(e.score);
      case 'missed-tackle':
        return;
    }
  }

  /** `now` false: what is being said is finished first. */
  end([us, them]: readonly [number, number], now = true) {
    this.say(us > them ? 'won' : us < them ? 'lost' : 'draw', {
      now,
      fresh: 5,
    });
    this.say('end+', { fresh: 8 });
  }

  // ---- penalties

  /** The next kick; `last`: it can decide everything. */
  spot(last: boolean, fresh: number) {
    this.swap();
    this.say(last ? 'pen-last' : 'pen-ready', { fresh });
  }
  penalty(e: FutsalEvent) {
    if (e.type === 'goal') this.say('pen-goal', { now: true });
    else if (e.type === 'save') this.say('pen-saved', { now: true });
    else if (e.type === 'miss') this.say('pen-missed', { now: true });
  }
}
