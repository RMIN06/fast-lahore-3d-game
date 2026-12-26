import { create } from 'zustand';
import type { MiniGameId } from '../minigames/schema';
import type { Tutorial } from './types';

/** The files of the games, each fetched only when somebody wants to see it. */
const files = import.meta.glob<{ default: Tutorial }>('./games/*.ts');

const loaderOf = (id: MiniGameId) => files[`./games/${id}.ts`];
export const hasTutorial = (id: MiniGameId): boolean => Boolean(loaderOf(id));
export async function loadTutorial(id: MiniGameId): Promise<Tutorial> {
  const load = loaderOf(id);
  if (!load) throw new Error(`No tutorial for ${id}`);
  return (await load()).default;
}

/** Which tutorial is on the screen. The game under it waits (MiniGameHost). */
export const useTutorialStore = create<{
  open: MiniGameId | undefined;
  show(id: MiniGameId): void;
  close(): void;
}>((set) => ({
  open: undefined,
  show: (open) => {
    if (hasTutorial(open)) set({ open });
  },
  close: () => set({ open: undefined }),
}));
