import { create } from 'zustand';
import { keepFit, readFit } from '../systems/own-face';
import type { Found } from '../systems/own-head';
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
  /** The picture was looked at and no face was found in it. */
  faceless: boolean;
  /** The face is being looked for. */
  looking: boolean;
  /** The own figure has the face of the picture. */
  faceOn: boolean;
  /** Where face and hair are in the picture, once they were found. */
  found: Found | undefined;
  showFace: (on: boolean) => void;
  mark: (found: Found | undefined) => void;
  /** What went wrong with the last file, in words for the player. */
  problem: string | undefined;
  choose: (file: File) => Promise<void>;
  remove: () => void;
}

export const usePictureStore = create<PictureState>((set, get) => ({
  ...readFit(typeof localStorage === 'undefined' ? undefined : localStorage),
  showFace: (faceOn) => {
    set({ faceOn });
    keepFit(localStorage, { faceOn, found: get().found });
  },
  mark: (found) => {
    set({ found });
    keepFit(localStorage, { faceOn: get().faceOn, found });
  },
  picture:
    typeof localStorage === 'undefined' ? undefined : readPicture(localStorage),
  faceless: false,
  looking: false,
  problem: undefined,
  choose: async (file) => {
    const problem = pictureProblem(file);
    if (problem) return set({ problem });
    try {
      const picture = await shrinkPicture(file);
      const kept = keepPicture(localStorage, picture);
      // The points of another picture say nothing about this one.
      get().mark(undefined);
      set({
        faceless: false,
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
    get().mark(undefined);
    set({ picture: undefined, faceless: false, problem: undefined });
  },
}));
