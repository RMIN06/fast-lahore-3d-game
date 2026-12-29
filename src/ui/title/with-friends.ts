import { useEffect } from 'react';
import { useFriendsStore } from '../../multiplayer/open';
import { usePlayerStore } from '../../state/player-store';

/** "Play with friends" was chosen in the menu: the room opens once one stands on the campus. */
let wanted = false;
export const wishForFriends = (on: boolean) => {
  wanted = on;
};
export const wishesForFriends = () => wanted;

/** Mounted in the game beside the button for friends; opens it once. */
export function FriendsWish() {
  const standing = usePlayerStore((s) => s.ready);
  useEffect(() => {
    if (!standing || !wanted) return;
    wanted = false;
    void useFriendsStore.getState().open();
  }, [standing]);
  return null;
}
