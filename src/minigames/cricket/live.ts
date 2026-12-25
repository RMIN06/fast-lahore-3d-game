import type { Commentary } from './commentary';
import type { Slot } from './commentary-lines';
import type { News } from './play';

// The call while the ball is live: up it goes, will he get there, the throw
// comes in. Every line is said once for a ball, and only if it is over before
// the answer is known; the answer itself comes from the game.

const WORDS: Record<News['kind'], readonly Slot[]> = {
  catch: ['under'],
  over: ['air'],
  up: ['air'],
  chase: ['chase'],
  throw: ['throw'],
};
/** The last syllable may still be on its way when it is decided (s). */
const OVERLAP = 0.25;

export class LiveCall {
  private readonly told = new Set<Slot>();

  constructor(private readonly talk: Commentary) {}

  /** The next ball. */
  begin() {
    this.told.clear();
  }
  follow(news: News | undefined) {
    if (!news || this.talk.busy) return;
    // Somebody runs under a ball that will go over him: they hope all the same.
    const hope = news.near && news.kind !== 'catch' && !this.told.has('air');
    const slots = hope ? (['under', 'air'] as const) : WORDS[news.kind];
    const slot = slots.find((s) => !this.told.has(s));
    if (!slot) return;
    this.told.add(slot);
    this.talk.say(slot, { within: news.left + OVERLAP, fresh: 0.3 });
  }
  /** A high one has come down on the grass. */
  landed() {
    if (
      this.told.has('safe') ||
      !(this.told.has('under') || this.told.has('air'))
    )
      return;
    this.told.add('safe');
    this.talk.say('safe', { fresh: 0.5 });
  }
  /** A throw was close, and he was in. */
  get close() {
    return this.told.has('throw');
  }
}
