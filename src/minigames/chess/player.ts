import { INLINE_MS, chooseMove } from './engine';
import type { Question, Reply } from './engine';

/**
 * Asks the computer player for moves without ever blocking a frame: in a web
 * worker, or, where workers are not available, with a small search inside
 * `poll`. One question at a time; `dispose` ends the worker.
 *
 * @example
 * const player = new ComputerPlayer();
 * player.ask(question); // later, every frame:
 * const reply = player.poll();
 */
export class ComputerPlayer {
  private worker?: Worker;
  private id = 0;
  private waiting?: Question;
  private reply?: Reply;

  constructor() {
    if (typeof Worker === 'undefined') return;
    try {
      const worker = new Worker(
        new URL('./engine.worker.ts', import.meta.url),
        { type: 'module' },
      );
      worker.onmessage = ({
        data,
      }: MessageEvent<{ id: number; reply?: Reply }>) => {
        if (data.id !== this.id) return; // an old question
        this.waiting = undefined;
        this.reply = data.reply;
      };
      // Blocked or broken worker: the question is answered by `poll` instead.
      worker.onerror = () => this.drop();
      this.worker = worker;
    } catch {
      this.drop();
    }
  }

  private drop() {
    this.worker?.terminate();
    this.worker = undefined;
  }

  get usesWorker() {
    return Boolean(this.worker);
  }

  ask(question: Question) {
    this.id += 1;
    this.reply = undefined;
    this.waiting = question;
    this.worker?.postMessage({ id: this.id, question });
  }
  /** Forget the running question (take-back, new game). */
  cancel() {
    this.id += 1;
    this.waiting = this.reply = undefined;
  }

  poll(): Reply | undefined {
    if (this.waiting && !this.worker) {
      this.reply = chooseMove(this.waiting, { ms: INLINE_MS });
      this.waiting = undefined;
    }
    const { reply } = this;
    this.reply = undefined;
    return reply;
  }

  dispose() {
    this.cancel();
    this.drop();
  }
}
