import { DuelScreen } from '../sports/duel';
import type { Zone } from './duel-rules';
import { callOf, verdictOf } from './timing';
import type { Mark, Verdict } from './timing';

/** So long the bar stands still after a shot (s). */
const STAYS = 1.4;
const inBar = ([from, to]: readonly [number, number]) =>
  to > from
    ? ([Math.max(0, from), Math.min(1, to)] as const)
    : ([0, 0] as const);

/**
 * The screen of a basketball game. The bar of a shot does not vanish when you
 * let go: it stands still for a moment and says whether that was early or late.
 */
export class HoopScreen extends DuelScreen {
  private kept: { zone: Zone; at: number; verdict: Verdict } | undefined;
  private left = 0;

  /** You let go here. */
  letGo(at: number, { green, fair }: Zone) {
    const zone: Zone = { green: [...green], fair: [...fair] };
    this.kept = { zone, at, verdict: verdictOf(at, zone) };
    this.left = STAYS;
  }
  forget() {
    this.kept = undefined;
  }
  tick(dt: number) {
    this.left -= dt;
    if (this.left <= 0) this.kept = undefined;
  }

  /**
   * The bar and the words over it. `at` is where the ball on the bar is while
   * the button is down, 0 when a shot is possible. `else` is said when nothing
   * is to say about a shot.
   */
  shot(zone: Zone | undefined, at: number, otherwise = '') {
    const { kept } = this;
    if (zone && at > 0) this.draw(zone, at, callOf(at, zone));
    else if (kept) this.draw(kept.zone, kept.at, kept.verdict);
    else this.draw(zone, at, { word: otherwise, mark: '' });
  }
  private draw(zone: Zone | undefined, at: number, { word, mark }: Verdict) {
    this.bar(
      zone && {
        bat: true,
        green: inBar(zone.green),
        fair: inBar(zone.fair),
        needle: at,
      },
    );
    this.word(word);
    this.mark(mark);
  }
  private mark(mark: Mark) {
    if (this.root && this.is('timing', mark)) this.root.dataset.timing = mark;
  }
}
