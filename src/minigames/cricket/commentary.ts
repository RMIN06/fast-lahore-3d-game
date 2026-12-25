import type { ShotName, Stroke } from './batting';
import { canSay, LINES, NAMES, needText } from './commentary-lines';
import type { Slot, Tongue } from './commentary-lines';

// Who says what, and when. One man leads, the other answers; with both
// languages on they take turns ball by ball. What is urgent cuts in, what is
// old is dropped: nobody talks about a ball while the next one is on its way.

/** What the player wants to hear. */
export type Choice = 'both' | 'en' | 'ur' | 'off';
export const CHOICES: Record<Choice, string> = {
  both: 'English and Urdu',
  en: 'English',
  ur: 'Urdu',
  off: 'Off',
};

/** Plays recordings; without them the words stand on the screen only. */
export interface Mouth {
  /** Seconds the recordings last together; undefined when there are none. */
  say(tongue: Tongue, ids: readonly string[]): number | undefined;
  /** Seconds one recording lasts; undefined when there is none. */
  length?(tongue: Tongue, id: string): number | undefined;
  hush(): void;
}
export interface Caption {
  who: string;
  text: string;
  tongue: Tongue;
}
interface Saying {
  tongue: Tongue;
  text: string;
  ids: string[];
  /** The second man: he lets the first one finish and the crowd have a moment. */
  answer?: boolean;
  /** Seconds after which nobody wants to hear it any more. */
  fresh: number;
}

/** Reading time of a line without a voice (s). */
const readFor = (text: string) => 0.9 + text.length * 0.052;
/** A breath between two lines (s). */
const BREATH = 0.05;
const MOMENT = 0.6;
/** This much of a line is still heard out when something urgent comes (s). */
const LAST_WORD = 0.35;

export class Commentary {
  caption: Caption | undefined;
  private queue: Saying[] = [];
  /** Seconds until the present line is over. */
  private left = 0;
  private lead: Tongue = 'ur';
  private count = 0;
  /** When a line was last heard, counted in lines. */
  private readonly heard = new Map<string, number>();

  constructor(
    public choice: Choice,
    private readonly mouth: Mouth,
    private readonly random: () => number = Math.random,
  ) {}

  /** The next ball: with both on, the other one leads. */
  turn() {
    this.lead = this.lead === 'en' ? 'ur' : 'en';
  }
  /** Somebody speaks or is about to. */
  get busy() {
    return this.left > 0 || this.queue.length > 0;
  }

  /**
   * Says a line of this slot. `now` cuts in; a slot that ends in `+` is the
   * answer of the second man. Of several slots any line will do. What was heard
   * lately waits until most of the others have had their turn. `within`: only a
   * line that is over after so many seconds. False when there was none.
   */
  say(
    slots: Slot | readonly Slot[],
    how: { now?: boolean; fresh?: number; within?: number } = {},
  ): boolean {
    const all = typeof slots === 'string' ? [slots] : slots;
    const answer = all[0]!.endsWith('+');
    const tongue = this.tongueOf(answer);
    if (!tongue) return false;
    const last = (id: string) => this.heard.get(`${tongue}:${id}`) ?? 0;
    const lines = all
      .flatMap((slot) =>
        LINES[tongue][slot].map((text, i) => ({ id: `${slot}-${i}`, text })),
      )
      .sort((a, b) => last(a.id) - last(b.id))
      .filter(
        ({ id, text }) =>
          how.within === undefined ||
          (this.mouth.length?.(tongue, id) ?? readFor(text)) <= how.within,
      );
    if (!lines.length) return false;
    const rested = Math.ceil(lines.length / 2);
    const { id, text } = lines[Math.floor(this.random() * rested)]!;
    this.heard.set(`${tongue}:${id}`, (this.count += 1));
    this.add({ tongue, text, ids: [id], answer }, how);
    return true;
  }
  /** "7 needed from 5 balls." */
  need(runs: number, balls: number) {
    const tongue = this.tongueOf(false);
    if (!tongue || runs < 1 || balls < 1) return;
    const ids = canSay(runs, balls) ? [`need-${runs}-${balls}`] : [];
    this.add(
      { tongue, text: needText[tongue](runs, balls), ids },
      { fresh: 3 },
    );
  }
  /** Only what is being said now is finished. */
  clear() {
    this.queue.length = 0;
  }
  silence() {
    this.clear();
    this.left = 0;
    this.caption = undefined;
    this.mouth.hush();
  }
  choose(choice: Choice) {
    this.choice = choice;
    this.silence();
  }

  update(dt: number) {
    this.left -= dt;
    for (const s of this.queue) s.fresh -= dt;
    if (this.left > 0) return;
    this.queue = this.queue.filter((s) => s.fresh > 0);
    if (this.queue[0]?.answer && this.left > -MOMENT) return;
    const next = this.queue.shift();
    if (!next) {
      if (this.left < -0.7) this.caption = undefined;
      return;
    }
    const { tongue, text, ids } = next;
    const heard = ids.length ? this.mouth.say(tongue, ids) : undefined;
    this.left = (heard ?? readFor(text)) + BREATH;
    this.caption = { who: NAMES[tongue], text, tongue };
  }

  private tongueOf(answer: boolean): Tongue | undefined {
    if (this.choice === 'off') return undefined;
    if (this.choice !== 'both') return this.choice;
    return answer ? (this.lead === 'en' ? 'ur' : 'en') : this.lead;
  }
  private add(
    s: Omit<Saying, 'fresh'>,
    { now = false, fresh = 2.4 }: { now?: boolean; fresh?: number },
  ) {
    if (now) {
      if (this.left > LAST_WORD) this.silence();
      else this.clear();
    }
    this.queue.push({ ...s, fresh });
  }
}

/** The word for a shot that comes with the hit. */
export const shotSlot = (shot: ShotName, up: number): Slot => {
  if (shot === 'block') return 'block';
  if (up > 0.3) return 'high';
  if (shot === 'cut' || shot === 'late cut') return 'cut';
  if (shot === 'pull' || shot === 'sweep' || shot === 'glance') return shot;
  return 'drive';
};

const DEG = Math.PI / 180;
/** Metres over the rope: from here a six is a huge one, below a near thing. */
export const HUGE = 15,
  JUST = 9.5;

/** The words for a six: how far, where to, and whether the last ball was one too. */
export function sixSlots(
  { angle }: Pick<Stroke, 'angle'>,
  over: number,
  again: boolean,
): readonly Slot[] {
  if (over > HUGE) return ['six-huge'];
  if (again) return ['six-again'];
  if (over < JUST) return ['six-just'];
  const deg = angle / DEG;
  return [deg > 10 ? 'six-off' : deg < -10 ? 'six-leg' : 'six-straight', 'six'];
}
/** The words for a four, by the shot. */
export function fourSlots(
  { grade, shot }: Pick<Stroke, 'grade' | 'shot'>,
  again: boolean,
): readonly Slot[] {
  if (grade === 'edge') return ['four-lucky'];
  if (again) return ['four-again', 'four'];
  const kind = shotSlot(shot, 0);
  if (kind === 'cut') return ['four-cut', 'four'];
  if (kind === 'drive') return ['four-drive', 'four'];
  return ['four-pull', 'four'];
}
