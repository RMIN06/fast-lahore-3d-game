import { create } from 'zustand';
import type { Match, Member, TurnPick } from '../protocol';
import { parseHelp } from '../../ui/keys-parse';
import type { Team } from './rally-rules';

// Who is next. In a team everybody has his turn in order; the captain can put
// somebody else in, and the order goes on from there. The room server sends the
// picks to all in the same order as the moves of the game, so everybody counts
// the same. A game only says what `turn` it is.

/** `at`: which turn it is. `n`: how many of the team have played before it. */
export function placeFor(
  picks: Match['picks'],
  team: Team,
  role: TurnPick['role'],
  at: number,
  n: number,
  size: number,
): number {
  let place = n;
  for (const p of picks ?? [])
    if (p.team === team && p.role === role && p.from <= at)
      place = p.who + n - p.n;
  return ((place % size) + size) % size;
}

/** What the sign on the screen says about the turns. */
export interface TurnSign {
  now: string;
  next: string | undefined;
  /** Your own part in it. */
  you: 'now' | 'next' | undefined;
  /** For the captain: whom he can put in. */
  pick?: {
    /** "bowls", "bats", "plays" */
    does: string;
    order: Omit<TurnPick, 'who'>;
    /** The one who would play then. */
    who: number;
    size: number;
    /** False in the middle of a ball: it is sent after it. */
    open: boolean;
  };
}

/**
 * The part of the help sentence that names no key: your team, your place, when
 * you play. The bar of keys (src/ui/KeysBar.tsx) leaves it out.
 */
export const notesOf = (help: string): string =>
  help
    .split(/ · |(?<=\.) (?=\p{Lu})/u)
    .filter((part) => !/^Esc /.test(part) && !parseHelp(part).length)
    .join(' · ');

interface TurnState {
  sign: TurnSign | undefined;
  note: string;
  /** The members of the own team, for the names. */
  team: readonly Member[];
  /** Chosen by the captain, not sent yet. */
  wanted: number | undefined;
}
export const useTurnStore = create<TurnState>(() => ({
  sign: undefined,
  note: '',
  team: [],
  wanted: undefined,
}));

/** The next one of the team after the one who is chosen now. */
export function chooseNext() {
  const { sign, wanted } = useTurnStore.getState();
  if (!sign?.pick || sign.pick.size < 2) return;
  const { who, size } = sign.pick;
  useTurnStore.setState({ wanted: ((wanted ?? who) + 1) % size });
}

const same = (a: TurnSign | undefined, b: TurnSign | undefined) =>
  JSON.stringify(a) === JSON.stringify(b);

/** Shows the sign of a game, and sends what the captain has chosen. */
export function showTurn(
  sign: TurnSign | undefined,
  match: Match,
  you: string,
  send: (pick: TurnPick) => void,
) {
  const state = useTurnStore.getState();
  const mine = match.captains.indexOf(you);
  const shown =
    sign && (mine < 0 || sign.pick?.order.team !== mine)
      ? { ...sign, pick: undefined }
      : sign;
  if (!same(state.sign, shown))
    useTurnStore.setState({ sign: shown, team: match.teams[mine] ?? [] });
  const { wanted } = state;
  if (wanted === undefined) return;
  if (!shown?.pick) useTurnStore.setState({ wanted: undefined });
  else if (shown.pick.open) {
    useTurnStore.setState({ wanted: undefined });
    if (wanted !== shown.pick.who) send({ ...shown.pick.order, who: wanted });
  }
}
export function showNote(note: string) {
  if (useTurnStore.getState().note !== note) useTurnStore.setState({ note });
}
export const hideTurn = () =>
  useTurnStore.setState({ sign: undefined, note: '', wanted: undefined });

/** "You bowl", "Ali bowls". */
export const does = (name: string, verb: string) =>
  name === 'You' ? `You ${verb}` : `${name} ${verb}s`;
