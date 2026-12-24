import { duffLevel } from '../systems/duff-control';
import { isPrayerPlace } from '../world/quiet-places';
import { usePlayerStore } from './player-store';
import { useWorldStore } from './world-store';

/** The player stands where people pray. */
export const inPrayerPlace = (): boolean => {
  const [x, , z] = usePlayerStore.getState().position;
  return isPrayerPlace(useWorldStore.getState().location.spaceId, x, z);
};
/** No duff and no radio now: a prayer place, the Quran, Jummah. */
export const quietNow = (): boolean => duffLevel() === 0 || inPrayerPlace();
