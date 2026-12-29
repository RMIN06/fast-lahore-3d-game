import {
  createElement,
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ComponentType } from 'react';
import { useAppStore } from '../../state/app-store';
import { useClockStore } from '../../state/clock-store';
import { usePhoneStore } from '../../state/phone-store';
import { holdDuff } from '../../systems/duff-control';
import { loadedCampus } from '../../world/campus';
import { CampusMap } from '../CampusMap';
import { cameFrom, goBack } from '../menus/store';
import { useBack } from '../menus/use-back';
import { useTilt } from '../motion';
import { useSide } from '../side';
import { MessagesTab, TasksTab, TimetableTab } from '../PhoneTabs';
import { PHONE_APPS } from './apps';
import { BUILT_IN, FAITH_APPS, parentOf, startsAfresh } from './built-in';
import { GamesApp } from './games/GamesApp';
import { PHONE_GAMES } from './games/phone-games';
import { HomeScreen } from './HomeScreen';
import { PhoneSettings } from './PhoneSettings';
import './apps.css';
import './phone.css';

const GAME_IDS = PHONE_GAMES.map((g) => g.id);

// Map, tasks and the like begin at the home screen next time; a game or a
// chat is still open when the phone comes out of the pocket again.
useAppStore.subscribe((s, was) => {
  if (was.overlay !== 'phone' || s.overlay === 'phone') return;
  const { app, openApp } = usePhoneStore.getState();
  if (startsAfresh(app)) openApp(undefined);
});

function Timetable() {
  const profile = useAppStore((s) => s.profile);
  const department = loadedCampus.campus.departments.find(
    (d) => d.id === profile?.departmentId,
  );
  return <TimetableTab department={department?.name ?? 'Your department'} />;
}

const SCREENS: Record<string, ComponentType> = {
  map: CampusMap,
  messages: MessagesTab,
  tasks: TasksTab,
  games: GamesApp,
  timetable: Timetable,
  settings: PhoneSettings,
};

/** Lahore time, the camera's hole, signal and battery. */
function StatusBar() {
  const [day, time] = useClockStore((s) => s.label).split(' ');
  return (
    <p className="phone__status">
      <span data-testid="phone-time">
        <span className="gone">{day} </span>
        {time}
      </span>
      <i aria-hidden />
      <svg viewBox="0 0 58 16" aria-hidden>
        <path d="M2 14 v-4 M7 14 v-7 M12 14 v-10 M17 14 v-13" />
        <path d="M24 6 a9 9 0 0 1 12 0 M26.500 9.500 a5.500 5.500 0 0 1 7 0 M30 13.200 v.1" />
        <rect x="41" y="3" width="14" height="10" rx="2.500" />
        <path className="full" d="M43 5 h7.500 v6 h-7.500 Z" />
        <path d="M57 6.500 v3" />
      </svg>
    </p>
  );
}

/** The phone (P): a home screen with apps, and the app that is open. */
export function Phone() {
  const open = usePhoneStore((s) => s.app);
  const openApp = usePhoneStore((s) => s.openApp);
  const tilt = useTilt<HTMLElement>();
  useSide('down', 170, tilt);
  const glass = useRef<HTMLDivElement>(null);
  const extra =
    PHONE_APPS.find((a) => a.id === open) ??
    PHONE_GAMES.find((a) => a.id === open);
  // Without a connection only this app says so; the campus goes on.
  const Extra = useMemo(
    () =>
      extra &&
      lazy(() =>
        extra.load().catch(() => ({
          default: () =>
            createElement(
              'p',
              { className: 'phone__lead', role: 'alert' },
              'This app could not be loaded. Check your connection, go back and open it again. If that does not help, reload the page.',
            ),
        })),
      ),
    [extra],
  );
  const Screen = open ? SCREENS[open] : undefined;
  const title = extra?.title ?? BUILT_IN.find((b) => b.id === open)?.title;
  const game = Boolean(open && GAME_IDS.includes(open));
  const up = parentOf(open, GAME_IDS);
  const back = () => openApp(up);
  // Which way the screen slides: further in, or back.
  const depth = open ? (up ? 2 : 1) : 0;
  const [turn, setTurn] = useState({ open, depth, way: ' is-first' });
  if (turn.open !== open)
    setTurn({ open, depth, way: depth < turn.depth ? ' is-back' : '' });
  // Out of the pause menu Esc leads back into it.
  useBack(goBack, cameFrom() === 'pause');

  // No duff while the Quran, the prayer times, a dua or the tasbeeh is open.
  const quiet = Boolean(open && FAITH_APPS.includes(open));
  useEffect(() => (quiet ? holdDuff('quran') : undefined), [quiet]);

  // Home key and Backspace go back, except while writing.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'Home' && e.code !== 'Backspace') return;
      if (
        e.target instanceof HTMLElement &&
        e.target.matches('input, textarea')
      )
        return;
      e.preventDefault();
      const { app } = usePhoneStore.getState();
      openApp(e.code === 'Home' ? undefined : parentOf(app, GAME_IDS));
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [openApp]);

  const known = Boolean(title);
  const body = !known ? (
    <HomeScreen />
  ) : Screen ? (
    <Screen />
  ) : Extra ? (
    <Suspense fallback={<p className="phone__lead">Opening…</p>}>
      <Extra close={back} />
    </Suspense>
  ) : null;
  return (
    <section
      className={`phone${game ? ' phone--game' : ''}`}
      role="dialog"
      aria-label="Phone"
      ref={tilt}
    >
      <div className="phone__back" aria-hidden />
      <div className={`phone__body${known ? '' : ' phone__body--home'}`}>
        <StatusBar />
        {known && (
          <header className="phone__head">
            <button
              className="phone__up"
              onClick={back}
              aria-label={up ? 'Back to Games' : 'Back to the home screen'}
              data-sound="back"
            >
              <svg viewBox="0 0 24 24" aria-hidden>
                <path d="M14.500 5 L8 12 L14.500 19" />
              </svg>
            </button>
            <h2>{title}</h2>
          </header>
        )}
        <div
          ref={glass}
          key={open ?? 'home'}
          {...(known
            ? {
                role: 'tabpanel',
                'aria-label': title,
                'data-testid': `app-${open}`,
                'data-arrows': 'start',
              }
            : {})}
          className={
            (known
              ? `phone__app phone__app--${open} phone-app`
              : 'phone__app phone__app--home') + turn.way
          }
        >
          {body}
        </div>
        <button
          className="phone__home"
          data-testid="phone-home"
          aria-label="Home screen"
          data-sound="back"
          disabled={!known}
          onClick={() => openApp(undefined)}
        />
        <p className="phone__close">
          P or Esc to close
          {known ? ' · Backspace to go back' : ' · 1–4 the lower row'}
        </p>
      </div>
      <div className="phone__shine" aria-hidden />
    </section>
  );
}
