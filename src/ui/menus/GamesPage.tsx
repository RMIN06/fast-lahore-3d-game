import { useEffect, useMemo, useRef, useState } from 'react';
import { cardOf } from '../../minigames/cards';
import { MINIGAMES } from '../../minigames/registry';
import type { MiniGameId } from '../../minigames/schema';
import { useAppStore } from '../../state/app-store';
import { useGuideStore, placeOf } from '../../state/guide-store';
import {
  minigameData,
  useMiniGameStore,
  venueHere,
} from '../../state/minigame-store';
import { CampusMap } from '../CampusMap';
import { groupOf, GROUPS } from '../phone/games/groups';
import { placeText } from '../phone/games/place-text';
import type { Game } from '../phone/games/place-text';
import { mapPlan } from './map-plan';
import { MenuPage } from './MenuPage';
import { useMenuStore } from './store';
import './games-page.css';

// Every game of the campus on one page: the list at the left, at the right its
// picture (or its place on the map), one line, and the way to it. Enter on a name
// does the next sensible thing: play it when one stands there, else show the way.

const NEAR = { id: 'near', title: 'Right here' };

function Picture({ game }: { game: Game }) {
  const src = cardOf(
    MINIGAMES[game.id],
    MINIGAMES[game.id].modes[0]!.id,
  )?.picture;
  const [broken, setBroken] = useState<string>();
  if (src && broken !== src)
    return (
      <img
        src={src}
        alt=""
        width={640}
        height={360}
        onError={() => setBroken(src)}
      />
    );
  return <Place id={game.id} />;
}

/** No picture of it: then where it is. */
function Place({ id }: { id: MiniGameId }) {
  const [left, top, width, height] = useMemo(mapPlan, []);
  const at = useMemo(() => placeOf(id)?.position, [id]);
  if (!at) return null;
  const x = ((at[0] - left) / width) * 100,
    z = ((at[2] - top) / height) * 100;
  return (
    <div className="games-page__place" aria-hidden>
      <CampusMap large style={{ translate: `${-x}% ${-z}%` }}>
        <g className="map-goal" transform={`translate(${at[0]} ${at[2]})`}>
          <circle className="map-goal__pulse" r={5} />
          <path d="M0 0 C-2 -4.500 -5 -6.500 -5 -10 a5 5 0 0 1 10 0 C5 -6.500 2 -4.500 0 0 Z" />
          <circle cy={-10} r={2} />
        </g>
      </CampusMap>
    </div>
  );
}

export function GamesPage({ back }: { back: () => void }) {
  const { games } = minigameData();
  const led = useGuideStore((s) => s.goal?.game);
  // One stands still while a menu is open: looked up once.
  const all = useMemo(
    () => games.map((game) => ({ game, here: venueHere(game.id) })),
    [games],
  );
  const groups = useMemo(
    () =>
      [
        { ...NEAR, mine: all.filter((g) => g.here.venue) },
        ...GROUPS.map((g) => ({
          id: g.id as string,
          title: g.title as string,
          mine: all.filter((x) => !x.here.venue && groupOf(x.game) === g.id),
        })),
      ].filter((g) => g.mine.length),
    [all],
  );
  const first = groups[0]!.mine[0]!.game.id;
  const [at, setAt] = useState<MiniGameId>(() => {
    const last = useMenuStore.getState().game;
    if (groups[0]!.id === NEAR.id) return first;
    return all.find((g) => g.game.id === last)?.game.id ?? first;
  });
  const [begin] = useState(at);
  const [message, setMessage] = useState<string>();
  const list = useRef<HTMLDivElement>(null);
  const { game, here } = all.find((g) => g.game.id === at)!;
  const def = MINIGAMES[at];
  const group = groups.find((g) => g.mine.some((m) => m.game.id === at))!.id;

  const look = (id: MiniGameId) => {
    setAt(id);
    setMessage(undefined);
    useMenuStore.setState({ game: id });
  };
  const button = (id: string) =>
    list.current?.querySelector<HTMLElement>(`[data-testid="list-${id}"]`);
  useEffect(() => {
    const el = button(begin);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: 'center' });
  }, [begin]);

  const close = () => useAppStore.getState().setOverlay(null);
  const play = (id: MiniGameId, mode: string) => {
    const why = useMiniGameStore.getState().start(id, mode);
    if (why) setMessage(why);
    else close();
  };
  const go = (how: (id: MiniGameId) => boolean, id = at) => {
    if (how(id)) close();
    else setMessage('There is no free place to stand there right now.');
  };
  const { showWay, goNow, stop } = useGuideStore.getState();
  /** Enter on a name. */
  const next = (id: MiniGameId) => {
    const own = all.find((g) => g.game.id === id)!;
    const { modes } = MINIGAMES[id];
    if (own.here.venue) {
      if (modes.length === 1) play(id, modes[0]!.id);
      else
        document.querySelector<HTMLElement>('.games-page__do button')?.focus();
    } else if (own.game.venue.anywhere) go(goNow, id);
    else go(showWay, id);
  };
  // "Go now" from the list, without a way over to the button.
  useEffect(() => {
    if (here.venue) return;
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'KeyG' || e.repeat || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      go(goNow);
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  const card = cardOf(def, def.modes[0]!.id);
  return (
    <MenuPage
      title="Games"
      veil
      className="games-page"
      back={back}
      parts={groups}
      part={group}
      pick={(id) => {
        const to = groups.find((g) => g.id === id)?.mine[0]?.game.id;
        if (!to) return;
        look(to);
        button(to)?.focus({ preventScroll: true });
        button(to)?.parentElement?.scrollIntoView({ block: 'start' });
      }}
      foot={
        <p className="page__say">
          {here.venue
            ? 'Enter: play it here.'
            : game.venue.anywhere
              ? 'Enter: go to a place for it.'
              : 'Enter: show me the way. G: be there at once.'}
        </p>
      }
      aside={
        <article className="games-page__card glass">
          <Picture key={at} game={game} />
          <div>
            <h3>{game.title}</h3>
            <small>{placeText(game, here)}</small>
            {card?.goal && <p>{card.goal}</p>}
            <div className="games-page__do">
              {here.venue ? (
                def.modes.map((m, i) => (
                  <button
                    key={m.id}
                    className={i ? '' : 'primary'}
                    data-testid={`menu-play-${at}-${m.id}`}
                    onClick={() => play(at, m.id)}
                  >
                    {m.label}
                  </button>
                ))
              ) : (
                <>
                  {!game.venue.anywhere && (
                    <button
                      className="primary"
                      data-testid="menu-way"
                      onClick={() => (led === at ? stop() : go(showWay))}
                    >
                      {led === at ? 'Stop showing the way' : 'Show the way'}
                    </button>
                  )}
                  <button
                    className={game.venue.anywhere ? 'primary' : ''}
                    data-testid="menu-now"
                    onClick={() => go(goNow)}
                  >
                    Go now <kbd aria-hidden>G</kbd>
                  </button>
                </>
              )}
            </div>
            {message && <p role="status">{message}</p>}
          </div>
        </article>
      }
    >
      <div className="page__list" ref={list}>
        {groups.map((g) => (
          <section key={g.id} aria-label={g.title}>
            <h3>{g.title}</h3>
            {g.mine.map(({ game: one }) => (
              <button
                key={one.id}
                data-testid={`list-${one.id}`}
                aria-current={one.id === at}
                onFocus={() => look(one.id)}
                onClick={(e) => {
                  if (e.detail === 0) next(one.id);
                }}
                onDoubleClick={() => next(one.id)}
              >
                {one.title}
                {led === one.id && <em>on the way</em>}
              </button>
            ))}
          </section>
        ))}
      </div>
    </MenuPage>
  );
}
