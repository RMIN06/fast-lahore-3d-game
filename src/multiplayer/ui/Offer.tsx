import { useEffect, useState } from 'react';
import { useAppStore } from '../../state/app-store';
import { useGuideStore } from '../../state/guide-store';
import { useMiniGameStore } from '../../state/minigame-store';
import { keepsKey } from '../../ui/arrow-focus';
import type { Match, Offer } from '../protocol';
import { useRoomStore } from '../store';
import { useVenue } from './venue';
import { gameWords, memberName } from './words';

const useNameOf = () => {
  const peers = useRoomStore((s) => s.peers);
  const you = useRoomStore((s) => s.you);
  return (id: string) =>
    id === you ? 'You' : (peers.find((p) => p.id === id)?.name ?? 'Somebody');
};

/** The leader's offer, for everybody in the room. `keys`: Y and N answer; a game may need them itself. */
export function OfferCard({ offer, keys }: { offer: Offer; keys: boolean }) {
  const words = gameWords(offer.game, offer.mode);
  const you = useRoomStore((s) => s.you);
  if (!words || !you || offer.declined.includes(you)) return null;
  return <Card key={offer.id} {...{ offer, keys, words, you }} />;
}

function Card(p: {
  offer: Offer;
  keys: boolean;
  words: NonNullable<ReturnType<typeof gameWords>>;
  you: string;
}) {
  const { offer, words } = p;
  const { answer, begin } = useRoomStore.getState();
  const leads = useRoomStore((s) => s.leader === p.you);
  const playing = useMiniGameStore((s) => Boolean(s.active));
  const { here, place } = useVenue(words.id);
  const nameOf = useNameOf();
  const joined = offer.joined.includes(p.you);
  const [left, setLeft] = useState(offer.left);

  useEffect(() => {
    const end = performance.now() + offer.left;
    const look = () => setLeft(Math.max(0, end - performance.now()));
    look();
    const timer = window.setInterval(look, 250);
    return () => window.clearInterval(timer);
  }, [offer]);

  // The way there begins now; whoever is still elsewhere at the start is brought
  // by SharedGameHost, also out of a game of his own.
  const join = () => {
    if (!here && !playing) useGuideStore.getState().goNow(words.id);
    answer(true);
  };
  const ready = offer.joined.length > 1;
  const yes = joined ? (leads && ready ? begin : undefined) : join;
  // The leader's no takes the whole offer back.
  const no = () => answer(false);
  useEffect(() => {
    if (!p.keys) return;
    const key = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || keepsKey(e)) return;
      const act = { KeyY: yes, KeyN: no }[e.code];
      if (!act) return;
      e.preventDefault();
      e.stopPropagation(); // Y also accepts what the campus offers
      act();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  return (
    <section
      className="friends-card"
      aria-label={`Play together: ${words.title}`}
      data-testid="friends-offer"
    >
      <h2>
        {words.title} {words.label && <small>{words.label}</small>}
      </h2>
      <p role="status">
        {leads ? 'You offer this game.' : 'The leader offers this game.'}
      </p>
      <p data-testid="offer-place">{place}</p>
      <p>
        Joined: {offer.joined.map(nameOf).join(', ') || 'nobody yet'} ·{' '}
        <span data-testid="offer-left">{Math.ceil(left / 1000)} s</span>
      </p>
      {joined && !leads && <p>You are in. Waiting for the others.</p>}
      {joined && leads && !ready && <p>Your friends see this card now.</p>}
      {playing && !joined && <p>Your own game ends when you join.</p>}
      <div className="friends-card__do">
        {yes && (
          <button className="primary" onClick={yes}>
            {p.keys && <kbd>Y</kbd>}{' '}
            {joined
              ? 'Start now'
              : here || playing
                ? 'Join'
                : 'Take me there and join'}
          </button>
        )}
        <button onClick={no}>
          {p.keys && <kbd>N</kbd>} {leads ? 'Call it off' : 'Not now'}
        </button>
        {!here && !playing && (
          <button onClick={() => useGuideStore.getState().showWay(words.id)}>
            Show the way
          </button>
        )}
      </div>
    </section>
  );
}

const TEAMS_MS = 7000;

/** Who plays with whom, for the first seconds of a match. */
export function Teams({ match }: { match: Match }) {
  const nameOf = useNameOf();
  const you = useRoomStore((s) => s.you);
  const overlay = useAppStore((s) => s.overlay !== null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSeen(true), TEAMS_MS);
    return () => window.clearTimeout(timer);
  }, []);
  const words = gameWords(match.game, match.mode);
  const mine = match.teams.some((t) =>
    t.some((m) => 'id' in m && m.id === you),
  );
  if (seen || overlay || !words || !mine) return null;
  const teams = match.sides === 'two' ? match.teams : [match.teams[0]];
  return (
    <section
      className="friends-card"
      aria-label="Teams"
      role="status"
      data-testid="friends-teams"
    >
      <h2>{words.title}</h2>
      <div className="friends-teams">
        {teams.map((team, i) => (
          <div key={i}>
            <h3>{teams.length > 1 ? `Team ${'AB'[i]}` : 'Everybody plays'}</h3>
            <ul>
              {team.map((m) => (
                <li key={'bot' in m ? `bot${m.bot}` : m.id}>
                  {memberName(m, nameOf)}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
