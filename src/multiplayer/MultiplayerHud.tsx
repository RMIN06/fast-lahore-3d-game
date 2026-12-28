import { lazy, Suspense, useEffect, useState } from 'react';
import { fighting } from '../fight/hook';
import { useFightStore } from '../fight/store';
import { useAppStore } from '../state/app-store';
import {
  friendsFirst,
  gameInput,
  useMiniGameStore,
} from '../state/minigame-store';
import { useTaskStore } from '../state/task-store';
import { keepsKey } from '../ui/arrow-focus';
import { mayOpen, useFriendsStore } from './open';
import { PHRASES } from './protocol';
import { useRoomStore } from './store';
import { OfferCard, Teams } from './ui/Offer';
import { Panel } from './ui/Panel';
import { Phrases } from './ui/Phrases';
import { TurnCard } from './ui/TurnCard';
import { askFriends } from './ui/start';
import { StartCard, WishCard } from './ui/StartCard';
import { startVoice, useVoiceStore } from './voice';
import './ui/friends.css';

const CricketField = lazy(() => import('./games/CricketField'));

/** How long a phrase of somebody can be read (ms). */
const SAID_MS = 6000;

/** What lies over the picture while playing with friends. */
export default function MultiplayerHud() {
  const status = useRoomStore((s) => s.status);
  const there = useRoomStore((s) =>
    s.status === 'in' || s.status === 'lost'
      ? 1 + s.peers.filter((p) => !p.away).length
      : 0,
  );
  const offer = useRoomStore((s) => s.offer);
  const match = useRoomStore((s) => s.match);
  const problem = useRoomStore((s) => s.problem);
  const talking = useVoiceStore((s) => s.talking);
  const view = useFriendsStore((s) => s.view);
  const wish = useFriendsStore((s) => s.wish);
  const overlay = useAppStore((s) => s.overlay !== null);
  const playing = useMiniGameStore((s) => Boolean(s.active));
  const inside = there > 0;

  // Voices belong to a room; leaving it closes the microphone too.
  useEffect(() => (inside ? startVoice() : undefined), [inside]);

  useEffect(() => useFriendsStore.setState({ there }), [there]);

  // Whoever starts a game in a room is asked first: with everybody, or alone?
  useEffect(() => {
    if (!inside) return;
    friendsFirst.current = askFriends;
    return () => {
      friendsFirst.current = undefined;
    };
  }, [inside]);

  useEffect(() => {
    fighting.friends = inside;
    return () => {
      fighting.friends = undefined;
    };
  }, [inside]);

  // The phone, a menu or a game takes the screen.
  useEffect(() => {
    if (overlay || playing) useFriendsStore.getState().close();
  }, [overlay, playing]);

  // With the panel closed, what went wrong is one line of the game.
  useEffect(() => {
    if (problem && useFriendsStore.getState().view !== 'panel')
      useTaskStore.getState().notify(problem);
  }, [problem]);

  useEffect(() => {
    if (!inside || view) return;
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'KeyC' || e.repeat || keepsKey(e) || !mayOpen()) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      // In a fight C is a kick.
      if (useFightStore.getState().on) return;
      // At the wheel it is the view.
      if (gameInput.context === 'drive') return;
      e.preventDefault();
      useFriendsStore.setState({ view: 'phrases' });
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [inside, view]);

  // On the way to the title the room is left; a rebuilt world keeps it.
  useEffect(
    () => () => {
      if (useAppStore.getState().screen === 'game') return;
      useRoomStore.getState().leave();
      useFriendsStore.setState({ on: false, view: undefined, there: 0 });
    },
    [],
  );

  return (
    <>
      {view === 'panel' && <Panel />}
      {playing && !overlay && <TurnCard />}
      <Suspense>{playing && !overlay && <CricketField />}</Suspense>
      <div
        className="friends-side"
        data-view={view}
        data-playing={playing}
        data-testid="friends-side"
      >
        {status === 'lost' && (
          <p className="friends-line" role="status">
            Connection lost, trying again…
          </p>
        )}
        {talking && (
          <p className="friends-line" data-testid="mic-live">
            <i aria-hidden /> Your friends hear you
          </p>
        )}
        {offer && (
          <OfferCard offer={offer} keys={!overlay && !view && !playing} />
        )}
        {view === 'start' && wish && inside && <StartCard {...wish} />}
        {!view && !overlay && !playing && <WishCard />}
        {match && <Teams key={match.id} match={match} />}
        {inside && view === 'phrases' && <Phrases />}
        {inside && <Said />}
      </div>
    </>
  );
}

/** Phrases as lines, for those who do not see who speaks. */
function Said() {
  const said = useRoomStore((s) => s.said);
  const you = useRoomStore((s) => s.you);
  const peers = useRoomStore((s) => s.peers);
  const [now, setNow] = useState(() => performance.now());
  const lines = Object.entries(said)
    .flatMap(([id, s]) => (s ? [{ id, ...s }] : []))
    .filter((s) => Math.max(now, s.at) - s.at < SAID_MS)
    .sort((a, b) => a.at - b.at);
  const next = lines[0]?.at;
  useEffect(() => {
    if (next === undefined) return;
    const timer = window.setTimeout(
      () => setNow(performance.now()),
      Math.max(0, next + SAID_MS - performance.now()) + 20,
    );
    return () => window.clearTimeout(timer);
  }, [next]);
  return (
    <div role="log" aria-label="What friends say" data-testid="friends-said">
      {lines.map(({ id, phrase, at }) => (
        <p className="friends-line" key={`${id}:${at}`}>
          <b>
            {id === you
              ? 'You'
              : (peers.find((p) => p.id === id)?.name ?? 'Somebody')}
            :
          </b>{' '}
          {PHRASES[phrase]}
        </p>
      ))}
    </div>
  );
}
