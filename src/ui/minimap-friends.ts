import type { Vec2 } from '../types/campus';
import type { FriendOnMap } from './menus/map-friends';

// The friends of the room on the round map: one small dot in his colour for each,
// at the edge when he is far away. Only where he is, never what he does.

/** Higher or lower than this he is on another floor (m). */
const FLOOR = 2.5;
/** Distance of a dot at the edge from the frame (px). */
const RIM = 9;

/** Puts a mark at a place of the campus; `stays`: it waits at the edge when it is far. */
export type PutMark = (
  mark: HTMLElement,
  at: Readonly<Vec2>,
  rim: number,
  stays: boolean,
) => void;

export class FriendDots {
  private readonly dots = new Map<string, HTMLElement>();
  private readonly seen = new Set<string>();

  constructor(private readonly glass: HTMLElement) {}

  /** @param y height of the player's own feet (m) */
  show(friends: readonly FriendOnMap[], y: number, put: PutMark): void {
    if (!friends.length && !this.dots.size) return;
    const { dots, seen } = this;
    seen.clear();
    for (const f of friends) {
      seen.add(f.id);
      let dot = dots.get(f.id);
      if (!dot) {
        dot = document.createElement('i');
        dot.className = 'mini-map__friend';
        dot.dataset.friend = f.id;
        dot.style.background = f.colour;
        this.glass.append(dot);
        dots.set(f.id, dot);
      }
      dot.classList.toggle('is-other', Math.abs(f.y - y) > FLOOR);
      dot.classList.toggle('is-away', f.away);
      put(dot, f.at, RIM, true);
    }
    for (const [id, dot] of dots)
      if (!seen.has(id)) {
        dot.remove();
        dots.delete(id);
      }
  }

  clear(): void {
    for (const dot of this.dots.values()) dot.remove();
    this.dots.clear();
  }
}
