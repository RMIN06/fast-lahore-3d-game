import { BUNDLE_MS, MAX_BUNDLE } from '../protocol';
import type { Sample } from '../protocol';

/** Collects samples and says when a bundle has to go. Standing still sends nothing. */
export class Bundler {
  private queue: Sample[] = [];
  private last?: Sample;
  private due = 0;

  /** Gives the bundle to send now, if there is one. */
  add(sample: Sample): Sample[] | undefined {
    const { last } = this;
    // The first of equal samples has been sent, so the others know the end place.
    if (!last || last.some((v, i) => i > 0 && v !== sample[i])) {
      this.queue.push(sample);
      this.last = sample;
    }
    const [t] = sample;
    if (!this.queue.length || (t < this.due && this.queue.length < MAX_BUNDLE))
      return undefined;
    // Steady steps, so that 100 ms samples make four bundles a second on average.
    this.due = t - this.due < BUNDLE_MS ? this.due + BUNDLE_MS : t + BUNDLE_MS;
    const out = this.queue;
    this.queue = [];
    return out;
  }
}
