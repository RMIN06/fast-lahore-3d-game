import { create } from 'zustand';
import { useAppStore } from './app-store';
import { useConductStore } from './conduct-store';
import { gameWaits } from './game-waits';
import { useMiniGameStore } from './minigame-store';

// Health of the player, for one visit: never saved, no progress, nothing to do
// with the confidence and the notices of conduct-store.ts.

export const FULL = 100;
/** After a hit nothing else counts for this long (ms); a blast always does. */
export const SAFE_MS = 600;

export type HurtBy = 'crash' | 'fire' | 'blast' | 'punch' | 'kick' | 'fall';
export interface Hurt {
  amount: number;
  by: HurtBy;
  /** Where it came from: x, z. */
  from?: readonly [number, number];
}
export interface HealthState {
  /** 0..100 */
  health: number;
  /** Set once at 0, until `wake`. */
  down: HurtBy | undefined;
  hurt(h: Hurt): 'taken' | 'dodged' | 'safe';
  heal(amount: number): void;
  /** Full again. */
  wake(): void;
}

const guards = new Set<(h: Hurt) => boolean>();
const ears = new Set<(h: Hurt) => void>();
/** Asked before every hit; true: it does not count. */
export function guard(f: (h: Hurt) => boolean): () => void {
  guards.add(f);
  return () => void guards.delete(f);
}
/** Told after every hit that counted. */
export function onHurt(f: (h: Hurt) => void): () => void {
  ears.add(f);
  return () => void ears.delete(f);
}

let handler: (() => void) | undefined;
/** A game that puts the player on their feet itself after an accident. */
export function accidentIn(f: () => void): () => void {
  handler = f;
  return () => {
    if (handler === f) handler = undefined;
  };
}
/** For the scene of the accident; undefined: the game ends without a result. */
export const accidentHandler = (): (() => void) | undefined => handler;

/** Behind menus, dialogues, cards and WASTED nobody is hurt. */
function sheltered(): boolean {
  const { card } = useMiniGameStore.getState();
  return (
    gameWaits() ||
    Boolean(card) ||
    useAppStore.getState().overlay !== null ||
    useConductStore.getState().wasted
  );
}

let last = -Infinity;

export const useHealthStore = create<HealthState>((set, get) => ({
  health: FULL,
  down: undefined,
  hurt: (h) => {
    const { health, down } = get();
    if (down || !(h.amount > 0) || sheltered()) return 'safe';
    const now = performance.now();
    if (h.by !== 'blast' && now - last < SAFE_MS) return 'safe';
    for (const f of guards) if (f(h)) return 'dodged';
    last = now;
    const left = Math.max(0, health - h.amount);
    set({ health: left, ...(left === 0 ? { down: h.by } : {}) });
    ears.forEach((f) => f(h));
    return 'taken';
  },
  heal: (amount) => {
    const { health, down } = get();
    if (down || !(amount > 0) || health >= FULL) return;
    set({ health: Math.min(FULL, health + amount) });
  },
  wake: () => {
    last = -Infinity;
    set({ health: FULL, down: undefined });
  },
}));

/** The same meter for an opponent in a fight: no store, no React. */
export class Meter {
  value: number;
  constructor(readonly full: number) {
    this.value = full;
  }
  /** True when this hit was the last one. */
  hurt(n: number): boolean {
    if (this.value <= 0 || !(n > 0)) return false;
    this.value = Math.max(0, this.value - n);
    return this.value === 0;
  }
  heal(n: number): void {
    if (this.value > 0 && n > 0)
      this.value = Math.min(this.full, this.value + n);
  }
}
