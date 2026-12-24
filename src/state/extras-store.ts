import { create } from 'zustand';
import type { Interactable } from '../systems/interaction';

// Where features that load later hook into the walk, the phone and the map,
// without the start of the game knowing them.

/** Things to use with E besides fixtures and task actors. Replace the list, never per frame. */
export const extras: { targets: readonly Interactable[] } = { targets: [] };

export interface MapCircle {
  x: number;
  z: number;
  r: number;
}
export interface ExtraMessage {
  id: string;
  from: string;
  text: string;
  /** Phone app that opens from it. */
  app?: string;
  /** Waits for the player: counted on the phone's home screen. */
  open?: boolean;
}
interface ExtrasState {
  /** Search areas drawn on the map. */
  circles: readonly MapCircle[];
  /** Messages on the phone that no friend from the tasks wrote. */
  messages: readonly ExtraMessage[];
}
export const useExtrasStore = create<ExtrasState>(() => ({
  circles: [],
  messages: [],
}));
