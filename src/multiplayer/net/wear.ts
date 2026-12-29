import type { Avatar } from '../../systems/save';
import { firstColour } from '../../systems/wardrobe';
import type { Peer, PeerLook } from '../protocol';
import type { Note } from './notes';

// Clothes in a room. The server and older players know six colours and nothing
// else, so everybody comes in with the nearest of them, and a note brings the
// real clothes after it. Whoever does not know the note sees the nearest colour.

export type WearNote = Extract<Note, { k: 'wear' }>;

/** What the server gets of a look. */
export const lookOnLine = ({ body, skinTone, hair, outfitColor }: Avatar) => ({
  body,
  skinTone,
  hair,
  outfitColor: firstColour(outfitColor),
});

export const wearNote = ({ outfitColor, wear }: Avatar): WearNote => ({
  k: 'wear',
  color: outfitColor,
  wear: wear ?? {},
});

/** Remembers what each friend wears and puts it on him, whatever the server says of him later. */
export class Wardrobe {
  private readonly worn = new Map<string, WearNote>();

  hear(id: string, note: WearNote): void {
    this.worn.set(id, note);
  }
  forget(id: string): void {
    this.worn.delete(id);
  }
  clear(): void {
    this.worn.clear();
  }
  dress(peer: Peer): Peer {
    const note = this.worn.get(peer.id);
    if (!note) return peer;
    const look: PeerLook = {
      ...peer.look,
      outfitColor: note.color,
      wear: note.wear,
    };
    return { ...peer, look };
  }
}

/** Somebody who came in, or came back after a lost line, does not know your clothes yet. */
export const isNew = (known: Peer | undefined, now: Peer): boolean =>
  !now.away && (!known || known.away);
