import { useEffect, useState } from 'react';
import { rhythmOf, useDuffStore } from '../../state/duff-store';
import { heldBy } from '../../systems/duff-control';
import { lengthOf, RHYTHMS } from '../../systems/duff';
import type { Rhythm } from '../../systems/duff';

const time = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** A duff from the front: wooden frame, skin, a ring of eight-pointed stars. */
function Cover({ rhythm, beats = false }: { rhythm: Rhythm; beats?: boolean }) {
  const [light, dark] = rhythm.cover;
  return (
    <svg viewBox="0 0 100 100" className="cover" aria-hidden>
      <rect width="100" height="100" fill={dark} />
      <circle cx="50" cy="50" r="38" fill={light} />
      <g className={beats ? 'cover__skin is-on' : 'cover__skin'}>
        <circle cx="50" cy="50" r="33" fill="#f3e6c8" />
        {Array.from({ length: 8 }, (_, i) => (
          <path
            key={i}
            d="M50 21 l2 3.200 l3.800 0.800 l-2.600 2.800 l0.400 3.800 l-3.600 -1.600 l-3.600 1.600 l0.400 -3.800 l-2.600 -2.800 l3.800 -0.800 Z"
            transform={`rotate(${i * 45 + (rhythm.seed % 45)} 50 50)`}
            fill={dark}
            opacity="0.55"
          />
        ))}
      </g>
    </svg>
  );
}

export default function DuffApp() {
  const { rhythm, on, busy, held, failed, volume } = useDuffStore();
  const { play, stop, step, setVolume, position } = useDuffStore.getState();
  const now = rhythmOf(rhythm);
  const [at, setAt] = useState(position);
  useEffect(() => {
    setAt(position());
    if (!on) return;
    const timer = window.setInterval(() => setAt(position()), 500);
    return () => window.clearInterval(timer);
  }, [on, rhythm, position]);
  const long = lengthOf(now);
  return (
    <div className="duff">
      <section className="duff__now" aria-label="Now playing">
        <Cover rhythm={now} beats={on && !busy && !held} />
        <h3>{now.title}</h3>
        <p data-testid="duff-state">
          {held && on
            ? heldBy() === 'prayer'
              ? 'Silent here. It goes on when you leave.'
              : 'Silent for a moment'
            : busy
              ? 'Getting it ready…'
              : failed
                ? 'This rhythm did not start. Press play to try again.'
                : now.about}
        </p>
        <div className="duff__line" aria-hidden>
          <i style={{ width: `${(at / long) * 100}%` }} />
        </div>
        <p className="duff__time" data-testid="duff-time">
          <span>{time(at)}</span>
          <span>{time(long)}</span>
        </p>
        <div className="duff__keys">
          <button aria-label="Previous rhythm" onClick={() => step(-1)}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M7 5 v14 M18 5.500 L9.500 12 L18 18.500 Z" />
            </svg>
          </button>
          <button
            className="primary"
            aria-label={on ? 'Pause' : 'Play'}
            data-testid="duff-play"
            onClick={() => (on ? stop() : play())}
          >
            <svg viewBox="0 0 24 24" aria-hidden>
              <path
                d={on ? 'M8.500 6 v12 M15.500 6 v12' : 'M8 5 L19 12 L8 19 Z'}
              />
            </svg>
          </button>
          <button aria-label="Next rhythm" onClick={() => step(1)}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M17 5 v14 M6 5.500 L14.500 12 L6 18.500 Z" />
            </svg>
          </button>
        </div>
        <label className="duff__volume">
          <span className="gone">Duff volume</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(volume * 100)}
            onChange={(e) => setVolume(Number(e.target.value) / 100)}
          />
        </label>
      </section>
      <ul className="duff__list">
        {RHYTHMS.map((r) => (
          <li key={r.id}>
            <button
              className="game-row"
              aria-current={r.id === now.id}
              data-testid={`rhythm-${r.id}`}
              onClick={() => play(r.id)}
            >
              <Cover rhythm={r} />
              <span>
                <strong>{r.title}</strong>
                <small>{r.about}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="panel__hint">
        One duff, played by hand. It goes on while you walk, gets soft when
        somebody talks to you, and is silent where people pray.
      </p>
    </div>
  );
}
