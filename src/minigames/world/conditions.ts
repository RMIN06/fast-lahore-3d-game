import {
  weatherAtOnce,
  keepWeather,
  restoreWeather,
} from '../../state/weather-store';
import { pretend, showPower, stopPretending } from '../../state/pretend';
import type { PowerZone } from '../../state/pretend';
import type { Weather } from '../../systems/weather';

/** What a game wants the campus to look like while it runs. */
export interface Conditions {
  /** Hour of the sky and the lamps (minutes after midnight). */
  minutes?: number;
  weather?: Weather;
  /** The game clock waits. */
  hold?: boolean;
  /** Nobody else is about. */
  empty?: boolean;
  power?: PowerZone[];
}

/**
 * Shows other conditions at once; the function it returns brings the real ones
 * back exactly as they were, also when it is called twice.
 */
export function pretendNow(conditions: Conditions): () => void {
  const kept = keepWeather();
  const changed =
    conditions.weather !== undefined || conditions.minutes !== undefined;
  Object.assign(pretend, conditions);
  showPower();
  if (changed) weatherAtOnce();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    stopPretending();
    if (changed) restoreWeather(kept);
  };
}
