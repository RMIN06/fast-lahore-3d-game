// Friends of the room on the large map. The code of the rooms is only fetched when
// somebody plays together, so it lends its list here (src/multiplayer/), and without
// a room there is none.

export interface FriendOnMap {
  id: string;
  name: string;
  /** x and z in metres. */
  at: readonly [number, number];
}
export const mapFriends: { read?: (() => readonly FriendOnMap[]) | undefined } =
  {};
