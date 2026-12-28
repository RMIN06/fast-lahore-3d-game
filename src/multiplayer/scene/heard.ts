import type { Peer, Sample } from '../protocol';
import { useRoomStore, wire } from '../store';

// The newest place of every friend, kept from the moment the code is there. The
// friends are drawn a little later, on a slow computer some seconds, and whoever
// stands still or sits in his car says it only once.

const heard = new Map<string, Sample>();

wire.onMoves((id, samples) => {
  const last = samples.at(-1);
  if (last) heard.set(id, last);
});
// The welcome of a room, also after a lost line, brings newer places than these.
useRoomStore.subscribe((s, before) => {
  if (s.status === 'in' && before.status !== 'in') heard.clear();
});

/** Where he was when he said it last, as far as this page knows. */
export const lastOf = (peer: Peer): Sample | undefined =>
  heard.get(peer.id) ?? peer.last;
