import type { Weather } from '../systems/weather';
import { air } from '../realism/atmosphere';
import { gameClock } from './clock-store';

// A game may show another hour, weather or a power cut. Nothing of the real
// state is touched: the clock, the weather report and the player's choice stay
// as they are underneath, so ending the game brings everything back exactly.

/** One part of the campus that has its own fuse box. */
export interface PowerZone {
  x: number;
  z: number;
  /** 0 dark .. 1 lit. */
  on: number;
}

interface Pretend {
  /** Hour of the sky, lamps and ambience (minutes after midnight). */
  minutes?: number | undefined;
  weather?: Weather | undefined;
  /** The game clock waits, and goes on where it was. */
  hold: boolean;
  /** Everybody has gone home: no crowd is drawn or heard. */
  empty: boolean;
  /** At most four; a lamp belongs to the nearest one. */
  power: PowerZone[];
}

export const pretend: Pretend = { hold: false, empty: false, power: [] };

/** The hour to draw and to hear; the clock itself may show another one. */
export const skyMinutes = (): number => pretend.minutes ?? gameClock.minutes;

/** 0..1: does a lamp here have power? */
export function powerAt(x: number, z: number): number {
  let best = Infinity,
    on = 1;
  for (const p of pretend.power) {
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < best) {
      best = d;
      on = p.on;
    }
  }
  return on;
}

/** Hands the zones to the lamp globes and lit windows; call after a change. */
export function showPower(): void {
  air.uPower.value.forEach((slot, i) => {
    const p = pretend.power[i];
    if (p) slot.set(p.x, p.z, p.on, 1);
    else slot.set(0, 0, 1, 0);
  });
}

/** Back to the real world. */
export function stopPretending(): void {
  pretend.minutes = undefined;
  pretend.weather = undefined;
  pretend.hold = false;
  pretend.empty = false;
  pretend.power = [];
  showPower();
  air.uTorch.value.set(0, -1000, 0, 0);
}
