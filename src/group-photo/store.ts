import { create } from 'zustand';
import type { Photo } from '../systems/photos';
import type { Choice, Phase, Way } from './flow';
import type { Pose } from '../systems/photo-choices';
import type { Member } from './formation';

// Between the friends in the garden (world.ts) and what lies over the picture.

interface GroupPhotoState {
  phase: Phase;
  way: Way;
  pose: Pose | 'own';
  /** 3, 2, 1 during the countdown, else 0. */
  number: number;
  /** Pictures of this meeting, oldest first. */
  photos: readonly Photo[];
  /** The player is choosing poses, people and the look of the print. */
  planning: boolean;
  /** Who is there, for the choices. */
  friends: readonly (Pick<Member, 'id' | 'body'> & { name: string })[];
  /** The view is dark for a moment while people change places. */
  dark: boolean;
}
export const QUIET: GroupPhotoState = {
  phase: 'waiting',
  way: 'camera',
  pose: 'smile',
  number: 0,
  photos: [],
  planning: false,
  friends: [],
  dark: false,
};
export const useGroupPhotoStore = create<GroupPhotoState>(() => QUIET);

/** What the keys and buttons do; there while the friends are there. */
export const deeds: {
  press?: (() => void) | undefined;
  finish?: (() => void) | undefined;
  choose?: ((choice: Choice) => void) | undefined;
  plan?: ((on: boolean) => void) | undefined;
} = {};
