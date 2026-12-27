import { create } from 'zustand';
import { driveEvents } from '../driving/events';
import { useDriveStore } from '../driving/store';
import { useTutorialStore } from '../tutorials/store';
import { useAppStore } from './app-store';
import { useConductStore } from './conduct-store';
import { gameWaits } from './game-waits';
import { useMiniGameStore } from './minigame-store';
import { usePlayerStore } from './player-store';
import { inPrayerPlace } from './quiet';

// Health of the player, for one visit: never saved, no progress, nothing to do
// with the confidence and the notices of conduct-store.ts.

export const FULL = 100;
/** From here down the bar is red and beats. */
export const LOW = 25;
/**
 * After a hit nothing else counts for this long (ms). A blast always counts, and
 * so does a fire: it hurts a little in every picture and protects from nothing.
 */
export const SAFE_MS = 600;
/** Seconds without a hit until health comes back, and how much in a second. */
export const REST = 6,
  BACK = 5;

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

/**
 * Nobody is hurt behind menus, dialogues, cards, tutorials and WASTED, over a
 * board, or where people pray.
 */
function sheltered(): boolean {
  const { card, hud } = useMiniGameStore.getState();
  return (
    gameWaits() ||
    Boolean(card || hud?.board) ||
    useTutorialStore.getState().open !== undefined ||
    useAppStore.getState().overlay !== null ||
    useConductStore.getState().wasted ||
    inPrayerPlace()
  );
}

let last = -Infinity;
/** Seconds of play since the last hit. */
let rest = 0;

export const useHealthStore = create<HealthState>((set, get) => ({
  health: FULL,
  down: undefined,
  hurt: (h) => {
    const { health, down } = get();
    if (down || !(h.amount > 0) || sheltered()) return 'safe';
    const now = performance.now();
    const always = h.by === 'blast' || h.by === 'fire';
    if (!always && now - last < SAFE_MS) return 'safe';
    for (const f of guards) if (f(h)) return 'dodged';
    if (h.by !== 'fire') last = now;
    rest = 0;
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
    rest = 0;
    set({ health: FULL, down: undefined });
  },
}));

/** So many seconds of play have gone by: after a rest health comes back. */
export function recover(seconds: number): void {
  rest += seconds;
  if (rest > REST) useHealthStore.getState().heal(BACK * seconds);
}

/** What a crash costs whoever sits in the vehicle; `speed` in m/s. */
export const crashHurt = (speed: number, bike: boolean): number =>
  Math.max(0, bike ? (speed - 5) * 6 : (speed - 8) * 4);
/** What a blast costs on foot, so many metres away. */
export const blastHurt = (metres: number): number =>
  Math.min(80, Math.max(0, (80 * (9 - metres)) / 7));

/** Crashes and blasts of the vehicles reach the player; the result ends it. */
export function hurtByDriving(): () => void {
  const { hurt } = useHealthStore.getState();
  const offs = [
    driveEvents.onCrash((c) => {
      const { on, kind } = useDriveStore.getState();
      // Leaves are soft.
      if (!c.driven || !on || c.what === 'bush') return;
      const amount = crashHurt(c.speed, kind === 'bike');
      if (amount > 0) hurt({ amount, by: 'crash', from: [c.x, c.z] });
    }),
    driveEvents.onBlast((b) => {
      const [x, y, z] = usePlayerStore.getState().position;
      const far = Math.hypot(x - b.x, y - b.y, z - b.z);
      // At the wheel of the one that blows up, not of another one beside it.
      const inside = useDriveStore.getState().on && far < 2;
      const amount = inside ? FULL : blastHurt(far);
      if (amount > 0) hurt({ amount, by: 'blast', from: [b.x, b.z] });
    }),
  ];
  return () => offs.forEach((off) => off());
}

export type Side = 'left' | 'right' | 'front' | 'back' | 'all';
/** From which side something at `from` (x, z) hits somebody who looks along `yaw`. */
export function sideOf(
  from: readonly [number, number],
  at: readonly [number, number, number],
  yaw: number,
): Side {
  const dx = from[0] - at[0],
    dz = from[1] - at[2];
  if (Math.hypot(dx, dz) < 0.05) return 'all';
  const ahead = -dx * Math.sin(yaw) - dz * Math.cos(yaw),
    right = dx * Math.cos(yaw) - dz * Math.sin(yaw);
  if (Math.abs(ahead) >= Math.abs(right)) return ahead > 0 ? 'front' : 'back';
  return right > 0 ? 'right' : 'left';
}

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
