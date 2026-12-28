import { useEffect } from 'react';
import { MINIGAMES } from '../../minigames/registry';
import type { MiniGameId } from '../../minigames/schema';
import { useTaskStore } from '../../state/task-store';
import { keepsKey } from '../../ui/arrow-focus';
import { SHARED_GAMES, titleOf } from '../games';
import { useFriendsStore } from '../open';
import { useRoomStore } from '../store';
import { useFreeMouse } from './mouse';
import { useLeaderName } from './names';
import { askFriends, offerToAll, playAlone } from './start';

const close = () => useFriendsStore.getState().close();

/** A game was started in a room: with everybody, watched, or alone? */
export function StartCard({ game, mode }: { game: MiniGameId; mode: string }) {
  const leads = useRoomStore((s) => s.leader === s.you);
  const busy = useRoomStore((s) => Boolean(s.match ?? s.offer));
  const name = useLeaderName();
  const shared = SHARED_GAMES.find((g) => g.id === game);
  useFreeMouse();

  const choices = [
    ...(shared && !busy
      ? [
          leads
            ? {
                label: 'With friends',
                act: () =>
                  offerToAll(
                    game,
                    shared.modes.includes(mode) ? mode : shared.modes[0]!,
                  ),
              }
            : {
                label: `Ask ${name} to start it for all`,
                act: () => {
                  useRoomStore.getState().wish(game);
                  useTaskStore
                    .getState()
                    .notify(`${name} knows what you want.`);
                },
              },
        ]
      : []),
    ...(shared?.alone
      ? [
          {
            label: 'Play alone, friends can watch',
            act: () =>
              useFriendsStore.setState({ view: 'solo', wish: { game, mode } }),
          },
        ]
      : []),
    {
      label: shared?.alone ? 'Practice alone' : 'Play alone',
      act: () => playAlone(game, mode),
    },
  ];
  const choose = (i: number) => {
    const choice = choices[i];
    if (!choice) return;
    close();
    choice.act();
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (keepsKey(e) || e.ctrlKey || e.altKey || e.metaKey) return;
      const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1];
      if (!n && e.code !== 'Escape' && e.code !== 'KeyN') return;
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      if (n) choose(Number(n) - 1);
      else close();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  return (
    <section
      className="friends-card"
      aria-label={`Start ${titleOf(game)}`}
      data-testid="friends-start"
    >
      <h2>{titleOf(game)}</h2>
      <p role="status">
        {busy
          ? 'Your friends have a game now. The next one can start after it.'
          : !shared
            ? 'This one is only for one player so far.'
            : leads
              ? 'With friends: you set the game, everybody says Ready.'
              : `${name} is the leader and starts the games for all.`}
      </p>
      <div className="friends-card__do friends-card__list">
        {choices.map((c, i) => (
          <button
            key={c.label}
            className={i === 0 ? 'primary' : undefined}
            onClick={() => choose(i)}
          >
            <kbd>{i + 1}</kbd> {c.label}
          </button>
        ))}
        <button onClick={close}>
          <kbd>N</kbd> Not now
        </button>
      </div>
    </section>
  );
}

/** For the leader: a friend would like to play this. */
export function WishCard() {
  const wished = useRoomStore((s) => s.wished);
  const leads = useRoomStore((s) => s.leader === s.you);
  const busy = useRoomStore((s) => Boolean(s.match ?? s.offer));
  const name = useRoomStore(
    (s) => s.peers.find((p) => p.id === s.wished?.id)?.name,
  );
  const game = SHARED_GAMES.find((g) => g.id === wished?.game);
  const forget = () => useRoomStore.setState({ wished: undefined });
  useEffect(() => {
    if (!wished) return;
    const timer = window.setTimeout(forget, WISH_MS);
    return () => window.clearTimeout(timer);
  }, [wished]);
  const answer = (yes: boolean) => {
    forget();
    if (yes && game) askFriends(game.id, MINIGAMES[game.id].modes[0]!.id);
  };
  const on = Boolean(wished && leads && !busy && name && game);
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => {
      if (e.repeat || keepsKey(e) || !/^Key[YN]$/.test(e.code)) return;
      e.preventDefault();
      e.stopPropagation();
      answer(e.code === 'KeyY');
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });
  if (!on || !game) return null;
  return (
    <section
      className="friends-card"
      aria-label="A friend asks"
      data-testid="friends-wish"
    >
      <h2>{titleOf(game.id)}</h2>
      <p role="status">{name} would like to play this with everybody.</p>
      <div className="friends-card__do">
        <button className="primary" onClick={() => answer(true)}>
          <kbd>Y</kbd> Offer it
        </button>
        <button onClick={() => answer(false)}>
          <kbd>N</kbd> Not now
        </button>
      </div>
    </section>
  );
}
const WISH_MS = 30_000;
