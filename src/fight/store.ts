import { create } from 'zustand';

/** What the screen shows of a fight; written when it changes, never per picture. */
export interface FightShown {
  on: boolean;
  /** Strength of the opponent, 0..100 of a hundred. */
  left: number;
  /** He shows that a blow comes: jump aside. */
  warns: boolean;
  /** He has given up. */
  tame: boolean;
}
export const QUIET: FightShown = {
  on: false,
  left: 100,
  warns: false,
  tame: false,
};
export const useFightStore = create<FightShown>(() => QUIET);

/** Tells the screen, if anything is new. */
export function tellFight(now: FightShown): void {
  const old = useFightStore.getState();
  if (
    old.on !== now.on ||
    old.left !== now.left ||
    old.warns !== now.warns ||
    old.tame !== now.tame
  )
    useFightStore.setState(now);
}
