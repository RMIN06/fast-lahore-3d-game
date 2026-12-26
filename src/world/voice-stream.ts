import { fileUrl } from './packed';

// A file of voices that can be used while it is still on its way: the lines stand in it
// one after the other, so what has arrived can be spoken. A cut or silent connection is
// asked again by itself and goes on where it stopped. Not in the queue of downloads.ts:
// there a file arrives as a whole, and nobody can give it up half way.

/** Nothing at all has arrived for this long: the connection is stuck (ms). */
const SILENCE = 12_000;
/** Pauses between two tries that brought nothing (ms). */
const PAUSES = [1000, 2000, 4000, 8000, 15_000];

/** The answer itself is wrong, for example there is no such file: asking again is no use. */
class Wrong extends Error {}

const offline = () =>
  typeof navigator !== 'undefined' && navigator.onLine === false;

export class VoiceStream {
  readonly data: Uint8Array<ArrayBuffer>;
  /** So many bytes from the beginning are here. */
  private here = 0;
  private asking: AbortController | undefined;
  private wake: (() => void) | undefined;
  /** Counts up when it is given up: what still runs then ends quietly. */
  private round = 0;
  private running = false;
  private lost = false;

  constructor(
    private readonly file: string,
    private readonly size: number,
  ) {
    this.data = new Uint8Array(size);
  }

  /** Has everything before this byte arrived? */
  has(end: number): boolean {
    return this.here >= end;
  }

  /** Fetches what is missing. `again`: also when the last answer was wrong. */
  start(again = false): void {
    if (again) this.lost = false;
    if (this.running || this.lost || this.has(this.size)) return;
    this.running = true;
    void this.run(this.round);
  }

  /** Nobody wants it now. What has arrived stays. */
  stop(): void {
    this.round += 1;
    this.running = false;
    this.asking?.abort();
    this.wake?.();
  }

  private async run(round: number): Promise<void> {
    let turn = 0;
    while (round === this.round && !this.has(this.size)) {
      // Without a network nothing is asked: the browser would write an error each time.
      if (offline()) {
        await this.pause(PAUSES.at(-1)!);
        continue;
      }
      const before = this.here;
      try {
        await this.take(round);
      } catch (error) {
        if (round !== this.round) return;
        if (error instanceof Wrong) {
          this.lost = true;
          console.warn('No commentary voice:', error.message);
          break;
        }
      }
      if (round !== this.round) return;
      if (this.has(this.size)) break;
      turn = this.here > before ? 0 : turn + 1;
      await this.pause(PAUSES[Math.min(turn, PAUSES.length - 1)]!);
    }
    if (round === this.round) this.running = false;
  }

  /** One connection. Comes back when it ends, whole or not. */
  private async take(round: number): Promise<void> {
    const ask = (this.asking = new AbortController());
    let since = performance.now(),
      last = since;
    const watch = setInterval(() => {
      const now = performance.now();
      // The page itself stood still (a long frame, a sleeping laptop): what arrived
      // meanwhile is not read yet, so count anew.
      if (now - last > 3000) since = now;
      last = now;
      if (now - since > SILENCE) ask.abort();
    }, 1000);
    try {
      const { here, size } = this;
      const answer = await fetch(fileUrl(this.file), {
        signal: ask.signal,
        ...(here ? { headers: { Range: `bytes=${here}-` } } : {}),
      });
      if (round !== this.round) return;
      const { status, headers } = answer;
      if (status >= 500 || status === 429) throw new Error(`${status}`);
      if (!answer.ok || headers.get('content-type')?.includes('text/html'))
        throw new Wrong(`${this.file}: ${status}`);
      // A server that does not know parts sends all of it once more.
      let at = status === 206 ? here : 0;
      if (
        at &&
        headers.get('content-range') !== `bytes ${at}-${size - 1}/${size}`
      )
        throw new Wrong(`${this.file}: another part than asked for`);
      const put = (piece: Uint8Array) => {
        if (at + piece.length > size)
          throw new Wrong(`${this.file}: longer than the sheet says`);
        this.data.set(piece, at);
        at += piece.length;
        this.here = Math.max(this.here, at);
      };
      const reader = answer.body?.getReader();
      if (!reader) return put(new Uint8Array(await answer.arrayBuffer()));
      for (;;) {
        const { done, value } = await reader.read();
        if (round !== this.round) return;
        if (done) {
          // All of it, and still too short: it is another file.
          if (at < size && Number(headers.get('content-length')) === at)
            throw new Wrong(`${this.file}: shorter than the sheet says`);
          return;
        }
        since = performance.now();
        put(value);
      }
    } finally {
      clearInterval(watch);
      ask.abort(); // a wrong answer is not read to its end
    }
  }

  /** Over early when the network comes back, or when it is given up. */
  private pause(ms: number): Promise<void> {
    return new Promise((done) => {
      const over = () => {
        clearTimeout(timer);
        globalThis.removeEventListener?.('online', over);
        this.wake = undefined;
        done();
      };
      const timer = setTimeout(over, ms);
      globalThis.addEventListener?.('online', over);
      this.wake = over;
    });
  }
}
