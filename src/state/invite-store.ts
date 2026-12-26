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
  /** Whoever has let it pass is not asked again in this visit. */
  once?: boolean;
}
/** How long an offer stays (ms), and how long the same one then keeps quiet. */
export const INVITE_MS = 12_000,
  QUIET_MS = 10 * 60_000;

const shown = new Map<string, number>();
/** Offers that were taken: these may come again after a while. */
const taken = new Set<string>();
/** No offer comes before this time (ms). */
let restUntil = 0;

interface InviteState {
  invite: Invite | undefined;
  /** Something is going on that nobody should be called away from. */
  hushed: boolean;
  /** False at the time of Jummah, while hushed, when another offer is up, or this one was shown a short while ago. */
  offer: (invite: Invite, now?: number) => boolean;
  accept: () => void;
  dismiss: () => void;
  /** Silence, also for the offer that is up; or offers may come again. */
  hush: (on: boolean) => void;
  /** Silence for so many ms from now, for a moment somebody should enjoy. */
  rest: (ms: number, now?: number) => void;
}
export const useInviteStore = create<InviteState>((set, get) => ({
  invite: undefined,
  hushed: false,
  offer: (invite, now = Date.now()) => {
    const last = shown.get(invite.id);
    // At the time of Jummah nobody is called away; the offer may come again later.
    if (atJummah(gameClock.day, gameClock.minutes)) return false;
    if (get().hushed || now < restUntil) return false;
    if (get().invite || (last !== undefined && now - last < QUIET_MS))
      return false;
    if (invite.once && last !== undefined && !taken.has(invite.id))
      return false;
    shown.set(invite.id, now);
    taken.delete(invite.id);
    set({ invite });
    return true;
  },
  accept: () => {
    const { invite } = get();
    set({ invite: undefined });
    if (invite) taken.add(invite.id);
    invite?.accept();
  },
  dismiss: () => set({ invite: undefined }),
  hush: (hushed) => {
    if (hushed !== get().hushed)
      set(hushed ? { hushed, invite: undefined } : { hushed });
  },
  rest: (ms, now = Date.now()) => {
    restUntil = Math.max(restUntil, now + ms);
  },
}));

/** Tests, and a new game: every offer may come again. */
export const resetInvites = (): void => {
  shown.clear();
  taken.clear();
  restUntil = 0;
  useInviteStore.setState({ invite: undefined });
};
