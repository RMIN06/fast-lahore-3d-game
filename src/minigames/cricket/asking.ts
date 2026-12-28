import { SIGNAL_OUT } from '../sports/motion';
import type { Slot } from './commentary-lines';
import type { Cricket } from './game';
import type { Side } from './match';
import type { Play } from './play';
import { ASK, asks, decide, judge, lose, reviews, umpire } from './review';
import type { Appeal, ReviewResult } from './review';
import { ReviewAsk, ReviewShow } from './review-show';
import type { Part } from './review-show';

// From an appeal to the last word: the umpire decides, the side that lost may
// ask, the pictures are shown, and only then the ball is counted, once. What is
// true: review.ts; how it looks: review-show.ts.

/** The umpire thinks before he answers (s). */
const THINKS = 1;
/** The computer's side asks: long enough to read it (s). */
const THEY = 1.3;
/** Your batter or bowler makes the sign (s). */
const SIGNS = 0.7;

/** `wait`: a friend may ask, on his own computer. */
type Step = 'none' | 'think' | 'ask' | 'wait' | 'sign' | 'show';
/** So much longer his word may take (s). */
const LINE = 2;

export class Asking {
  step: Step = 'none';
  /** Reviews left in this innings. */
  readonly left: Record<Side, number> = { you: 0, them: 0 };
  /** What the umpire said. */
  onField = false;
  private wait = 0;
  /** What their side saw and how bold it is; drawn before anybody asks. */
  private eye = 0;
  private nerve = 0;
  private who: Side = 'you';
  private old!: Play;
  private appeal!: Appeal;
  private result: ReviewResult | undefined;
  private part: Part = 'over';
  private ask: ReviewAsk | undefined;
  private show: ReviewShow | undefined;

  constructor(private readonly g: Cricket) {}

  innings(overs: number) {
    this.left.you = this.left.them = reviews(overs);
  }

  /** They ask the umpire about this ball. */
  open(play: Play, appeal: Appeal) {
    const random = () => this.g.chance();
    this.old = play;
    this.appeal = appeal;
    this.result = undefined;
    this.onField = umpire(appeal, play.plan, random() * 2 - 1);
    this.eye = random() * 2 - 1;
    this.nerve = random();
    this.step = 'think';
    this.wait = THINKS;
    this.g.phase = 'appeal';
  }

  /** While the umpire or a player thinks. A click goes on at once. */
  update(dt: number) {
    const click = this.g.skips();
    this.wait -= dt;
    if (this.step === 'ask') {
      if (this.g.ctx.input.consume('interact')) {
        this.ask!.open(this.onField, undefined, 'You ask for a review');
        this.g.says(true);
        this.sign(SIGNS);
      } else if (!this.ask!.update(dt) || click) {
        this.g.says(false);
        this.settle();
      }
    } else if (this.step === 'wait') {
      const asked = this.g.asked();
      if (asked) this.others(SIGNS);
      else if (asked === false || this.wait < 0) this.settle();
    } else if (this.wait < 0 || click)
      if (this.step === 'think') this.decides();
      else this.starts();
  }
  private decides() {
    const { g, appeal, onField, old } = this;
    if (onField) g.bodies.umpire.play(SIGNAL_OUT);
    const bats: Side = g.weBat ? 'you' : 'them';
    // Whoever lost the decision may ask.
    this.who = onField ? bats : bats === 'you' ? 'them' : 'you';
    const left = this.left[this.who];
    const asker = g.asker(this.who, onField);
    if (asker === 'nobody') return this.settle();
    if (asker === 'friend') {
      if (left <= 0) return this.settle();
      this.step = 'wait';
      this.wait = ASK + LINE;
      return;
    }
    if (asker === 'you') {
      if (left <= 0) {
        g.says(false);
        return this.settle();
      }
      this.step = 'ask';
      g.ctx.input.consume('interact');
      this.ask ??= new ReviewAsk();
      this.ask.open(onField, left);
      return;
    }
    if (!asks(appeal, old.plan, onField, left, this.nerve, this.eye))
      return this.settle();
    this.others(THEY);
  }
  private others(seconds: number) {
    const { g } = this;
    this.ask ??= new ReviewAsk();
    this.ask.open(
      this.onField,
      undefined,
      `${g.askerName(this.onField)} for a review`,
    );
    this.sign(seconds);
  }
  private sign(seconds: number) {
    this.step = 'sign';
    this.wait = seconds;
    this.g.bodies.asks(this.onField);
    this.g.bodies.screens();
    this.g.talk.say('review-ask', { now: true });
  }
  private starts() {
    const { g, old, appeal } = this;
    this.ask?.close();
    const r = (this.result = judge(appeal, old.plan, this.onField));
    this.left[this.who] = lose(this.left[this.who], r);
    this.step = 'show';
    this.part = 'edge';
    g.rewind('review', 0);
    this.show ??= new ReviewShow({
      stage: g.stage,
      ground: g.ground,
      umpire: g.bodies.umpire,
      hide: g.loose,
      onSign: ({ out }) => {
        if (out) g.bodies.umpire.play(SIGNAL_OUT);
      },
    });
    this.show.start(old, r, this.left[this.who]);
  }

  // ------------------------------------------------------------- the pictures

  /** The moment of the ball that is to be seen. */
  get time() {
    return this.show!.time;
  }
  /** Seconds that pass for the people in `dt`. */
  slow(dt: number) {
    const show = this.show!;
    // At the end the ball lies still, but the umpire lifts his arm.
    return show.part === 'verdict' ? dt : dt * show.slow;
  }
  /** After everything is drawn. */
  film(dt: number) {
    const show = this.show!;
    if (this.g.skips()) show.skip();
    const on = show.update(dt);
    if (show.part !== this.part) this.tells((this.part = show.part));
    if (!on) this.settle();
  }
  /** One of them says what the pictures show; never before they show it. */
  private tells(part: Part) {
    const { talk } = this.g;
    const { touched, reason, lines, out } = this.result!;
    const edge: Slot = touched ? 'review-edge' : 'review-noedge';
    if (part === 'path') talk.say(edge, { now: true });
    if (part !== 'verdict') return;
    const why: Slot = !lines
      ? edge
      : reason === "umpire's call"
        ? 'review-umpire'
        : reason === 'hitting'
          ? 'review-hitting'
          : 'review-missing';
    const last: Slot = out ? 'review-out' : 'review-notout';
    // One of the two: there is no time for both.
    talk.say(lines && reason !== 'pitched outside leg' ? why : last, {
      now: true,
    });
  }

  private settle() {
    this.ask?.close();
    this.step = 'none';
    const { result: r, old, g } = this;
    if (r) g.back(old);
    g.settle(old, decide(this.appeal, this.onField, r));
  }
  /** The match is left or begins again. */
  close() {
    this.step = 'none';
    this.ask?.dispose();
    this.show?.dispose();
    this.ask = this.show = undefined;
  }
}
