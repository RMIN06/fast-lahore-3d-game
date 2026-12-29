import { useRef, useState } from 'react';
import { MINIGAMES } from '../../../minigames/registry';
import type { MiniGameId } from '../../../minigames/schema';
import { useAppStore } from '../../../state/app-store';
import { useClockStore } from '../../../state/clock-store';
import { useGuideStore } from '../../../state/guide-store';
import {
  minigameData,
  useMiniGameStore,
  venueHere,
} from '../../../state/minigame-store';
import { usePhoneStore } from '../../../state/phone-store';
import { PHONE_APPS } from '../apps';
import { useBest } from './session-best';
import { PHONE_GAMES } from './phone-games';
import { groupOf, GROUPS } from './groups';
import { placeText } from './place-text';
import type { Game } from './place-text';

// The one place to find every game. New mini-games of data/minigames.json and
// new entries of phone-games.ts appear here by themselves.

function PlaceGame({ game }: { game: Game }) {
  const setOverlay = useAppStore((s) => s.setOverlay);
  const leading = useGuideStore((s) => s.goal?.game === game.id);
  const [message, setMessage] = useState<string>();
  const here = venueHere(game.id);
  const def = MINIGAMES[game.id];
  const go = (how: (id: MiniGameId) => boolean) => {
    if (how(game.id)) setOverlay(null);
    else setMessage('There is no free place to stand there right now.');
  };
  const { showWay, goNow, stop } = useGuideStore.getState();
  return (
    <li
      data-testid={`game-${game.id}`}
      className={here.venue ? 'game is-here' : 'game'}
    >
      <strong>{game.title}</strong>
      <small>{placeText(game, here)}</small>
      {here.venue ? (
        <div className="phone__modes">
          {def.modes.map((m) => (
            <button
              key={m.id}
              className="primary"
              data-testid={`play-${game.id}-${m.id}`}
              onClick={() => {
                const why = useMiniGameStore.getState().start(game.id, m.id);
                if (why) setMessage(why);
                else setOverlay(null);
              }}
            >
              {m.label}
            </button>
          ))}
        </div>
      ) : (
        <div className="phone__modes">
          {!game.venue.anywhere && (
            <button
              className={leading ? undefined : 'primary'}
              data-testid={`way-${game.id}`}
              onClick={() => (leading ? stop() : go(showWay))}
            >
              {leading ? 'Stop showing the way' : 'Show the way'}
            </button>
          )}
          <button
            className={game.venue.anywhere ? 'primary' : undefined}
            data-testid={`now-${game.id}`}
            onClick={() => go(goNow)}
          >
            Go now
          </button>
        </div>
      )}
      {message && <p role="status">{message}</p>}
    </li>
  );
}

function Best({ id }: { id: string }) {
  const best = useBest((s) => s.best[id]);
  return best ? <em>Best: {best.text}</em> : null;
}

/** A row that opens something on the phone. */
function OnPhone({
  id,
  title,
  about,
  icon,
  color,
}: {
  id: string;
  title: string;
  about: string;
  icon: string;
  color: string;
}) {
  return (
    <li>
      <button
        className="game-row"
        data-testid={`open-${id}`}
        onClick={() => usePhoneStore.getState().openApp(id)}
      >
        <svg viewBox="0 0 24 24" style={{ backgroundColor: color }} aria-hidden>
          <path d={icon} />
        </svg>
        <span>
          <strong>{title}</strong>
          <small>{about}</small>
          <Best id={id} />
        </span>
      </button>
    </li>
  );
}

export function GamesApp() {
  useClockStore((s) => s.label); // the player may be somewhere else by now
  const { games } = minigameData();
  const mystery = PHONE_APPS.filter((a) => groupOf({ id: a.id }) === 'mystery');
  const list = useRef<HTMLDivElement>(null);
  const groups = GROUPS.map((group) => ({
    ...group,
    mine: games.filter((g) => groupOf(g) === group.id),
    apps: group.id === 'mystery' ? mystery : [],
  })).filter((g) => g.mine.length || g.apps.length);
  const jump = (id: string) => {
    const all = list.current,
      to = all?.querySelector<HTMLElement>(`[data-group="${id}"]`),
      view = all?.closest('.phone__app');
    if (all && to && view) view.scrollTop = to.offsetTop - all.offsetTop;
  };
  return (
    <div className="games" ref={list}>
      <nav className="games__jump" aria-label="Kinds of games">
        {groups.map((g) => (
          <button
            key={g.id}
            data-testid={`jump-${g.id}`}
            onClick={() => jump(g.id)}
          >
            {g.short}
          </button>
        ))}
      </nav>
      <h3>On the phone</h3>
      <ul>
        {PHONE_GAMES.map((g) => (
          <OnPhone key={g.id} {...g} />
        ))}
      </ul>
      {groups.map((group) => (
        <section key={group.id} aria-label={group.title} data-group={group.id}>
          <h3>{group.title}</h3>
          <ul>
            {group.apps.map((a) => (
              <OnPhone key={a.id} {...a} />
            ))}
            {group.mine.map((g) => (
              <PlaceGame key={g.id} game={g} />
            ))}
          </ul>
        </section>
      ))}
      <p className="panel__hint">Esc leaves a game at any time.</p>
    </div>
  );
}
