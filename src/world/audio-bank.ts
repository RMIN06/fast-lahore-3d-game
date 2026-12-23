import { GROUPS } from './audio-library';
import type { Rendered } from './audio-library';
import { jobsOf } from './audio-worker';
import type { Delivery, Order } from './audio-worker';

// Holds the rendered sounds. A group is ordered once, when the player gets near
// a place that needs it; until it arrives those sounds are simply not there.

export type GroupId = Order['group'];

export class SoundBank {
  private readonly buffers = new Map<string, AudioBuffer[]>();
  private readonly ordered = new Set<GroupId>();
  private readonly arrived = new Set<GroupId>();
  private worker?: Worker | undefined;
  private slow: (() => Delivery)[] = [];
  private timer?: ReturnType<typeof setTimeout> | undefined;

  constructor(readonly sampleRate: number) {
    try {
      this.worker = new Worker(new URL('./audio-worker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker.onmessage = (e: MessageEvent<Delivery>) => this.take(e.data);
      this.worker.onerror = () => this.withoutWorker();
    } catch {
      this.worker = undefined;
    }
  }

  /** Make sure a group is there or on its way. */
  want(group: GroupId, first = false) {
    if (this.ordered.has(group)) return;
    this.ordered.add(group);
    const order: Order = { group, sampleRate: this.sampleRate, first };
    if (this.worker) this.worker.postMessage(order);
    else this.later(order);
  }

  has(group: GroupId) {
    return this.arrived.has(group);
  }

  /** Sounds that were not computed here (recordings). */
  add(sounds: ReadonlyMap<string, AudioBuffer[]>) {
    for (const [name, takes] of sounds) this.buffers.set(name, takes);
  }

  /** All takes of a sound that have arrived. */
  get(name: string): readonly AudioBuffer[] | undefined {
    return this.buffers.get(name);
  }

  /** Megabytes held, for measurements. */
  get size() {
    let bytes = 0;
    for (const takes of this.buffers.values())
      for (const b of takes) bytes += b.length * b.numberOfChannels * 4;
    return bytes / 1e6;
  }

  dispose() {
    this.worker?.terminate();
    this.worker = undefined;
    clearTimeout(this.timer);
    this.slow = [];
    this.buffers.clear();
  }

  private take(made: Delivery) {
    if ('done' in made) {
      this.arrived.add(made.done);
      if (this.arrived.size > GROUPS.length) {
        this.worker?.terminate();
        this.worker = undefined;
      }
      return;
    }
    this.store(made);
  }

  private store({ name, take, rate, channels }: Rendered) {
    const buffer = new AudioBuffer({
      length: channels[0]!.length,
      numberOfChannels: channels.length,
      sampleRate: rate,
    });
    channels.forEach((c, i) => buffer.copyToChannel(c, i));
    const takes = this.buffers.get(name) ?? [];
    takes[take] = buffer;
    this.buffers.set(name, takes);
  }

  /** No Worker here: render on the page, one take at a time in the gaps. */
  private withoutWorker() {
    this.worker?.terminate();
    this.worker = undefined;
    for (const group of this.ordered)
      if (!this.arrived.has(group))
        this.later({ group, sampleRate: this.sampleRate, first: false });
  }

  private later(order: Order) {
    const jobs = jobsOf(order);
    this.slow = order.first ? [...jobs, ...this.slow] : [...this.slow, ...jobs];
    if (this.timer !== undefined) return;
    const next = () => {
      const job = this.slow.shift();
      if (job) this.take(job());
      this.timer = this.slow.length ? setTimeout(next, 40) : undefined;
    };
    this.timer = setTimeout(next, 40);
  }
}
