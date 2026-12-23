import type { Campus } from '../types/campus';
import { isGateOpen, SUNRISE, SUNSET } from './time';
import { SLOTS } from './timetable';

// M12 audio logic (GAMEPLAY_SPEC §9), pure and testable: which ambience
// layers belong where and when, which surface footsteps sound on, and when cue
// events (Jummah, class bells) fire. The engine takes silence (all zeros) from
// this mix and shows it in the dev overlay; how loud each source really is, it
// works out from positions (src/world/audio-director.ts, audio-scene.ts).

export const LAYERS = [
  'birds',
  'crickets',
  'wind',
  'chatter',
  'hush',
  'room',
  'traffic',
  'court',
] as const;
export type Layer = (typeof LAYERS)[number];
export type Mix = Record<Layer, number>;

export type Surface =
  'grass' | 'paving' | 'tile' | 'stairs' | 'carpet' | 'asphalt' | 'clay';

export interface AudioPlace {
  /** Inside a building (and which room kind), or outdoors. */
  indoors: boolean;
  roomKind?: string | undefined;
  spaceId?: string | undefined;
  /** Outdoor area kinds/surfaces under the player. */
  areaKind?: string | undefined;
  areaSurface?: string | undefined;
  /** On a stair ramp. */
  onStairs?: boolean;
}

const silent = (): Mix => ({
  birds: 0,
  crickets: 0,
  wind: 0,
  chatter: 0,
  hush: 0,
  room: 0,
  traffic: 0,
  court: 0,
});

/** 0 at night → 1 in full day, with ~45-minute dawn and dusk ramps. */
export function daylight(minutes: number): number {
  const ramp = 45;
  if (minutes < SUNRISE - ramp || minutes > SUNSET + ramp) return 0;
  if (minutes < SUNRISE + ramp)
    return (minutes - (SUNRISE - ramp)) / (2 * ramp);
  if (minutes > SUNSET - ramp)
    return 1 - (minutes - (SUNSET - ramp)) / (2 * ramp);
  return 1;
}

/** Campus activity: busy 10–13, light morning and evening, quiet at night and Sundays. */
export function busyness(day: number, minutes: number): number {
  if (day === 6) return 0.05;
  const h = minutes / 60;
  const base =
    h < 7
      ? 0
      : h < 9
        ? (h - 7) / 2
        : h < 10
          ? 0.7
          : h < 13
            ? 1
            : h < 17
              ? 0.7
              : h < 20
                ? 0.7 - (h - 17) * 0.2
                : 0.05;
  return day === 5 ? base * 0.4 : base;
}

/**
 * Target gains (0..1) of each ambience layer for a place and time
 * ("audio changes with location/time", M12 acceptance).
 */
export function ambienceMix(
  place: AudioPlace,
  day: number,
  minutes: number,
): Mix {
  const mix = silent();
  const light = daylight(minutes);
  const busy = busyness(day, minutes);
  if (place.indoors) {
    mix.room = 0.35;
    if (place.roomKind === 'library') {
      mix.hush = 0.5;
      mix.room = 0.15;
    } else if (place.roomKind === 'cafe') mix.chatter = 0.25 + 0.55 * busy;
    else if (place.roomKind === 'recreation') mix.court = 0.4 * busy;
    else mix.chatter = 0.12 * busy;
    // Muffled outdoors through the walls.
    mix.birds = 0.08 * light;
    mix.crickets = 0.06 * (1 - light);
    return mix;
  }
  mix.birds = 0.55 * light;
  mix.crickets = 0.5 * (1 - light);
  mix.wind = 0.2 + 0.1 * (1 - light);
  mix.traffic = (place.areaKind === 'path' ? 0.45 : 0.2) * busy;
  if (place.areaKind === 'cafe' || place.areaKind === 'shop')
    mix.chatter = 0.2 + 0.5 * busy;
  if (place.areaKind === 'court' || place.areaKind === 'ground')
    mix.court = 0.15 + 0.45 * busy * light;
  return mix;
}

/** Footstep surface from where the player stands. */
export function footstepSurface(place: AudioPlace): Surface {
  if (place.onStairs) return 'stairs';
  if (place.indoors) return place.roomKind === 'library' ? 'carpet' : 'tile';
  switch (place.areaSurface) {
    case 'grass':
    case 'turf':
      return 'grass';
    case 'asphalt':
      return 'asphalt';
    case 'clay':
      return 'clay';
    case 'concrete':
    case 'paving':
      return 'paving';
    default:
      return place.areaKind === 'lawn' ? 'grass' : 'paving';
  }
}

export type CueId = 'jummah' | 'bell';

/**
 * Cue events between two clock readings (same or next day): the Jummah cue
 * when the Masjid-side gate opens (its `opens` rule in campus.json), and the
 * class bell at each slot start on teaching days.
 */
export function cuesBetween(
  campus: Campus,
  from: { day: number; minutes: number },
  to: { day: number; minutes: number },
): { cue: CueId; at: number; gateId?: string }[] {
  const out: { cue: CueId; at: number; gateId?: string }[] = [];
  if (from.day !== to.day || to.minutes < from.minutes) return out; // time jumps: no cues
  if (to.minutes - from.minutes > 5) return out;
  for (const gate of campus.gates)
    if (
      gate.opens &&
      !isGateOpen(gate, from.day, from.minutes) &&
      isGateOpen(gate, to.day, to.minutes)
    )
      out.push({ cue: 'jummah', at: to.minutes, gateId: gate.id });
  if (to.day <= 4)
    for (const s of SLOTS)
      if (from.minutes < s.from && to.minutes >= s.from)
        out.push({ cue: 'bell', at: s.from });
  return out;
}

/** Step length (m) per footstep at a speed (walking vs running cadence). */
export const strideFor = (speed: number) => (speed > 3 ? 1.6 : 0.75);

/** Final gain of a bus: master × group (settings, 0..1 each). */
export const busGain = (master: number, group: number) =>
  Math.max(0, Math.min(1, master * group));
