import { fourSlots, sixSlots } from './commentary';
import type { Slot } from './commentary-lines';
import type { Cricket } from './game';
import { ballsLeft, inningsOver, needed, now } from './match';
import type { count, Match } from './match';
import { THEM } from './people';
import type { Done } from './play';

// What the commentators talk about before and after a ball. The words
// themselves and who says them: commentary.ts.

export class Announcer {
  /** Batters of theirs who were introduced. */
  readonly met = new Set<number>();

  constructor(private readonly g: Cricket) {}

  /** Before the ball: how the match stands, when nobody speaks. */
  before(m: Match) {
    const { talk } = this.g;
    talk.turn();
    talk.clear();
    const left = ballsLeft(m),
      n = needed(m);
    const { balls, freeHit, striker } = now(m);
    if (freeHit) return;
    if (left === 1) {
      talk.say('lastball', { fresh: 2 });
      if (n !== undefined) talk.need(n, 1);
    } else if (left === 6 && m.rules.overs > 1)
      talk.say('lastover', { fresh: 2 });
    else if (n !== undefined && left <= 5) talk.need(n, left);
    // Who comes on: a bowler of theirs with the over, a batter of theirs when he comes in.
    else if (this.g.named && this.g.batting && balls % 6 === 0)
      talk.say(`by-${this.g.bowlerNow.name}` as Slot, { fresh: 3 });
    else if (this.g.named && !this.g.batting && !this.met.has(striker)) {
      this.met.add(striker);
      talk.say(`in-${THEM[striker]!.name}` as Slot, { fresh: 3 });
    } else if (n !== undefined && balls % 6 === 4)
      talk.say(
        n <= 6
          ? 'near'
          : n / left > 1.6
            ? 'tight'
            : n / left < 0.8
              ? 'easy'
              : 'near',
      );
    // Else a word while he runs in, not before every ball.
    else if (balls % 2) talk.say('runup', { fresh: 2 });
  }
  /** What the ball before brought: two in a row are worth a word. */
  hitBefore: 4 | 6 | undefined;
  /** After the ball: what came of it, what was bowled, and the answer. */
  callBall(
    d: Done,
    real: ReturnType<typeof count>,
    kind: Slot,
    /** The pictures have said it already. */
    reviewed = false,
  ) {
    const { talk } = this.g;
    const m = this.g.match!;
    const { stroke } = d;
    if (reviewed) {
      if (real.out) talk.say('wicket+', { fresh: 4 });
    } else if (d.out && !real.out) talk.say('saved', { now: true });
    else if (real.out) {
      // Behind the bat it has words of its own, which never say "out".
      const behind = real.out === 'caught' && d.by === 'keeper';
      talk.say(behind ? 'caught-behind' : real.out, { now: true });
      talk.say('wicket+', { fresh: 7 });
    } else if (d.extra) talk.say(d.extra, { now: true });
    else if (real.boundary) {
      const four = real.boundary === 4;
      const again = this.hitBefore === real.boundary;
      if (stroke)
        talk.say(
          four
            ? fourSlots(stroke, again)
            : sixSlots(stroke, d.over ?? 8, again),
        );
      else talk.say(four ? 'four' : 'six');
      talk.say(four ? 'four+' : 'six+', { fresh: 6 });
    } else if (d.appeal?.kind === 'lbw' && !real.runs)
      talk.say('lbw-notout', { now: true });
    else if (this.g.live.close) talk.say('home');
    else if (real.runs)
      talk.say(real.runs === 1 ? 'one' : real.runs === 2 ? 'two' : 'three');
    else {
      // A good one has its name; a quiet ball needs few words, or none.
      const missed = stroke?.grade === 'miss';
      const turn = this.g.balls % 3;
      if (missed) talk.say('beaten', { now: true });
      if (missed || turn === 0) talk.say(kind, { fresh: 3 });
      else if (turn === 1) talk.say('dot');
      else talk.say('dot+', { fresh: 2.6 });
    }
    this.hitBefore = real.boundary;
    const { balls } = now(m);
    if (balls % 6 === 0 && balls && !inningsOver(m))
      talk.say('over', { fresh: 5 });
  }
}
