import { create } from 'zustand';
import type { NavMeshQuery } from 'recast-navigation';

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

/** The walking map of the campus, once it is loaded, and the way on foot between two places. */
export const walkMap: {
  query?: NavMeshQuery | undefined;
  route:
    | ((
        from: [number, number, number],
        to: [number, number, number],
      ) => [number, number, number][] | undefined)
    | undefined;
} = { route: undefined };

/**
 * People who wait for a new student instead of following their plan, by id: at
 * this place, or without one where they are.
 */
export const npcWaits = new Map<string, [number, number, number] | undefined>();

/** A mini-game with its own people keeps the crowd out of a place meanwhile. */
export const npcCurtain: {
  current: ((at: readonly [number, number, number]) => boolean) | undefined;
} = { current: undefined };
