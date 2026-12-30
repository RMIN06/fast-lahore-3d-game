import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { gameClock, useClockStore } from '../../state/clock-store';
import { useChatStore } from '../../state/chat-store';
import { usePhoneStore } from '../../state/phone-store';
import { useAppStore } from '../../state/app-store';
import { useExtrasStore } from '../../state/extras-store';
import { useTaskStore } from '../../state/task-store';
import { usePictureStore } from '../../state/picture-store';
import { useWeatherStore } from '../../state/weather-store';
import { friendMessages } from '../../systems/tasks';
import { DAYS } from '../../systems/time';
import { clock } from '../../systems/timetable';
import { WEATHERS } from '../../systems/weather';
import { DailyOnPhone } from '../DailyGoal';
import { PhoneIcon } from '../PhoneIcon';
import { skyPicture } from '../sky-colors';
import { PHONE_APPS } from './apps';
import { BUILT_IN, DOCK } from './built-in';

/** Monday first, as everywhere in the game. */
const LONG_DAY: Record<string, string> = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
  Sat: 'Saturday',
  Sun: 'Sunday',
};

function Tile({
  id,
  title,
  about,
  color,
  children,
  news = 0,
}: {
  id: string;
  title: string;
  about?: string;
  color: string;
  children: ReactNode;
  news?: number;
}) {
  const open = () => usePhoneStore.getState().openApp(id);
  const last = usePhoneStore((s) => s.last === id);
  return (
    <button
      role="tab"
      aria-selected={false}
      data-arrows={last ? 'start' : undefined}
      className="tile"
      data-testid={`open-${id}`}
      title={about}
      aria-label={news ? `${title}, ${news} new` : title}
      onClick={open}
    >
      <span className="tile__icon" style={{ backgroundColor: color }}>
        {children}
        {news > 0 && <b className="tile__news">{news > 9 ? '9+' : news}</b>}
      </span>
      <span className="tile__name">{title}</span>
    </button>
  );
}

/** Clock, day, weather and the next class. */
function Today() {
  const label = useClockStore((s) => s.label);
  const live = useClockStore((s) => s.live);
  const report = useWeatherStore((s) => s.report);
  const picked = useWeatherStore((s) => s.picked);
  const timetable = useTaskStore((s) => s.timetable);
  const picture = usePictureStore((s) => s.picture);
  const [day = '', time] = label.split(' ');
  const { minutes } = gameClock;
  const next = timetable.find((c) => c.day === gameClock.day && c.to > minutes);
  const weather = live
    ? report && `${Math.round(report.temperature)}° ${report.name}`
    : WEATHERS[picked].name;
  return (
    <div className="home-today">
      {picture && <img className="home-today__me" src={picture} alt="You" />}
      <strong>{time}</strong>
      <p>
        {LONG_DAY[day] ?? DAYS[gameClock.day]}
        {weather && ` · ${weather}`}
      </p>
      <p className="today__next">
        {next
          ? next.from > minutes
            ? `${clock(next.from)} ${next.course}, ${next.room}`
            : `Now: ${next.course}, ${next.room}`
          : 'No more classes today'}
      </p>
      <DailyOnPhone />
    </div>
  );
}

/** Invitations of friends that have not been answered, and other messages. */
function useUnanswered(): number {
  useClockStore((s) => s.label);
  useTaskStore((s) => s.rev);
  const roll = useAppStore((s) => s.profile?.rollNumber ?? '');
  const others = useExtrasStore((s) => s.messages.filter((m) => m.open).length);
  const { engine, replied } = useTaskStore.getState();
  const friends = friendMessages(engine.doc, gameClock.day, roll).filter(
    (m) =>
      m.sentAt <= gameClock.minutes &&
      !replied[`${gameClock.day}:${m.friendId}`],
  );
  return friends.length + others;
}

export function HomeScreen() {
  const label = useClockStore((s) => s.label); // the wallpaper follows the hour
  const unread = useChatStore((s) => s.unread);
  const friends = useUnanswered();
  // The app of the last time has the focus: Enter opens it again.
  const home = useRef<HTMLDivElement>(null);
  useEffect(() => {
    home.current
      ?.querySelector<HTMLElement>('[data-arrows="start"]')
      ?.focus({ preventScroll: true });
  }, []);
  // 1 to 4 open the dock, wherever the focus is.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const n = Number(/^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1] ?? 0);
      const app = BUILT_IN[n - 1];
      if (!app || n > DOCK || e.repeat || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      usePhoneStore.getState().openApp(app.id);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const news: Record<string, number> = { messages: friends, chat: unread };
  const built = (from: number, to?: number) =>
    BUILT_IN.slice(from, to).map((b) => (
      <Tile key={b.id} {...b} news={news[b.id] ?? 0}>
        <PhoneIcon name={b.title} />
      </Tile>
    ));
  return (
    <div
      ref={home}
      role="tablist"
      aria-label="Apps"
      className="home"
      data-clock={label}
    >
      <Wallpaper />
      <Today />
      <div className="home__apps" role="presentation">
        {PHONE_APPS.map((a) => (
          <Tile key={a.id} {...a} news={news[a.id] ?? 0}>
            <svg
              className="phone-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.7}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d={a.icon} />
            </svg>
          </Tile>
        ))}
        {built(DOCK)}
      </div>
      <div className="home__dock" role="presentation">
        {built(0, DOCK)}
      </div>
    </div>
  );
}

/** x, y, size: spread evenly without looking even. */
const STARS = Array.from({ length: 34 }, (_, i): [number, number, number] => [
  (i * 97.3) % 332,
  12 + ((i * 61.7) % 330),
  0.6 + ((i * 7) % 5) * 0.16,
]);
/** The campus arches under the sky of this hour (own drawing). */
function Wallpaper() {
  const sky = skyPicture(gameClock.minutes);
  const night = sky.lamps > 0.3;
  return (
    <svg
      className="home__wall"
      viewBox="0 0 332 640"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden
    >
      <defs>
        <linearGradient id="home-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={sky.zenith} />
          <stop offset="0.55" stopColor={sky.middle} />
          <stop offset="0.9" stopColor={sky.horizon} />
        </linearGradient>
        <linearGradient id="home-shade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0a0f33" stopOpacity="0.5" />
          <stop offset="0.4" stopColor="#0a0f33" stopOpacity="0.22" />
          <stop offset="1" stopColor="#0a0f33" stopOpacity="0.72" />
        </linearGradient>
      </defs>
      <rect width="332" height="640" fill="url(#home-sky)" />
      {STARS.map(([x, y, r]) => (
        <circle
          key={x}
          cx={x}
          cy={y}
          r={r}
          fill="#fff"
          opacity={sky.stars * 0.8}
        />
      ))}
      {/* Low over the roofs, below the apps. */}
      <circle
        cx={30 + sky.disc.x * 272}
        cy={425 - sky.disc.y * 55}
        r={sky.disc.moon ? 13 : 20}
        fill={sky.disc.moon ? '#e9edf7' : '#fff0c4'}
        opacity={0.9}
      />
      <g fill={night ? '#23121d' : '#7d3a2a'}>
        <path d="M0 640 V452 h22 v-10 h18 v10 h28 v-28 q22 -40 44 0 v28 h108 v-28 q22 -40 44 0 v28 h28 v-10 h18 v10 h22 V640 Z" />
      </g>
      <path
        d="M0 470 h332"
        stroke="#38c2c9"
        strokeWidth="5"
        opacity={night ? 0.35 : 0.8}
      />
      <g fill={night ? '#ffc978' : '#3a1a1c'} opacity={night ? 0.85 : 0.7}>
        {[14, 78, 142, 206, 270].map((x) => (
          <path
            key={x}
            d={`M${x} 640 V540 q0 -26 24 -40 q24 14 24 40 V640 Z`}
          />
        ))}
      </g>
      <rect width="332" height="640" fill="url(#home-shade)" />
    </svg>
  );
}
