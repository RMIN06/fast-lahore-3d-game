import { create } from 'zustand';
import {
  keepPicture,
  pictureProblem,
  readPicture,
  removePicture,
  shrinkPicture,
} from '../systems/own-picture';

// The player's own picture while the page is open (src/systems/own-picture.ts).

interface PictureState {
  picture: string | undefined;
  /** What went wrong with the last file, in words for the player. */
  problem: string | undefined;
  choose: (file: File) => Promise<void>;
  remove: () => void;
}

export const usePictureStore = create<PictureState>((set) => ({
  picture:
    typeof localStorage === 'undefined' ? undefined : readPicture(localStorage),
  problem: undefined,
  choose: async (file) => {
    const problem = pictureProblem(file);
    if (problem) return set({ problem });
    try {
      const picture = await shrinkPicture(file);
      const kept = keepPicture(localStorage, picture);
      set({
        picture,
        problem: kept
          ? undefined
          : 'Your browser does not keep it: it is gone after a reload.',
      });
    } catch {
      set({ problem: 'This file could not be read as a picture.' });
    }
  },
  remove: () => {
    removePicture(localStorage);
    set({ picture: undefined, problem: undefined });
  },
}));
