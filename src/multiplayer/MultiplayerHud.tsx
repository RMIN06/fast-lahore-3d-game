import { lazy, Suspense, useEffect, useRef } from 'react';
import { fighting } from '../fight/hook';
import { useFightStore } from '../fight/store';
import { useAppStore } from '../state/app-store';
import {
  friendsFirst,
  gameInput,
  useMiniGameStore,
} from '../state/minigame-store';
import { useTaskStore } from '../state/task-store';
import { useTutorialStore } from '../tutorials/store';
import { keepsKey } from '../ui/arrow-focus';
import { mayOpen, useFriendsStore } from './open';
import { isIn } from './games/court';
import { useAgainStore } from './again';
import { useSideStore } from './side';
import { useRoomStore } from './store';
import { FriendsList } from './ui/FriendsList';
import { Lobby, SoloScreen } from './ui/Lobby';
import {
  OfferLine,
  TeamsLine,
  Viewers,
  WatchLine,
  WatchSign,
} from './ui/Lines';
import { AgainLine } from './ui/Again';
import { Panel } from './ui/Panel';
import { Phrases } from './ui/Phrases';
import { TurnCard } from './ui/TurnCard';
import { askFriends } from './ui/start';
import { StartCard, WishCard } from './ui/StartCard';
import { Talk } from './ui/Talk';
import { isFree } from './ui/talk-rules';
import { useTalkKeys } from './ui/typing';
import { useNews } from './ui/use-news';
import { usePlate } from './ui/use-free-place';
import { gameWords } from './ui/words';
import { startVoice, useVoiceStore } from './voice';
import './ui/friends.css';

const CricketField = lazy(() => import('./games/CricketField'));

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
  const you = useRoomStore((s) => s.you);
  const watching = useSideStore((s) => s.watching !== undefined);
  const view = useFriendsStore((s) => s.view);
  const lobby = useFriendsStore((s) => s.lobby);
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
    if (overlay) useFriendsStore.setState({ typing: false });
  }, [overlay, playing]);

  // With the panel closed, what went wrong is one line of the game.
  useEffect(() => {
    if (problem && useFriendsStore.getState().view !== 'panel')
      useTaskStore
        .getState()
        .notify(
          useRoomStore.getState().status === 'off'
            ? `${problem} Your friends: key O.`
            : problem,
        );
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
      useFriendsStore.setState({
        on: false,
        view: undefined,
        lobby: false,
        typing: false,
        there: 0,
      });
    },
    [],
  );

  // The leader's start screen opens by itself, the others get a line. A game
  // that is only offered again (another way to play) leaves both as they are.
  const offered = useRef<string>();
  const offerId = offer?.id;
  useEffect(() => {
    const { offer, you, leader } = useRoomStore.getState();
    const again = offer && offer.game === offered.current;
    offered.current = offer?.game;
    if (!again)
      useFriendsStore.setState({ lobby: Boolean(offer) && you === leader });
  }, [offerId]);

  // Who looks at the tutorial is told to the others; at the start it closes.
  const film = useTutorialStore((s) => s.open);
  useEffect(() => {
    if (offer) useSideStore.getState().film(film === offer.game);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- every other news of the offer changes nothing here
  }, [film, offerId]);
  const inMatch = Boolean(match && isIn(match, you));
  useEffect(() => {
    if (inMatch) useTutorialStore.getState().close();
  }, [inMatch]);

  useTalkKeys(inside);
  useNews(inside);

  const side = useRef<HTMLDivElement>(null);
  usePlate(side, playing);

  // On foot O is the key of FriendsButton (open.ts).
  useEffect(() => {
    if (!inside || !playing) return;
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'KeyO' || e.repeat || keepsKey(e)) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (!isFree(e.code, useMiniGameStore.getState().active?.id)) return;
      if (useFriendsStore.getState().view) return;
      e.preventDefault();
      void useFriendsStore.getState().open();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [inside, playing]);

  // The next match begins by itself: no start screen in between.
  const next = useAgainStore((s) => s.on);
  const words = offer && gameWords(offer.game, offer.mode);
  const start = Boolean(
    words && you && lobby && !next && !overlay && !playing && view !== 'panel',
  );
  // The panel, the start card and the start screen for one have these keys too.
  const free = !overlay && (!view || view === 'phrases');
  return (
    <>
      {view === 'panel' && <Panel />}
      {start && <Lobby offer={offer!} id={words!.id} />}
      {view === 'solo' && wish && inside && (
        <SoloScreen id={wish.game} mode={wish.mode} />
      )}
      <Suspense>{playing && !overlay && <CricketField />}</Suspense>
      <div
        ref={side}
        className="friends-side"
        data-view={view}
        data-playing={playing}
        data-testid="friends-side"
      >
        {playing && inside && !overlay && view !== 'panel' && (
          <div className="friends-row">
            <PlayButton there={there} />
            <Viewers />
          </div>
        )}
        {status === 'lost' && (
          <p className="friends-line friends-line--lost" role="status">
            <b>Connection lost, trying again…</b> Walk on: your place is kept.
          </p>
        )}
        {talking && (
          <p className="friends-line" data-testid="mic-live">
            <i aria-hidden /> Your friends hear you
          </p>
        )}
        {inside && !playing && !overlay && !view && !start && <FriendsList />}
        {inside && <WatchSign />}
        {playing && !overlay && !watching && view !== 'panel' && <TurnCard />}
        {match && <TeamsLine key={match.id} match={match} />}
        {inside && !start && <AgainLine keys={free && !overlay} />}
        {offer && you && !start && !next && (
          <OfferLine offer={offer} keys={free} />
        )}
        {inside && !playing && !start && !view && !watching && (
          <WatchLine keys={free} />
        )}
        {view === 'start' && wish && inside && <StartCard {...wish} />}
        {!view && !overlay && !playing && !start && <WishCard />}
        {inside && view === 'phrases' && <Phrases />}
        {inside && !start && view !== 'solo' && <Talk />}
      </div>
    </>
  );
}

/** During a game: how many are there, and the way to the panel. */
function PlayButton({ there }: { there: number }) {
  const game = useMiniGameStore((s) => s.active?.id);
  return (
    <button
      className="friends-play"
      data-testid="friends-play"
      aria-label={`Friends, ${there} in the room`}
      onClick={() => void useFriendsStore.getState().open()}
    >
      Friends {there} {isFree('KeyO', game) && <kbd>O</kbd>}
    </button>
  );
}
