import { usePlayerStore } from '../../state/player-store';
import { useWorldStore } from '../../state/world-store';
import { loadedCampus } from '../../world/campus';
import { placeName } from '../../world/places';

/** Where the player is, in a few words: "CS Lab 1, CS Dept" or "Love Garden". */
export function whereNow(): string {
  const { buildingId, roomName } = useWorldStore.getState().location;
  const block = loadedCampus.campus.buildings.find(
    (b) => b.id === buildingId,
  )?.label;
  if (block) return roomName ? `${roomName}, ${block}` : block;
  const [x, , z] = usePlayerStore.getState().position;
  return placeName(x, z);
}
