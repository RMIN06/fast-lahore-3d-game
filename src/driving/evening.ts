import type { PerspectiveCamera } from 'three';
import evening from '../../data/details/evening.json';
import { placeAt } from '../minigames/world/data';
import { gameClock } from '../state/clock-store';
import { useMiniGameStore } from '../state/minigame-store';
import { inWedge, wedge } from '../realism/plants-lod';
import { parseTime } from '../systems/time';
import { loadedCampus } from '../world/campus';
import type { Fleet, Parked } from './fleet';
import type { MakePart } from './parts';

// In the evening most cars of the car park drive home (data/details/evening.json). Nobody sees one
// vanish: it goes, and comes back in the morning, while the player looks elsewhere. Only when the
// clock was set to another hour does everything change at once.

/** Seconds between two looks, and cars that may change in one of them. */
const EVERY = 0.5,
  FEW = 3;
/** The clock was set, not passed: more minutes than this from one look to the next. */
const LEAP = 25;
/** So near nothing changes, wherever the player looks (m). */
const NEAR = 12;
/** Half a car with its shadow (m). */
const REACH = 7;
const DAY = 24 * 60;

export interface Hours {
  /** Drives home at this minute of the day; undefined: stays all night. */
  leave: number;
  back: number;
}
const span = ([from, to]: string[], k: number) => {
  const a = parseTime(from!)!;
  return a + (parseTime(to!)! - a) * k;
};
/** An even number from 0 to 1 that belongs to a place, always the same. */
const share = (x: number, z: number, salt: number): number => {
  const v = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453;
  return v - Math.floor(v);
};

/** The hours of the car that parks at (x, z); undefined: it stays all night. */
export function hoursOf(x: number, z: number): Hours | undefined {
  if (share(x, z, 0) < evening.stay) return undefined;
  return {
    leave: span(evening.leave, share(x, z, 1)),
    back: span(evening.back, share(x, z, 2)),
  };
}

export const isAway = (h: Hours, minutes: number): boolean =>
  minutes >= h.leave || minutes < h.back;

/** Those that drive home, with their hours. */
export function commuters(
  parked: readonly Parked[],
  keep: readonly { x: number; z: number; within: number }[],
): Map<Parked, Hours> {
  const out = new Map<Parked, Hours>();
  for (const p of parked) {
    if (p.field === undefined || p.kind === 'bike') continue;
    if (keep.some((k) => Math.hypot(p.x - k.x, p.z - k.z) < k.within)) continue;
    const hours = hoursOf(p.x, p.z);
    if (hours) out.set(p, hours);
  }
  return out;
}

export const evenings: MakePart = ({ fleet }) => {
  const keep = evening.keep.map(({ within, ref, aside }) => {
    const [x, , z] = placeAt(loadedCampus.campus, {
      ref,
      aside: [aside[0]!, aside[1]!],
    });
    return { x, z, within };
  });
  const list = [...commuters(fleet.parked, keep)];
  let wait = 0,
    last: number | undefined;
  const bring = (f: Fleet, p: Parked) => {
    if (p.away && f.placeFree(p)) f.back(p.id);
  };
  return {
    update(dt, { camera }) {
      if ((wait -= dt) > 0) return;
      wait = EVERY;
      // A game keeps the car park as it found it.
      if (useMiniGameStore.getState().active) return;
      const { minutes } = gameClock,
        gone = last === undefined ? DAY : Math.abs(minutes - last),
        leap = Math.min(gone, last === undefined ? DAY : DAY - gone) > LEAP;
      last = minutes;
      const e = camera.matrixWorld.elements,
        flat = Math.hypot(e[8]!, e[10]!) || 1,
        lens = camera as PerspectiveCamera,
        half = wedge(lens.fov / lens.zoom, lens.aspect, -e[9]!);
      let few = leap ? Infinity : FEW;
      for (const [p, hours] of list) {
        if (few <= 0) break;
        const away = isAway(hours, minutes);
        // Driven, pushed, or already as it should be.
        if (away === p.gone || (p.gone && !p.away)) continue;
        if (away && fleet.moved.has(p)) continue;
        const dx = p.x - e[12]!,
          dz = p.z - e[14]!;
        if (
          !leap &&
          (Math.hypot(dx, dz) < NEAR ||
            inWedge(dx, dz, REACH, -e[8]! / flat, -e[10]! / flat, half))
        )
          continue;
        if (away) fleet.sendAway(p);
        else bring(fleet, p);
        few -= 1;
      }
      fleet.fresh();
    },
    home(id) {
      if (id !== undefined) return;
      for (const [p] of list) if (p.away) fleet.back(p.id);
      last = undefined;
      wait = 0;
    },
    dispose() {
      this.home();
    },
  };
};
