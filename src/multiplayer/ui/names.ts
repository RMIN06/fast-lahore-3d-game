import { useRoomStore } from '../store';

/** What a player is called on this screen. */
export function useNameOf() {
  const peers = useRoomStore((s) => s.peers);
  const you = useRoomStore((s) => s.you);
  return (id: string) =>
    id === you ? 'You' : (peers.find((p) => p.id === id)?.name ?? 'Somebody');
}

/** The leader by name, also for himself. */
export const useLeaderName = (): string =>
  useRoomStore(
    (s) => s.peers.find((p) => p.id === s.leader)?.name ?? 'The leader',
  );
