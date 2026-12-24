import { BoxGeometry, Color, Float32BufferAttribute } from 'three';
import { actNames, actSource, registerActs } from '../realism/acts';
import type { ActName, ActRecord } from '../realism/acts';
import { registerHeld } from '../realism/held';
import type { HeldName } from '../realism/held';
import { actClock, drawnPeople, forcedActs } from '../state/acts-store';
import type { DrawnPerson } from '../state/acts-store';
import type { ActWish } from '../systems/acts';

// Development only: `__acts` in the browser's console and in browser tests.

export interface ActsHandle {
  /** Every act there is. */
  names: () => ActName[];
  /** People drawn now, nearest to the player first. */
  people: () => DrawnPerson[];
  /** The nearest person in this state (idle, sit); undefined if there is none. */
  nearest: (state?: string) => DrawnPerson | undefined;
  /** Make somebody do this, from `in` seconds from now; returns the start on the clock of the acts. */
  force: (id: string, wish: ActWish & { in?: number }) => number;
  /** Everybody is free again. */
  release: () => void;
  /** Add a pack from another address, with a coloured box for each thing held. */
  register: (
    pack: string,
    url: string,
    acts: ActRecord,
    boxes?: Record<string, { size: [number, number, number]; color: string }>,
  ) => void;
}

declare global {
  interface Window {
    __acts?: ActsHandle;
  }
}

const people = () => drawnPeople.list().sort((a, b) => a.distance - b.distance);

window.__acts = {
  names: actNames,
  people,
  nearest: (state = 'idle') => people().find((p) => p.state === state),
  force: (id, { in: later, ...wish }) => {
    const start = actClock.now + (later ?? 0);
    forcedActs.set(id, later === undefined ? wish : { ...wish, start });
    return start;
  },
  release: () => forcedActs.clear(),
  register: (pack, url, acts, boxes = {}) => {
    const { load } = actSource;
    actSource.load = async (wanted) =>
      wanted === pack ? (await fetch(url)).arrayBuffer() : load(wanted);
    for (const [name, { size, color }] of Object.entries(boxes))
      registerHeld({
        [name as HeldName]: () => {
          const box = new BoxGeometry(...size);
          const { r, g, b } = new Color(color);
          const n = box.getAttribute('position').count;
          const colors = Array.from({ length: n }, () => [r, g, b]).flat();
          return box.setAttribute(
            'color',
            new Float32BufferAttribute(colors, 3),
          );
        },
      });
    registerActs(acts);
  },
};
