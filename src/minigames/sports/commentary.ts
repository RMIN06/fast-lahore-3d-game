// Who says what, and when. One man leads, the other answers; with both
// languages on they take turns ball by ball. What is urgent cuts in, what is
// old is dropped: nobody talks about a ball while the next one is on its way.

export type Tongue = 'en' | 'ur';
/** Both are invented: Edward speaks English, Zubair Urdu. */
export const NAMES: Record<Tongue, string> = { en: 'Edward', ur: 'Zubair' };
/** What the player wants to hear. */
export type Choice = 'both' | 'en' | 'ur' | 'off';
export const CHOICES: Record<Choice, string> = {
  both: 'English and Urdu',
  en: 'English',
  ur: 'Urdu',
  off: 'Off',
};

/** Whose recordings that needs, the one who begins first. */
export const tonguesOf = (choice: Choice): Tongue[] =>
  choice === 'both' ? ['ur', 'en'] : choice === 'off' ? [] : [choice];

/** Plays recordings; without them the words stand on the screen only. */
export interface Mouth {
  /** Seconds the recordings last together; undefined when there are none. */
  say(tongue: Tongue, ids: readonly string[]): number | undefined;
  /** Seconds one recording lasts; undefined when there is none, or not yet. */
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

/** When a line was last heard, by game: a new match goes on where the last one ended. */
const HEARD = new Map<object, Map<string, number>>();

export class Commentator<Slot extends string> {
  caption: Caption | undefined;
  private queue: Saying[] = [];
  /** Seconds until the present line is over. */
  private left = 0;
  private lead: Tongue = 'ur';
  /** When a line was last heard, counted in lines. */
  private readonly heard: Map<string, number>;

  constructor(
    private readonly lines: Record<Tongue, Record<Slot, readonly string[]>>,
    public choice: Choice,
    private readonly mouth: Mouth,
    private readonly random: () => number = Math.random,
    remember = false,
  ) {
    this.heard = (remember && HEARD.get(lines)) || new Map();
    if (remember) HEARD.set(lines, this.heard);
  }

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
   * lately waits until two thirds of the others have had their turn. While the voices
   * are still arriving, a line that can be heard already goes first. `within`: only a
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
        this.lines[tongue][slot].map((text, i) => ({
          id: `${slot}-${i}`,
          text,
        })),
      )
      .sort((a, b) => last(a.id) - last(b.id))
      .filter(
        ({ id, text }) =>
          how.within === undefined ||
          (this.mouth.length?.(tongue, id) ?? readFor(text)) <= how.within,
      );
    if (!lines.length) return false;
    const rested = Math.ceil(lines.length / 3);
    const here = lines.filter(
      ({ id }, i) =>
        (i < rested || !last(id)) &&
        this.mouth.length?.(tongue, id) !== undefined,
    );
    const turn = (here.length ? here : lines).slice(0, rested);
    const { id, text } = turn[Math.floor(this.random() * turn.length)]!;
    this.heard.set(`${tongue}:${id}`, Math.max(0, ...this.heard.values()) + 1);
    this.add({ tongue, text, ids: [id], answer }, how);
    return true;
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

  protected tongueOf(answer: boolean): Tongue | undefined {
    if (this.choice === 'off') return undefined;
    if (this.choice !== 'both') return this.choice;
    return answer ? (this.lead === 'en' ? 'ur' : 'en') : this.lead;
  }
  protected add(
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

/** The recorded voices: the choice in the menu, once there is more than one. */
export type Style = 'standard' | 'funky';
export const STYLES: Record<Style, string> = {
  standard: 'Standard',
  funky: 'Funky',
};
