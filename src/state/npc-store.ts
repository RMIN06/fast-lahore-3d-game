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

/** The walking map of the campus, once it is loaded (games plan routes on it). */
export const walkMap: { query?: NavMeshQuery | undefined } = {};
