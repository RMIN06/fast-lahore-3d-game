import type { Key } from '../../minigames/sports/tv';
import { aimWithMouse } from '../../state/mouse-lock';
import { keepsKey } from '../../ui/arrow-focus';
import type { SharedContext } from '../contract';

// A browser gives the mouse to a game only soon after a click or a key. Whoever
// pressed Ready long before the leader began has none, and cannot aim. So his
// next key in the match asks again, as a click on the picture does (PlayerRig),
// and until then the screen says what to do. For futsal and basketball.

export const CLICK: Key = { key: 'Click', text: 'Aim with the mouse' };
/** Keys that one plays with; the others may open something with buttons. */
const PLAYS = /^(Key[WASDJKLFV]|Space|Shift(Left|Right)|Arrow\w+)$/;

export class MouseAsk {
  constructor(private readonly room: SharedContext) {
    if (!room.watching)
      globalThis.document?.addEventListener('keydown', this.onKey);
  }
  /** The game is played with the mouse, and does not have it. */
  get missing(): boolean {
    const { room } = this;
    const page = globalThis.document;
    return Boolean(
      page && room.renderer && !room.watching && !page.pointerLockElement,
    );
  }
  private readonly onKey = (e: KeyboardEvent) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (PLAYS.test(e.code) && !keepsKey(e) && this.missing)
      aimWithMouse(this.room);
  };
  dispose() {
    globalThis.document?.removeEventListener('keydown', this.onKey);
  }
}
