import {
  namesOf,
  recipeOf,
  render,
  renderSpace,
  SPACES,
} from './audio-library';
import type { Group, Rendered } from './audio-library';

// Renders the sound library off the main thread, one take at a time, so a
// group that is suddenly needed can go ahead of the ones still waiting.

export interface Order {
  group: Group | 'space';
  sampleRate: number;
  /** Before everything that is still waiting. */
  first: boolean;
}
export type Delivery = Rendered | { done: Order['group'] };

type Job = () => Rendered | { done: Order['group'] };

export function jobsOf({ group, sampleRate }: Order): Job[] {
  const jobs: Job[] =
    group === 'space'
      ? SPACES.map((s) => () => renderSpace(s, sampleRate))
      : namesOf(group).flatMap((name) =>
          Array.from(
            { length: recipeOf(name)!.takes },
            (_, take) => () => render(name, take, sampleRate),
          ),
        );
  return [...jobs, () => ({ done: group })];
}

// A Worker has no `document`; when this module is imported by the page (the
// fallback without Workers) or by a test, nothing below runs.
if (typeof document === 'undefined' && typeof self !== 'undefined') {
  let queue: Job[] = [];
  let busy = false;
  const next = () => {
    const job = queue.shift();
    busy = Boolean(job);
    if (!job) return;
    const made = job();
    self.postMessage(made, {
      transfer: 'channels' in made ? made.channels.map((c) => c.buffer) : [],
    });
    setTimeout(next, 0); // lets new orders in
  };
  self.onmessage = (e: MessageEvent<Order>) => {
    const jobs = jobsOf(e.data);
    queue = e.data.first ? [...jobs, ...queue] : [...queue, ...jobs];
    if (!busy) next();
  };
}
