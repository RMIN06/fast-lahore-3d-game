import { create } from 'zustand';
import type { FeedLine, FeedSign } from './feed';
import { STAY_MS, swept, told } from './feed';

// What the HUD knows beside the stores of the game. Other parts of the game write
// here and never draw anything themselves:
//
//   tell('Bilal joined the room', 'friend')   a line in the news at the right edge
//   setStamina(0.4)                           the turquoise bar (1 is full)
//   setHunt({ level: 'hunted', area })        somebody is after the player
//   setHunt(undefined)                        it is over
//
// Nothing here is written in every picture.

/** seen: somebody has noticed. hunted: they come. fading: they lose you. */
export type HuntLevel = 'seen' | 'hunted' | 'fading';
export interface Hunt {
  level: HuntLevel;
  /** Where they look for you: middle [x, z] and radius, metres. Drawn on the small map. */
  area?: { x: number; z: number; r: number } | undefined;
  /** One short line: "The guard has seen you". */
  why?: string | undefined;
}

interface HudState {
  /** The key is held (or was until a moment ago): everything is shown. */
  recalled: boolean;
  feed: readonly FeedLine[];
  /** 0..1; full means that the bar is away. */
  stamina: number;
  hunt: Hunt | undefined;
  /** Why the notices of this visit came, oldest first. */
  reasons: readonly string[];
}

export const useHudStore = create<HudState>(() => ({
  recalled: false,
  feed: [],
  stamina: 1,
  hunt: undefined,
  reasons: [],
}));

let nextLine = 1;
/** One line of news. Said again while it stands there, it counts up. */
export function tell(text: string, sign: FeedSign = 'note', stay = STAY_MS) {
  const now = performance.now();
  nextLine += 1;
  useHudStore.setState((s) => ({
    feed: told(swept(s.feed, now), text, sign, now, nextLine, stay),
  }));
}

/** The stamina bar; steps smaller than a hundredth are not told. */
export function setStamina(value: number) {
  const next = Math.round(Math.max(0, Math.min(1, value)) * 100) / 100;
  if (next !== useHudStore.getState().stamina)
    useHudStore.setState({ stamina: next });
}

export function setHunt(hunt: Hunt | undefined) {
  const old = useHudStore.getState().hunt;
  if (
    old?.level === hunt?.level &&
    old?.why === hunt?.why &&
    old?.area?.x === hunt?.area?.x &&
    old?.area?.z === hunt?.area?.z &&
    old?.area?.r === hunt?.area?.r
  )
    return;
  useHudStore.setState({ hunt });
}

let keyDown = false;
let shownUntil = 0;
let later: ReturnType<typeof setTimeout> | undefined;
function settle() {
  clearTimeout(later);
  const now = performance.now();
  const on = keyDown || shownUntil > now;
  if (on !== useHudStore.getState().recalled)
    useHudStore.setState({ recalled: on });
  if (!keyDown && shownUntil > now)
    later = setTimeout(settle, shownUntil - now + 10);
}
/** The key that calls everything back goes down or up; let go, all stays a moment. */
export function recallKey(down: boolean, afterMs: number) {
  if (keyDown && !down)
    shownUntil = Math.max(shownUntil, performance.now() + afterMs);
  keyDown = down;
  settle();
}
/** Everything is shown for a while: at the start of a visit. */
export function showAllFor(ms: number) {
  shownUntil = Math.max(shownUntil, performance.now() + ms);
  settle();
}
