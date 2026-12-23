import { create } from 'zustand';

/** NPC counts for the dev overlay, published a few times a second. */
export interface NpcCounts {
  status: 'loading' | 'ready' | 'error';
  present: number;
  active: number;
  rendered: number;
  stuck: number;
  pathFailures: number;
}

export const useNpcStore = create<NpcCounts>(() => ({
  status: 'loading',
  present: 0,
  active: 0,
  rendered: 0,
  stuck: 0,
  pathFailures: 0,
}));

/** Feet of the NPCs drawn this frame (doors open for them, M10). */
export const npcFeet: [number, number, number][] = [];

/** The way on foot between two places, once the walking map is there. */
export const walkMap: {
  route:
    | ((
        from: [number, number, number],
        to: [number, number, number],
      ) => [number, number, number][] | undefined)
    | undefined;
} = { route: undefined };

/** A mini-game with its own people keeps the crowd out of a place meanwhile. */
export const npcCurtain: {
  current: ((at: readonly [number, number, number]) => boolean) | undefined;
} = { current: undefined };
