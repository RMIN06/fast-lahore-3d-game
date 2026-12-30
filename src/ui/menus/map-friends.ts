// Friends of the room on the large and the round map. The code of the rooms is only
// fetched when somebody plays together, so it lends its list here (src/multiplayer/),
// and without a room there is none.

export interface FriendOnMap {
  id: string;
  name: string;
  /** As in the list of the room and over his head. */
  colour: string;
  /** x and z in metres. */
  at: readonly [number, number];
  /** Height of the feet (m). */
  y: number;
  /** His page is not looked at now. */
  away: boolean;
}
export const mapFriends: { read?: (() => readonly FriendOnMap[]) | undefined } =
  {};
