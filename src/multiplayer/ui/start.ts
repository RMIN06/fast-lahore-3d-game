import type { MiniGameId } from '../../minigames/schema';
import { useAppStore } from '../../state/app-store';
import { friendsFirst, useMiniGameStore } from '../../state/minigame-store';
import { useTaskStore } from '../../state/task-store';
import { useFriendsStore } from '../open';
import { useRoomStore } from '../store';

// In a room every way into a game (E, a seat, the phone, a card) comes here
// first: the leader offers it to everybody, the others ask the leader.

/** A game that was started somewhere. True: this card has it now. */
export function askFriends(game: MiniGameId, mode: string): boolean {
  const { status, peers } = useRoomStore.getState();
  if (status !== 'in' || !peers.some((p) => !p.away)) return false;
  useAppStore.getState().setOverlay(null);
  useFriendsStore.setState({ view: 'start', wish: { game, mode } });
  return true;
}

/** The game for one, as without a room. */
export function playAlone(game: MiniGameId, mode: string) {
  const take = friendsFirst.current;
  friendsFirst.current = undefined;
  const why = useMiniGameStore.getState().start(game, mode);
  friendsFirst.current = take;
  if (why) useTaskStore.getState().notify(why);
}
