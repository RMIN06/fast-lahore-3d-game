import type { Vec2 } from '../types/campus';
import { sunTimes } from './time';

// Rules of the soundscape, pure and tested: which birds call at which hour,
// how a wall or a closed room dulls the outside, what echo a place has.
// src/world/audio-director.ts feeds them the game state.

const bump = (x: number, from: number, peak: number, to: number) => {
  if (x <= from || x >= to) return 0;
  const t = x < peak ? (x - from) / (peak - from) : (to - x) / (to - peak);
  return t * t * (3 - 2 * t);
};
const plateau = (x: number, from: number, to: number, ramp: number) =>
  Math.max(0, Math.min(1, (x - from) / ramp, (to - x) / ramp));

export const BIRDS = [
  'sparrow',
  'myna',
  'crow',
  'bulbul',
  'dove',
  'kite',
  'parakeet',
] as const;
export type Bird = (typeof BIRDS)[number];

/**
 * Bird calls per minute around the listener. Dawn: sparrows and bulbuls lead.
 * Day: a thin mix, doves, and a kite high up around noon. Late afternoon:
 * crows and mynas gather noisily to roost. Night: nothing.
 */
export function birdCalls(
  minutes: number,
  into: Record<Bird, number>,
): Record<Bird, number> {
  const { rise, set } = sunTimes();
  const dawn = bump(minutes, rise - 55, rise + 5, rise + 120);
  const day = plateau(minutes, rise, set, 60);
  const dusk = bump(minutes, set - 150, set - 20, set + 35);
  into.sparrow = 13 * dawn + 4.5 * day + 3 * dusk;
  into.bulbul = 9 * dawn + 1.8 * day + 1.5 * dusk;
  into.myna = 6 * dawn + 2.6 * day + 11 * dusk;
  into.crow = 3 * dawn + 1 * day + 13 * dusk;
  into.dove = 2.5 * dawn + 2.2 * day * (1 - dusk);
  into.kite = 0.8 * plateau(minutes, 9 * 60, 16.5 * 60, 60);
  into.parakeet = 1.5 * dawn + 0.15 * day + 2.5 * dusk;
  return into;
}

/** Vehicles per minute on the street outside the wall. */
export function trafficRate(day: number, minutes: number): number {
  const h = minutes / 60;
  const base =
    0.25 +
    0.9 * plateau(h, 6, 24, 1.5) +
    0.8 * bump(h, 6.8, 8.3, 10.5) +
    1 * bump(h, 15, 17.8, 21.5);
  return (day === 6 ? 0.6 : 1) * base * 2.2;
}

export type SpaceKind =
  'garden' | 'corridor' | 'hall' | 'atrium' | 'room' | 'library';

export interface Spot {
  indoors: boolean;
  roomKind?: string | undefined;
  /** Not in a room: which part of the building. */
  part?: 'corridor' | 'hall' | 'atrium' | 'stairs' | undefined;
}
/** Which echo a spot has. */
export function echoOf(spot: Spot): SpaceKind {
  if (!spot.indoors) return 'garden';
  switch (spot.roomKind) {
    case undefined:
      return spot.part === 'stairs' ? 'hall' : (spot.part ?? 'corridor');
    case 'library':
      return 'library';
    case 'auditorium':
    case 'cafe':
    case 'open_seating':
    case 'parking':
      return 'hall';
    default:
      return 'room';
  }
}

/** How the outside sounds from here: low-pass (Hz) and loudness. */
export interface Muffle {
  cutoff: number;
  gain: number;
}
/**
 * Outdoors nothing is muffled. Indoors walls leave only the lows; near an
 * entrance more comes in. Basements hear almost nothing.
 */
export function muffle(
  indoors: boolean,
  doorDistance: number,
  level: number,
  into: Muffle,
): Muffle {
  if (!indoors) {
    into.cutoff = 20000;
    into.gain = 1;
    return into;
  }
  const open = level === 0 ? Math.exp(-Math.max(0, doorDistance - 1) / 5) : 0;
  into.cutoff = 480 * Math.pow(12, open);
  into.gain = (level < 0 ? 0.12 : 0.3) + 0.5 * open;
  return into;
}

/** Air takes the highs of far sounds: low-pass (Hz) at a distance (m). */
export const airCutoff = (distance: number) =>
  Math.max(900, 19000 * Math.exp(-distance / 75));

/** Does the straight line from a to b cross the outline? (sound shadow) */
export function crosses(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  outline: readonly Vec2[],
): boolean {
  const dx = bx - ax,
    dz = bz - az;
  for (let i = 0; i < outline.length; i += 1) {
    const [px, pz] = outline[i]!;
    const [qx, qz] = outline[(i + 1) % outline.length]!;
    const ex = qx - px,
      ez = qz - pz;
    const det = dx * ez - dz * ex;
    if (Math.abs(det) < 1e-9) continue;
    const t = ((px - ax) * ez - (pz - az) * ex) / det;
    const u = ((px - ax) * dz - (pz - az) * dx) / det;
    if (t > 0.001 && t < 0.999 && u >= 0 && u <= 1) return true;
  }
  return false;
}

/** Loudness that reaches exactly 0 at `far`, so a source can be switched off. */
export function reach(distance: number, far: number): number {
  const t = Math.max(0, Math.min(1, (far - distance) / (far * 0.35)));
  return t * t * (3 - 2 * t);
}

/** Random events: true about `perMinute` times a minute when asked every dt. */
export const due = (perMinute: number, dt: number, random: number) =>
  random < 1 - Math.exp((-perMinute * dt) / 60);

/** `strength` 0..1 of a hit to loudness (0.7 is the recorded level). */
export const hitGain = (strength: number) =>
  Math.pow(Math.max(0, Math.min(1, strength)) / 0.7, 1.35);
/** ... and to brightness: gentle hits are duller. */
export const hitCutoff = (strength: number) =>
  1500 * Math.pow(13, Math.max(0, Math.min(1, strength)));

/**
 * Player movement in the air, from the height of the feet each frame: tells
 * when to play the push-off and the landing (and how hard it was).
 */
export class AirWatch {
  private y = 0;
  private top = 0;
  private flying = false;
  private ready = false;
  /** Seconds without up or down movement while in the air. */
  private still = 0;

  reset() {
    this.ready = false;
    this.flying = false;
  }
  /** 'jump', 'land' or undefined; `drop` is then the height fallen (m). */
  drop = 0;
  update(
    y: number,
    dt: number,
    jumpHeld: boolean,
  ): 'jump' | 'land' | undefined {
    if (!this.ready || dt <= 0) {
      this.y = this.top = y;
      this.ready = true;
      return undefined;
    }
    const speed = (y - this.y) / Math.max(dt, 1e-3);
    this.y = y;
    if (Math.abs(speed) > 30) {
      // A teleport, not a flight.
      this.flying = false;
      this.top = y;
      return undefined;
    }
    if (!this.flying) {
      // While falling, remember where the fall began.
      if (speed > -0.5) this.top = y;
      this.still = 0;
      if (speed > 1.6 && jumpHeld) {
        this.flying = true;
        return 'jump';
      }
      if (speed < -2.4) this.flying = true; // walked off an edge
      return undefined;
    }
    this.top = Math.max(this.top, y);
    // At the top of a jump this lasts 0.05 s; longer means standing on something.
    this.still = Math.abs(speed) < 0.25 ? this.still + dt : 0;
    if ((speed > -0.25 && y < this.top - 0.12) || this.still > 0.12) {
      this.flying = false;
      this.drop = this.top - y;
      this.top = y;
      return 'land';
    }
    return undefined;
  }
}
