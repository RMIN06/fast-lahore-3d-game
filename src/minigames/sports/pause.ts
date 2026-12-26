import { aimWithMouse, freeMouse } from '../../state/mouse-lock';
import type { MiniGameContext, MiniGameHud } from '../types';

// Esc in a match: everything stands still behind a menu; going on leaves a
// moment to find the mouse again. Drawn by src/ui/GroundMenu.tsx.

/** Seconds to find the mouse again after the pause. */
const CATCH_UP = 0.9;
const NUMBERS = 9;

export type Pick = readonly [label: string, run: () => void];

export class Pause {
  /** The player chose to leave: `quit` of the session. */
  left = false;
  /** Seconds until it goes on. */
  ready = 0;
  private picks: readonly Pick[] | undefined;

  constructor(
    private readonly ctx: MiniGameContext,
    /** What the menu offers besides Resume and Leave, read each time it opens. */
    private readonly more: () => readonly Pick[] = () => [],
    /** False while a menu before the match has the mouse. */
    private readonly aims: () => boolean = () => true,
  ) {}

  get open() {
    return this.picks !== undefined;
  }
  /** For `escape` of the session. */
  toggle(): true {
    if (this.open) this.resume();
    else {
      // A number pressed during play is no answer to this menu.
      for (let i = 1; i <= NUMBERS; i += 1)
        this.ctx.input.consume(`choice${i as 1}`);
      this.show();
      freeMouse();
    }
    return true;
  }
  /** Writes the menu anew, after a choice has changed its words. */
  show() {
    this.picks = [
      ['Resume', () => this.resume()],
      ...this.more(),
      ['Leave match', () => void (this.left = true)],
    ];
  }
  /** Closes the menu at once (a restart). */
  close() {
    this.picks = undefined;
    this.ready = 0;
  }
  resume() {
    this.picks = undefined;
    if (!this.aims()) return;
    this.ready = CATCH_UP;
    aimWithMouse(this.ctx);
  }

  /** At the top of `update`: true while the match stands still. */
  holds(dt: number): boolean {
    const { input } = this.ctx;
    if (this.picks) {
      for (let i = 0; i < Math.min(NUMBERS, this.picks.length); i += 1)
        if (input.consume(`choice${(i + 1) as 1}`)) {
          this.picks[i]![1]();
          break;
        }
      return true;
    }
    if (this.left) return true;
    if (this.ready <= 0) return false;
    this.ready -= dt;
    for (const a of ['primary', 'secondary', 'jump'] as const) input.consume(a);
    // Just after Esc the browser keeps the mouse for a second.
    if (this.ready <= 0 && !globalThis.document?.pointerLockElement)
      aimWithMouse(this.ctx);
    return this.ready > 0;
  }

  /** The menu for `hud()`, while it is open. */
  hud(title: string, text: string): MiniGameHud | undefined {
    if (!this.picks) return undefined;
    return {
      own: true,
      score: title,
      status: '',
      help: 'Click, or press a number. Esc goes on',
      question: { text, options: this.picks.map((p) => p[0]), menu: 'Paused' },
    };
  }
}
