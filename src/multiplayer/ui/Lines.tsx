import { useEffect, useState } from 'react';
import { useAppStore } from '../../state/app-store';
import { useMiniGameStore } from '../../state/minigame-store';
import { useTutorialStore } from '../../tutorials/store';
import { keepsKey } from '../../ui/arrow-focus';
import { isIn } from '../games/court';
import { useFriendsStore } from '../open';
import type { Match, Offer } from '../protocol';
import { useSideStore } from '../side';
import { useRoomStore } from '../store';
import {
  escStops,
  offerLine,
  teamsLine,
  viewersLine,
  waitsFor,
} from './lobby-rules';
import { useLeaderName, useNameOf } from './names';
import { openLobby } from './start';
import { stopWatching, useWatchable } from './watching';
import { gameWords } from './words';

// The small lines at the edge: one thing each, with its key.

/** Keys that answer a line, before the campus or a game hears them. */
function useAnswers(answers: Partial<Record<string, () => void>>) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || keepsKey(e)) return;
      const act = answers[e.code];
      if (!act) return;
      e.preventDefault();
      e.stopPropagation(); // Y also accepts what the campus offers
      act();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });
}

/** The leader has a game for all, and your start screen is closed. `keys`: nothing else needs them. */
export function OfferLine({ offer, keys }: { offer: Offer; keys: boolean }) {
  const you = useRoomStore((s) => s.you)!;
  const leads = useRoomStore((s) => s.leader === s.you);
  const peers = useRoomStore((s) => s.peers);
  const films = useSideStore((s) => s.films);
  const playing = useMiniGameStore((s) => Boolean(s.active));
  const watching = useSideStore((s) => s.watching !== undefined);
  const leader = useLeaderName();
  const words = gameWords(offer.game, offer.mode);
  const line =
    words &&
    offerLine({
      title: words.title,
      leads,
      leader,
      offer,
      you,
      waits: waitsFor(offer, peers, films).map((p) => p.name),
      playing,
      watching,
    });
  const yes = () => words && openLobby(words.id);
  const no = () => useRoomStore.getState().answer(false);
  useAnswers(keys && line ? { KeyY: yes, ...(line.no && { KeyN: no }) } : {});
  if (!line) return null;
  return (
    <div
      className="friends-line friends-line--do"
      role="status"
      data-testid="friends-offer"
    >
      <span>{line.text}</span>
      <button onClick={yes}>
        <kbd>Y</kbd> {line.yes}
      </button>
      {line.no && (
        <button onClick={no}>
          <kbd>N</kbd> {line.no}
        </button>
      )}
    </div>
  );
}

/** A friend plays without you: J looks on. */
export function WatchLine({ keys }: { keys: boolean }) {
  const [first] = useWatchable();
  const watch = () => first && useSideStore.getState().watch(first.whom);
  useAnswers(keys && first ? { KeyJ: watch } : {});
  if (!first) return null;
  return (
    <div
      className="friends-line friends-line--do"
      role="status"
      data-testid="friends-watch"
    >
      <button onClick={watch}>
        <kbd>J</kbd> {first.text}
      </button>
    </div>
  );
}

/** You look on. */
export function WatchSign() {
  const watching = useSideStore((s) => s.watching);
  const nameOf = useNameOf();
  const { view, lobby } = useFriendsStore();
  const overlay = useAppStore((s) => s.overlay);
  const film = useTutorialStore((s) => s.open);
  const stops = watching && escStops([view, overlay, lobby, film]);
  useAnswers(stops ? { Escape: stopWatching } : {});
  if (!watching) return null;
  return (
    <div
      className="friends-line friends-line--do"
      role="status"
      data-testid="friends-watching"
    >
      <span>
        You are watching{' '}
        {watching === 'room' ? 'your friends' : nameOf(watching)}
      </span>
      <button onClick={stopWatching}>
        <kbd>Esc</kbd> Stop watching
      </button>
    </div>
  );
}

/** Others look at you; it stands beside the Friends button. */
export function Viewers() {
  const viewers = useSideStore((s) => s.viewers.length);
  const plays = useSideStore((s) => Boolean(s.solo));
  const inMatch = useRoomStore((s) => Boolean(s.match && isIn(s.match, s.you)));
  if (!viewers || !(plays || inMatch)) return null;
  return (
    <small className="friends-line" data-testid="friends-viewers">
      {viewersLine(viewers)}
    </small>
  );
}

const TEAMS_MS = 4000;
const NAMES = ['Team A', 'Team B'] as const;

/** The first seconds of a match: who plays with whom, in one line. */
export function TeamsLine({ match }: { match: Match }) {
  const you = useRoomStore((s) => s.you);
  const nameOf = useNameOf();
  const names = useSideStore((s) =>
    s.settings?.id === match.id ? s.settings.s.names : NAMES,
  );
  const playing = useMiniGameStore((s) => Boolean(s.active));
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    // It counts from the moment the game is on the screen.
    if (!playing) return;
    const timer = window.setTimeout(() => setSeen(true), TEAMS_MS);
    return () => window.clearTimeout(timer);
  }, [playing]);
  const line = you && teamsLine(match, you, names, nameOf);
  if (seen || !line) return null;
  return (
    <p className="friends-line" role="status" data-testid="friends-teams">
      {line}
    </p>
  );
}
