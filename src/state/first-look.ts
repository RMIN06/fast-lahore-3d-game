import { npcCurtain, useNpcStore } from './npc-store';
import { usePlayerStore } from './player-store';

// On a slow line play begins before the people of the campus are ready. Nobody should
// appear out of nothing in front of the player then: those who would stand in the first
// view wait until it has changed, or for a few seconds at most.

/** Nearer than this it would be noticed (m). */
const NEAR = 30;
/** Half the width of the view, and a little more (rad). */
const VIEW = (62 * Math.PI) / 180;
/** The first view is over when the player has turned or walked this far. */
const TURNED = (110 * Math.PI) / 180,
  WALKED = 15;
const LONGEST_MS = 10_000;

export interface Look {
  x: number;
  z: number;
  /** 0 looks towards -z; grows to the left. */
  yaw: number;
}

const between = (a: number, b: number) =>
  Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** Would somebody at this place appear in front of the eyes? */
export const inFirstView = (look: Look, x: number, z: number): boolean => {
  const dx = x - look.x,
    dz = z - look.z;
  return (
    Math.hypot(dx, dz) < NEAR && between(Math.atan2(-dx, -dz), look.yaw) < VIEW
  );
};
export const isOver = (look: Look, now: Look): boolean =>
  between(look.yaw, now.yaw) > TURNED ||
  Math.hypot(now.x - look.x, now.z - look.z) > WALKED;

const here = (): Look => {
  const { position, yaw } = usePlayerStore.getState();
  return { x: position[0], z: position[2], yaw };
};

let opened = false;
/** Has the loading page gone, so that the player sees the campus? */
export const viewIsOpen = (): boolean => opened;

/** Call it when play begins; does nothing when the people are there already. */
export function keepFirstView(): void {
  opened = true;
  if (useNpcStore.getState().status !== 'loading') return;
  if (npcCurtain.current) return;
  const first = here();
  let since: number | undefined;
  const curtain = ([x, , z]: readonly [number, number, number]) => {
    // Asked for the first time when the people are there.
    since ??= performance.now();
    if (performance.now() - since > LONGEST_MS || isOver(first, here())) {
      if (npcCurtain.current === curtain) npcCurtain.current = undefined;
      return false;
    }
    return inFirstView(first, x, z);
  };
  npcCurtain.current = curtain;
}
