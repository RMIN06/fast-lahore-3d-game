import { create } from 'zustand';
import { atJummah } from '../systems/prayer-times';
import { gameClock } from './clock-store';

// A short offer on the screen: "It's raining. Try Rain dash?" Y accepts it,
// otherwise it goes away. One at a time; an ignored one does not come back soon.

export interface Invite {
  id: string;
  title: string;
  text: string;
  accept: () => void;
}
/** How long an offer stays (ms), and how long the same one then keeps quiet. */
export const INVITE_MS = 12_000,
  QUIET_MS = 10 * 60_000;

const shown = new Map<string, number>();

interface InviteState {
  invite: Invite | undefined;
  /** False at the time of Jummah, when another offer is up, or this one was shown a short while ago. */
  offer: (invite: Invite, now?: number) => boolean;
  accept: () => void;
  dismiss: () => void;
}
export const useInviteStore = create<InviteState>((set, get) => ({
  invite: undefined,
  offer: (invite, now = Date.now()) => {
    const last = shown.get(invite.id);
    // At the time of Jummah nobody is called away; the offer may come again later.
    if (atJummah(gameClock.day, gameClock.minutes)) return false;
    if (get().invite || (last !== undefined && now - last < QUIET_MS))
      return false;
    shown.set(invite.id, now);
    set({ invite });
    return true;
  },
  accept: () => {
    const { invite } = get();
    set({ invite: undefined });
    invite?.accept();
  },
  dismiss: () => set({ invite: undefined }),
}));

/** Tests, and a new game: every offer may come again. */
export const resetInvites = (): void => {
  shown.clear();
  useInviteStore.setState({ invite: undefined });
};
