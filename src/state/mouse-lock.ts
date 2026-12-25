// Walking takes the mouse ("pointer lock"). The browser gives it back on Esc without
// telling why, so everything that lets go of the mouse on purpose does it here: what is
// left over was the player's Esc.

let onPurpose = false;

/** Gives the mouse back to the player: a menu opens, a game is played with the mouse. */
export function freeMouse(): void {
  if (!globalThis.document?.pointerLockElement) return;
  onPurpose = true;
  void document.exitPointerLock();
}

/** Was the mouse given back by `freeMouse`? Ask once, when it was. */
export function freedOnPurpose(): boolean {
  const answer = onPurpose;
  onPurpose = false;
  return answer;
}

/** Takes the mouse, if the browser agrees: just after Esc it does not. */
export function takeMouse(canvas: HTMLElement): void {
  try {
    void Promise.resolve(canvas.requestPointerLock?.()).catch(() => undefined);
  } catch {
    // The next click asks again.
  }
}

/**
 * For a game that is aimed with the mouse: takes it at the start, so that the
 * first click already plays. Unit tests have no canvas.
 */
export const aimWithMouse = (ctx: {
  renderer?: { domElement: HTMLElement } | undefined;
}) => {
  if (ctx.renderer) takeMouse(ctx.renderer.domElement);
};

/** Some browsers report Esc twice, as a key and as the lost mouse, in either order. */
const SAME_PRESS_MS = 250;

/**
 * Makes one press of the two reports.
 * @example if (esc.first('key', event.timeStamp)) closeOneThing();
 */
export class OneEsc {
  private last = { report: '', at: -Infinity };
  first(report: 'key' | 'mouse', now: number): boolean {
    const again =
      report !== this.last.report && now - this.last.at < SAME_PRESS_MS;
    this.last = again ? { report: '', at: -Infinity } : { report, at: now };
    return !again;
  }
}
