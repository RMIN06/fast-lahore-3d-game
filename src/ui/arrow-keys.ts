import type { MiniGameId } from '../minigames/schema';

// The caps say W A S D, but many players use the arrows. Where these do the
// same, the caps light up for them too.

const LETTERS: Record<string, string> = {
  ArrowUp: 'KeyW',
  ArrowLeft: 'KeyA',
  ArrowDown: 'KeyS',
  ArrowRight: 'KeyD',
};

/**
 * Letters that the arrows do not stand for. Everything else walks, or reads
 * both keys itself.
 */
const OTHERS: Partial<Record<MiniGameId, string>> = {
  // The letters are goods, the arrows choose.
  chairush: 'WASD',
  // One presses the letter that comes up.
  radio: 'WASD',
  // A D move the striker, the arrows turn the shot.
  carrom: 'AD',
};

/** The letter that an arrow stands for in this game; `turns`: Left and Right turn the player. */
export function letterOf(
  id: MiniGameId,
  code: string,
  turns = false,
): string | undefined {
  const letter = LETTERS[code];
  if (!letter || OTHERS[id]?.includes(letter.at(-1)!)) return undefined;
  if (turns && (code === 'ArrowLeft' || code === 'ArrowRight'))
    return undefined;
  return letter;
}

/** Which keys are down, when one may stand for another: W stays down until W and Up are both let go. */
export class Held {
  private keys = new Map<string, string | undefined>();

  private has(code: string) {
    return this.keys.has(code) || [...this.keys.values()].includes(code);
  }
  /** What goes down with this key. */
  down(code: string, letter?: string): string[] {
    if (this.keys.has(code)) return [];
    const news = [code, letter].filter((c) => c !== undefined && !this.has(c));
    this.keys.set(code, letter);
    return news as string[];
  }
  /** What comes up with it. */
  up(code: string): string[] {
    if (!this.keys.has(code)) return [];
    const letter = this.keys.get(code);
    this.keys.delete(code);
    return [code, letter].filter(
      (c) => c !== undefined && !this.has(c),
    ) as string[];
  }
  clear() {
    this.keys.clear();
  }
}
