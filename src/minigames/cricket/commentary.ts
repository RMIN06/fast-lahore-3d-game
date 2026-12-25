import type { ShotName } from './batting';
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

export class Commentary {
  caption: Caption | undefined;
  private queue: Saying[] = [];
  /** Seconds until the present line is over. */
  private left = 0;
  private lead: Tongue = 'ur';
  private readonly used = new Map<string, number>();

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
   * answer of the second man.
   */
  say(slot: Slot, how: { now?: boolean; fresh?: number } = {}) {
    const tongue = this.tongueOf(slot.endsWith('+'));
    if (!tongue) return;
    const list = LINES[tongue][slot];
    const key = `${tongue}:${slot}`;
    const last = this.used.get(key) ?? -1;
    // Never the same line twice in a row.
    let i = Math.floor(this.random() * list.length);
    if (i === last) i = (i + 1) % list.length;
    this.used.set(key, i);
    this.add(
      {
        tongue,
        text: list[i]!.text,
        ids: [`${slot}-${i}`],
        answer: slot.endsWith('+'),
      },
      how,
    );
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
    if (now) this.silence();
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
