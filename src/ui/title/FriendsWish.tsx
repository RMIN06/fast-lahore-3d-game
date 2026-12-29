import { useEffect } from 'react';
import { useFriendsStore } from '../../multiplayer/open';
import { usePlayerStore } from '../../state/player-store';
import { takeFriendsWish } from './with-friends';

/** Part of the game, not of the menu: opens the room that was chosen there, once. */
export function FriendsWish() {
  const standing = usePlayerStore((s) => s.ready);
  useEffect(() => {
    if (standing && takeFriendsWish()) void useFriendsStore.getState().open();
  }, [standing]);
  return null;
}
