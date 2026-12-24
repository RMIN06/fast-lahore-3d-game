import { useEffect, useState } from 'react';
import { useMusicStore } from '../../state/music-store';
import { heldBy } from '../../systems/music-control';
import { lengthOf, TRACKS } from '../../systems/lofi';
import type { Track } from '../../systems/lofi';

const time = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** A record cover: arches or rings, from the piece's own numbers. */
function Cover({ track, spin = false }: { track: Track; spin?: boolean }) {
  const [light, dark] = track.cover;
  return (
    <svg viewBox="0 0 100 100" className="cover" aria-hidden>
      <rect width="100" height="100" fill={dark} />
      <circle cx={30 + (track.seed % 40)} cy="34" r="17" fill={light} />
      {[0, 1, 2, 3].map((i) => (
        <path
          key={i}
          d={`M${-6 + i * 28} 100 V${66 + ((track.seed * (i + 3)) % 14)} q12 -18 24 0 V100 Z`}
          fill={light}
          opacity={0.28 + 0.14 * ((i + track.seed) % 4)}
        />
      ))}
      {spin && (
        <g className="cover__bars" fill="#fff">
          {[0, 1, 2, 3].map((i) => (
            <rect key={i} x={38 + i * 7} y="40" width="4" height="20" rx="2" />
          ))}
        </g>
      )}
    </svg>
  );
}

export default function MusicApp() {
  const { track, on, busy, held, volume } = useMusicStore();
  const { play, stop, step, setVolume, position } = useMusicStore.getState();
  const now = TRACKS.find((t) => t.id === track) ?? TRACKS[0]!;
  const [at, setAt] = useState(position);
  useEffect(() => {
    setAt(position());
    if (!on) return;
    const timer = window.setInterval(() => setAt(position()), 500);
    return () => window.clearInterval(timer);
  }, [on, track, position]);
  const long = lengthOf(now);
  return (
    <div className="music">
      <section className="music__now" aria-label="Now playing">
        <Cover track={now} spin={on && !busy && !held} />
        <h3>{now.title}</h3>
        <p data-testid="music-state">
          {held && on
            ? heldBy() === 'prayer'
              ? 'Silent here. It goes on when you leave.'
              : 'Silent for a moment'
            : busy
              ? 'Getting it ready…'
              : now.about}
        </p>
        <div className="music__line" aria-hidden>
          <i style={{ width: `${(at / long) * 100}%` }} />
        </div>
        <p className="music__time" data-testid="music-time">
          <span>{time(at)}</span>
          <span>{time(long)}</span>
        </p>
        <div className="music__keys">
          <button aria-label="Previous piece" onClick={() => step(-1)}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M7 5 v14 M18 5.500 L9.500 12 L18 18.500 Z" />
            </svg>
          </button>
          <button
            className="primary"
            aria-label={on ? 'Pause' : 'Play'}
            data-testid="music-play"
            onClick={() => (on ? stop() : play())}
          >
            <svg viewBox="0 0 24 24" aria-hidden>
              <path
                d={on ? 'M8.500 6 v12 M15.500 6 v12' : 'M8 5 L19 12 L8 19 Z'}
              />
            </svg>
          </button>
          <button aria-label="Next piece" onClick={() => step(1)}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M17 5 v14 M6 5.500 L14.500 12 L6 18.500 Z" />
            </svg>
          </button>
        </div>
        <label className="music__volume">
          <span className="gone">Music volume</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(volume * 100)}
            onChange={(e) => setVolume(Number(e.target.value) / 100)}
          />
        </label>
      </section>
      <ul className="music__list">
        {TRACKS.map((t) => (
          <li key={t.id}>
            <button
              className="game-row"
              aria-current={t.id === now.id}
              data-testid={`track-${t.id}`}
              onClick={() => play(t.id)}
            >
              <Cover track={t} />
              <span>
                <strong>{t.title}</strong>
                <small>{t.about}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="panel__hint">
        It plays on while you walk, gets soft when somebody talks to you, and is
        silent where people pray.
      </p>
    </div>
  );
}
