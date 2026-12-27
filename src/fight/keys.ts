import { gameInput } from '../state/minigame-store';
import { keepsKey } from '../ui/arrow-focus';
import { fighting } from './hook';

// R, C and Z on the campus, like G for the salam: they mean this only in the
// context `explore`. In games and at the wheel the same keys do something else.
// The mouse buttons are fists only while a fight goes on.

export type Hand = 'punch' | 'kick' | 'dodge';
export const HANDS: Readonly<Record<string, Hand>> = {
  KeyR: 'punch',
  KeyC: 'kick',
  KeyZ: 'dodge',
};
/** A press a little too early still counts (ms). */
const KEEPS = 220;

export class Hands {
  private pressed: { hand: Hand; at: number } | undefined;
  constructor(private readonly fights: () => boolean) {}

  listen(): () => void {
    const key = (e: KeyboardEvent) => {
      const hand = HANDS[e.code];
      if (!hand || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (gameInput.context !== 'explore' || keepsKey(e)) return;
      // Friends say something with C and talk with Z; a fight starts with R then.
      if (fighting.friends && hand !== 'punch' && !this.fights()) return;
      this.press(hand);
    };
    const mouse = (e: MouseEvent) => {
      // The click that catches the mouse again after a menu is no punch.
      if (!this.fights() || !document.pointerLockElement) return;
      if (gameInput.context !== 'explore') return;
      if (e.button === 0) this.press('punch');
      if (e.button === 2) this.press('kick');
    };
    const menu = (e: Event) => {
      if (this.fights()) e.preventDefault();
    };
    window.addEventListener('keydown', key);
    window.addEventListener('mousedown', mouse);
    window.addEventListener('contextmenu', menu);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('mousedown', mouse);
      window.removeEventListener('contextmenu', menu);
    };
  }
  press(hand: Hand, now = performance.now()): void {
    this.pressed = { hand, at: now };
  }
  /** The last press; while the hands are not free it waits a moment. */
  take(free: boolean, now = performance.now()): Hand | undefined {
    const p = this.pressed;
    if (!p) return undefined;
    if (now - p.at > KEEPS) this.pressed = undefined;
    else if (free) {
      this.pressed = undefined;
      return p.hand;
    }
    return undefined;
  }
  clear(): void {
    this.pressed = undefined;
  }
}
