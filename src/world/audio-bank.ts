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
  /** Sounds that are here as recordings: the computed ones do not replace them. */
  private readonly real = new Set<string>();
  private over = false;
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
    if (group !== 'space') void this.recordings(group);
  }

  /** Real sounds take over as they arrive; without them the computed ones stay. */
  private async recordings(group: Exclude<GroupId, 'space'>) {
    if (typeof OfflineAudioContext === 'undefined') return;
    try {
      const { loadRecorded } = await import('./audio-recorded');
      if (this.over) return;
      await loadRecorded(group, this.sampleRate, (name, takes) => {
        if (!this.over) this.add(new Map([[name, takes]]));
      });
    } catch (e) {
      console.warn(`No recorded sounds for ${group}:`, e);
    }
  }

  has(group: GroupId) {
    return this.arrived.has(group);
  }

  /** Sounds that were not computed here (recordings). */
  add(sounds: ReadonlyMap<string, AudioBuffer[]>) {
    for (const [name, takes] of sounds) {
      this.buffers.set(name, takes);
      this.real.add(name);
    }
  }

  /** All takes of a sound that have arrived. */
  get(name: string): readonly AudioBuffer[] | undefined {
    return this.buffers.get(name);
  }

  /** Megabytes held, for measurements. */
  get size() {
    let bytes = 0;
    for (const b of new Set([...this.buffers.values()].flat()))
      if (b) bytes += b.length * b.numberOfChannels * 4;
    return bytes / 1e6;
  }

  /** Which sounds are recordings by now (dev overlay, tests). */
  get recorded(): readonly string[] {
    return [...this.real];
  }

  dispose() {
    this.over = true;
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
    if (this.real.has(name)) return;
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
