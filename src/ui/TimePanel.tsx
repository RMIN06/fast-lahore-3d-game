import { useState } from 'react';
import type { FormEvent } from 'react';
import { gameClock, useClockStore } from '../state/clock-store';
import { useAppStore } from '../state/app-store';
import { useWeatherStore } from '../state/weather-store';
import { WEATHERS } from '../systems/weather';
import type { WeatherName } from '../systems/weather';
import { DAYS, SPEEDS, formatTime, parseTime, sunTimes } from '../systems/time';
import { ClockChoice } from './ClockChoice';
import { SkyDrawing } from './menus/SkyDrawing';
import { cameFrom, goBack } from './menus/store';
import { useBack } from './menus/use-back';
import { useSide } from './side';

/** Minutes of a half-typed time, or undefined. */
const minutesOf = (text: string) => {
  try {
    return parseTime(text);
  } catch {
    return undefined;
  }
};

/** One press to the hours one wants most; dusk is that of the season. */
const HOURS: readonly (readonly [string, () => number])[] = [
  ['Morning', () => 8 * 60],
  ['Noon', () => 12.5 * 60],
  ['Sunset', () => sunTimes().set - 12],
  ['Night', () => 21.5 * 60],
];

/** Time panel (T): pause, speed, set time and day (GAMEPLAY_SPEC §4). */
export function TimePanel() {
  const panelOpen = useAppStore((s) => s.overlay === 'time');
  // Mounted only while open so its fields start from the current game time.
  return panelOpen ? <TimePanelBody /> : null;
}

/** Lahore's weather now, or the player's choice for the fast day. */
function WeatherLine({ live }: { live: boolean }) {
  const { report, picked, pick } = useWeatherStore();
  if (!live)
    return (
      <label className="time-panel__weather">
        Weather
        <select
          value={picked}
          onChange={(e) => pick(e.target.value as WeatherName)}
        >
          {Object.entries(WEATHERS).map(([id, w]) => (
            <option key={id} value={id}>
              {w.name}
            </option>
          ))}
        </select>
      </label>
    );
  if (!report)
    return (
      <p className="panel__hint" data-testid="weather">
        The real weather has not arrived; you see a usual day of the season.
      </p>
    );
  return (
    <p data-testid="weather">
      {report.name}, {report.temperature} °C in Lahore{' '}
      <small>
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
          Weather data by Open-Meteo.com
        </a>
      </small>
    </p>
  );
}

function TimePanelBody() {
  const { label, speed, paused, live, setSpeed, setPaused, setTime } =
    useClockStore();
  useBack(goBack, cameFrom() !== null);
  const [time, setTimeText] = useState(() => formatTime(gameClock.minutes));
  const [day, setDay] = useState(() => gameClock.day);
  const [error, setError] = useState('');
  const side = useSide<HTMLElement>();

  const apply = (event: FormEvent) => {
    event.preventDefault();
    try {
      setTime(parseTime(time), day);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <section
      ref={side}
      className="time-panel"
      role="dialog"
      aria-label="Time panel"
    >
      {/* The window shows the sky of the time you are choosing. */}
      <svg
        className="time-panel__sky"
        viewBox="0 26 280 106"
        preserveAspectRatio="xMidYMax slice"
        aria-hidden
      >
        <SkyDrawing
          minutes={
            live ? gameClock.minutes : (minutesOf(time) ?? gameClock.minutes)
          }
        />
      </svg>
      <div className="time-panel__controls">
        <h2>
          Time <span className="gone">· </span>
          <b>{label}</b>
        </h2>
        <ClockChoice name="clock-panel" />
        <WeatherLine live={live} />
        {live ? (
          <p className="panel__hint">
            It is this time in Lahore right now. For another hour, choose the
            fast day. Press T or Esc to close.
          </p>
        ) : (
          <>
            <div className="time-panel__row" role="group" aria-label="Speed">
              <button aria-pressed={paused} onClick={() => setPaused(!paused)}>
                {paused ? 'Resume' : 'Pause'}
              </button>
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  aria-pressed={!paused && speed === s}
                  onClick={() => {
                    setSpeed(s);
                    setPaused(false);
                  }}
                >
                  ×{s}
                </button>
              ))}
            </div>
            <div className="time-panel__row" role="group" aria-label="Go to">
              {HOURS.map(([name, at]) => (
                <button
                  key={name}
                  onClick={() => {
                    const minutes = Math.round(at());
                    setTime(minutes, day);
                    setTimeText(formatTime(minutes));
                    setError('');
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
            <form className="time-panel__row" onSubmit={apply}>
              <label>
                Day
                <select
                  value={day}
                  onChange={(event) => setDay(Number(event.target.value))}
                >
                  {DAYS.map((name, i) => (
                    <option key={name} value={i}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Time
                <input
                  type="time"
                  value={time}
                  onChange={(event) => setTimeText(event.target.value)}
                  required
                />
              </label>
              <button type="submit" className="primary">
                Set time
              </button>
            </form>
            {error && <p role="alert">{error}</p>}
            <p className="panel__hint">
              1 real minute = 1 game hour at ×1. Press T or Esc to close.
            </p>
          </>
        )}
        <button onClick={goBack}>{cameFrom() ? 'Back' : 'Close'}</button>
      </div>
    </section>
  );
}
