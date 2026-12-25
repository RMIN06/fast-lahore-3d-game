import { create } from 'zustand';
import { signLetter } from '../world/signs';

export interface Location {
  buildingId?: string;
  buildingLabel?: string;
  floorId?: string;
  floorLabel?: string;
  spaceId?: string;
  roomCode?: string;
  roomName?: string;
}

interface WorldState {
  location: Location;
  /** Buildings whose interiors are currently streamed in. */
  activeInteriors: string[];
  /** The block next door, while its floor can be seen through a passage. */
  throughTo: string | undefined;
  setLocation: (location: Location) => void;
  setActiveInteriors: (ids: string[]) => void;
}

const same = (a: Location, b: Location) =>
  a.buildingId === b.buildingId &&
  a.floorId === b.floorId &&
  a.spaceId === b.spaceId;

export const useWorldStore = create<WorldState>((set, get) => ({
  location: {},
  activeInteriors: [],
  throughTo: undefined,
  setLocation: (location) => {
    if (!same(get().location, location)) set({ location });
  },
  setActiveInteriors: (ids) => {
    const current = get().activeInteriors;
    if (ids.length !== current.length || ids.some((id, i) => id !== current[i]))
      set({ activeInteriors: ids });
  },
}));

/** Does the name say no more than the plate at the door? "CS LAB-1" and "CS Lab 1", "LAB-05" and "CS Lab 5". */
const sameWords = (code: string, name: string) => {
  const words = (text: string) =>
    (text.toLowerCase().match(/[a-z]+|\d+/g) ?? []).map((w) =>
      w.replace(/^0+(?=\d)/, ''),
    );
  const said = words(name);
  return words(code).every((w) => said.includes(w));
};

/** "F · 2nd Floor · F201" style text for the HUD. */
export const locationLabel = (l: Location) =>
  !l.buildingId
    ? 'Outdoors'
    : [
        `Block ${signLetter(l.buildingId)}`,
        // "Block F" is already "F Block".
        l.buildingLabel !== `${signLetter(l.buildingId)} Block` &&
          l.buildingLabel,
        l.floorLabel,
        l.roomCode
          ? sameWords(l.roomCode, l.roomName ?? '')
            ? l.roomCode
            : `${l.roomCode} ${l.roomName ?? ''}`.trim()
          : l.roomName,
      ]
        .filter(Boolean)
        .join(' · ');
