import type { MiniGameId } from '../../minigames/schema';
import { useAppStore } from '../../state/app-store';
import {
  friendsFirst,
  useMiniGameStore,
  venueHere,
} from '../../state/minigame-store';
import { useGuideStore } from '../../state/guide-store';
import { useTaskStore } from '../../state/task-store';
import { useFriendsStore } from '../open';
import { placesOf, SHARED_GAMES } from '../games';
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

/** Out of a game of your own, and to the place of this one. */
function goThere(game: MiniGameId) {
  const { active, exit } = useMiniGameStore.getState();
  if (active) exit();
  // Whoever is still elsewhere at the start is brought by SharedGameHost.
  if (!venueHere(game).venue) useGuideStore.getState().goNow(game);
}

/** Your own start screen of a game that is offered. */
export function openLobby(game: MiniGameId) {
  goThere(game);
  useFriendsStore.setState({ lobby: true, view: undefined });
}

/** Leader only: the start screen opens for him, the others are asked. */
export function offerToAll(game: MiniGameId, mode: string) {
  const shared = SHARED_GAMES.find((g) => g.id === game);
  if (!shared) return;
  useRoomStore.getState().offerGame(game, mode, shared.sides, placesOf(game));
  openLobby(game);
}
