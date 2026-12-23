import { create } from 'zustand';

export type DebugToggle =
  'confidenceColors' | 'labels' | 'colliders' | 'navmesh';

interface DebugState {
  confidenceColors: boolean;
  labels: boolean;
  colliders: boolean;
  navmesh: boolean;
  setToggle: (toggle: DebugToggle, value: boolean) => void;
}

// Debug views. `confidenceColors` swaps the realistic campus for the plain
// data blocks, coloured by how sure each measurement is (AGENTS.md rule 2).
export const useDebugStore = create<DebugState>((set) => ({
  confidenceColors: false,
  labels: false,
  colliders: false,
  navmesh: false,
  setToggle: (toggle, value) => set({ [toggle]: value }),
}));
