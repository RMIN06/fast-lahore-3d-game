import { useState } from 'react';
import type { FormEvent } from 'react';
import { gameClock, useClockStore } from '../state/clock-store';
import { useAppStore } from '../state/app-store';
import { DAYS, SPEEDS, formatTime, parseTime } from '../systems/time';
import { SkyWindow } from './SkyWindow';

/** Minutes of a half-typed time, or undefined. */
const minutesOf = (text: string) => {
  try {
    return parseTime(text);
  } catch {
    return undefined;
  }
};

/** Time panel (T): pause, speed, set time and day (GAMEPLAY_SPEC §4). */
export function TimePanel() {
  const panelOpen = useAppStore((s) => s.overlay === 'time');
  // Mounted only while open so its fields start from the current game time.
  return panelOpen ? <TimePanelBody /> : null;
}

function TimePanelBody() {
  const { label, speed, paused, setSpeed, setPaused, setTime } =
    useClockStore();
  const setOverlay = useAppStore((s) => s.setOverlay);
  const [time, setTimeText] = useState(() => formatTime(gameClock.minutes));
  const [day, setDay] = useState(() => gameClock.day);
  const [error, setError] = useState('');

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
    <section className="time-panel" role="dialog" aria-label="Time panel">
      {/* The window shows the sky of the time you are choosing. */}
      <SkyWindow minutes={minutesOf(time) ?? gameClock.minutes} />
      <div className="time-panel__controls">
        <h2>
          Time <span className="gone">· </span>
          <b>{label}</b>
        </h2>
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
        <button onClick={() => setOverlay(null)}>Close</button>
      </div>
    </section>
  );
}
