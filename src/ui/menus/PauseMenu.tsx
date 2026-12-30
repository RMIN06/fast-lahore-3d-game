import { useEffect, useState } from 'react';
import { useFriendsStore } from '../../multiplayer/open';
import { useAppStore } from '../../state/app-store';
import { useChatStore } from '../../state/chat-store';
import { useClockStore } from '../../state/clock-store';
import { useGuideStore } from '../../state/guide-store';
import { usePhoneStore } from '../../state/phone-store';
import { useTaskStore } from '../../state/task-store';
import { MINIGAMES } from '../../minigames/registry';
import { CreditsPanel } from '../ReleaseScreens';
import { useSide } from '../side';
import { TileArt } from './art';
import { GamesPage } from './GamesPage';
import { useMenuStore } from './store';
import { keyName, TILES, tileOf } from './tiles';
import type { TileId } from './tiles';
import { TasksPage } from './TasksPage';
import { useGlide } from './use-glide';
import { whereNow } from './where';
import './menus.css';
import './pause.css';

const openPhone = (app: string | undefined) => {
  usePhoneStore.getState().openApp(app);
  useAppStore.getState().setOverlay('phone');
};
const OPEN: Record<TileId, () => void> = {
  map: () => useAppStore.getState().setOverlay('map'),
  games: () => useMenuStore.setState({ page: 'games' }),
  friends: () => void useFriendsStore.getState().open(),
  phone: () => openPhone(undefined),
  photos: () => openPhone('camera'),
  settings: () => useAppStore.getState().setOverlay('settings'),
  time: () => useAppStore.getState().setOverlay('time'),
  tasks: () => useMenuStore.setState({ page: 'tasks' }),
  controls: () => useAppStore.getState().setOverlay('controls'),
};
const open = (id: TileId) => {
  useMenuStore.setState({ tile: id });
  OPEN[id]();
};

const PICTURE = {
  auto: 'Automatic picture',
  smooth: 'Smooth picture',
  low: 'Low picture',
  medium: 'Medium picture',
  high: 'High picture',
  ultra: 'Ultra picture',
};

/** What is going on behind each tile now. */
function useNotes(): Record<TileId, string> {
  const graphics = useAppStore((s) => s.settings.graphics);
  const time = useClockStore((s) => s.label);
  const unread = useChatStore((s) => s.unread);
  const here = useGuideStore((s) => s.here[0]);
  const led = useGuideStore((s) => s.goal?.title);
  const there = useFriendsStore((s) => s.there);
  const task = useTaskStore((s) => s.engine).active?.task.title;
  const [where] = useState(whereNow);
  return {
    map: led ? `On the way: ${led}` : `You are here: ${where}`,
    games: here ? `Right here: ${MINIGAMES[here].title}` : 'Find one, go there',
    friends: there ? `${there} in your room` : 'Play together',
    phone: unread ? `${unread} new` : 'In your pocket',
    photos: 'Album and camera',
    settings: PICTURE[graphics],
    time,
    tasks: task ?? 'Nothing started',
    controls: 'Every key',
  };
}

/** Esc: the game stands still behind glass, and everything is one key away. */
export function PauseMenu() {
  const page = useMenuStore((s) => s.page);
  const home = () => useMenuStore.setState({ page: undefined });
  if (page === 'games') return <GamesPage back={home} />;
  if (page === 'tasks') return <TasksPage back={home} />;
  if (page === 'credits') return <CreditsPanel onClose={home} />;
  return <Tiles />;
}

function Tiles() {
  const { setOverlay, saveNow, exitToTitle } = useAppStore.getState();
  const message = useAppStore((s) => s.saveMessage);
  const name = useAppStore(
    (s) => s.profile?.displayName || s.profile?.rollNumber,
  );
  const notes = useNotes();
  const [last] = useState(() => useMenuStore.getState().tile);
  const [at, setAt] = useState<TileId>();
  const page = useSide<HTMLElement>('fade', 140);
  const box = useGlide<HTMLDivElement>();

  // Every tile has a key of its own; the game behind does not hear it.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const id = tileOf(e);
      if (!id) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      open(id);
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);

  return (
    <section
      ref={page}
      className="page page--veil pause"
      role="dialog"
      aria-label="Pause menu"
    >
      <div className="pause__box" ref={box}>
        <header className="pause__head">
          <h2>Paused</h2>
          <p>
            <b>{notes.time}</b>
            {name && <span>{name}</span>}
          </p>
        </header>
        <div className="pause__tiles">
          {TILES.map((t) => (
            <button
              key={t.id}
              className={`pause-tile pause-tile--${t.id}`}
              aria-label={'name' in t ? t.name : t.label}
              aria-keyshortcuts={keyName(t.code)}
              data-glide
              data-testid={`tile-${t.id}`}
              data-arrows={t.id === last ? 'start' : undefined}
              onFocus={() => setAt(t.id)}
              onBlur={() => setAt(undefined)}
              onClick={() => open(t.id)}
            >
              <TileArt id={t.id} />
              <kbd aria-hidden>{keyName(t.code)}</kbd>
              <span className="pause-tile__words">
                <strong>{t.label}</strong>
                <small>{notes[t.id]}</small>
              </span>
            </button>
          ))}
        </div>
        <footer className="pause__foot">
          <button
            className="primary"
            aria-label="Resume"
            data-glide
            data-arrows={last ? undefined : 'start'}
            onClick={() => setOverlay(null)}
          >
            Resume <kbd aria-hidden>Esc</kbd>
          </button>
          <button data-glide onClick={() => saveNow()}>
            Save
          </button>
          <button
            data-glide
            onClick={() => useMenuStore.setState({ page: 'credits' })}
          >
            Credits
          </button>
          <button className="leave" data-glide onClick={() => exitToTitle()}>
            Exit to title
          </button>
          <p className="pause__say">
            {at ? (
              TILES.find((t) => t.id === at)!.say
            ) : (
              <>The game waits, and the time stands still.</>
            )}
            {message && (
              <small role="status" data-testid="save-message">
                {message}
              </small>
            )}
          </p>
        </footer>
        <i className="glide" aria-hidden />
      </div>
    </section>
  );
}
