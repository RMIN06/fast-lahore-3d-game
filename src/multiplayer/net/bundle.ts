import { BUNDLE_MS, MAX_BUNDLE } from '../protocol';
import type { Sample } from '../protocol';
import { ahead, drives, JUMP_M } from './ahead';
import type { Place } from './ahead';

/** News that cannot wait goes this long after the last at the earliest (ms). */
const QUICK_MS = 100;
/** Samples of somebody who moves are never farther apart: older pages would take it for a halt. */
const APART_MS = BUNDLE_MS;
/** What the others see may be so far from the truth before it is told (m), and at the wheel. */
const WRONG = 0.16,
  WRONG_WHEEL = 0.4;
/** A sample this near to the straight way between two others tells nothing (m, rad). */
const NEAR = 0.025,
  NEAR_TURN = 0.06;
/** News out of turn: so many at once, and one more in this time (ms). */
const EXTRA = 5,
  EXTRA_MS = 500;

const same = (a: Sample, b: Sample) =>
  a.length === b.length && a.every((v, i) => i === 0 || v === b[i]);
const turnOf = (from: number, to: number) =>
  Math.atan2(Math.sin(to - from), Math.cos(to - from));

/**
 * Collects samples and says when a bundle has to go. Standing still sends nothing,
 * a straight way only its ends; a start, a stop, a jump and a new way go at once.
 */
export class Bundler {
  /** Chosen to be sent. */
  private queue: Sample[] = [];
  /** Seen since the last chosen one; they may turn out to be needless. */
  private between: Sample[] = [];
  /** The last one that was chosen, sent or not. */
  private chosen?: Sample | undefined;
  private last?: Sample | undefined;
  /** The newest three that the others have. */
  private known: Sample[] = [];
  private due = 0;
  private sent = -Infinity;
  private urgent = false;
  /** The others know that he stands. */
  private rests = true;
  private extra = EXTRA;
  private extraAt = 0;
  private readonly guess: Place = { x: 0, y: 0, z: 0, yaw: 0 };

  /** Gives the bundle to send now, if there is one. */
  add(sample: Sample): Sample[] | undefined {
    const { last } = this;
    const [t] = sample;
    if (!last) {
      this.choose(sample);
      this.last = sample;
    } else if (!same(last, sample)) {
      this.rests = [1, 2, 3].every((i) => last[i] === sample[i]);
      // Began to move, or does something else: up to the moment before he did not.
      const event =
        sample[5] !== last[5] ||
        sample[6] !== last[6] ||
        this.chosen === undefined ||
        Math.hypot(sample[1] - last[1], sample[3] - last[3]) > JUMP_M ||
        (last[0] > this.chosen[0] && same(last, this.chosen));
      if (event) {
        if (last[0] > (this.chosen?.[0] ?? -1)) this.choose(last);
        this.choose(sample);
        this.urgent = true;
      } else if (this.chosen) {
        if (!this.between.every((s) => this.needless(this.chosen!, s, sample)))
          this.choose(last);
        this.between.push(sample);
        const far = Math.hypot(
          sample[1] - this.chosen[1],
          sample[3] - this.chosen[3],
        );
        // Older pages take more than JUMP_M between two samples for a teleport.
        if (t - this.chosen[0] >= APART_MS || far > JUMP_M - 1)
          this.choose(sample);
        this.urgent ||= this.wrong(sample);
      }
      this.last = sample;
    } else {
      // Twice the same place: then the others know that he does not go on.
      if (!this.rests) {
        if (last !== this.chosen) this.choose(last);
        this.choose(sample);
        this.urgent = this.rests = true;
      }
      this.last = sample;
    }

    const waiting = this.queue.length || this.between.length;
    if (!waiting) return undefined;
    const full = this.queue.length >= MAX_BUNDLE - 2;
    if (t < this.due && !full && !(this.urgent && this.hurry(t)))
      return undefined;
    // The newest place always goes along.
    const newest = this.between.at(-1);
    if (newest) this.choose(newest);
    // Steady steps, so that uneven pictures make four bundles a second on average.
    const early = t < this.due;
    this.due =
      !early && t - this.due < BUNDLE_MS ? this.due + BUNDLE_MS : t + BUNDLE_MS;
    this.sent = t;
    this.urgent = false;
    const out = this.queue;
    this.known = [...this.known, ...out].slice(-3);
    this.queue = [];
    return out;
  }

  private choose(s: Sample) {
    this.queue.push(s);
    this.chosen = s;
    this.between = [];
  }

  /** May news go before its turn? */
  private hurry(t: number): boolean {
    if (t - this.sent < QUICK_MS) return false;
    this.extra = Math.min(EXTRA, this.extra + (t - this.extraAt) / EXTRA_MS);
    this.extraAt = t;
    if (this.extra < 1) return false;
    this.extra -= 1;
    return true;
  }

  private needless(a: Sample, s: Sample, b: Sample): boolean {
    const f = (s[0] - a[0]) / (b[0] - a[0] || 1);
    const at = (i: 1 | 2 | 3) => a[i] + (b[i] - a[i]) * f - s[i];
    return (
      Math.hypot(at(1), at(2), at(3)) < (drives(s) ? 2 * NEAR : NEAR) &&
      Math.abs(turnOf(a[4] + turnOf(a[4], b[4]) * f, s[4])) < NEAR_TURN
    );
  }

  /** Is the friend on the other pages clearly not here now? */
  private wrong(now: Sample): boolean {
    const [c, b, a] = [...this.known].reverse();
    if (!c) return false;
    const p = this.guess;
    ahead(a, b, c, now[0] - c[0], p);
    return (
      Math.hypot(p.x - now[1], p.y - now[2], p.z - now[3]) >
      (drives(now) ? WRONG_WHEEL : WRONG)
    );
  }
}
