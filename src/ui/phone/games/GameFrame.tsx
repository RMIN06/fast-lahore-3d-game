import { useCallback, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { Manual } from './kit';
import { useBest } from './session-best';

/** The frame of every phone game: score, board, how to play, keys. */
export function GameFrame({
  id,
  score,
  label = 'Score',
  middle,
  how,
  keys,
  children,
  cover,
  actions,
  manual: { reading, read },
}: {
  id: string;
  score: string | number;
  label?: string;
  /** Between score and best: level, over, lives. */
  middle?: ReactNode;
  /** How to play, a few short sentences, shown the first time. */
  how: readonly string[];
  /** One line under the board. */
  keys: ReactNode;
  children: ReactNode;
  /** Over the board: paused, finished. */
  cover?: ReactNode;
  actions?: ReactNode;
  manual: Manual;
}) {
  const best = useBest((s) => s.best[id]?.text);
  const root = useRef<HTMLDivElement>(null);
  const go = useCallback(() => {
    read(false);
    root.current?.focus({ preventScroll: true });
  }, [read]);
  // The keys belong to the game at once, not to the tile that opened it.
  useEffect(() => root.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    if (!reading) return;
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'Space' && e.code !== 'Enter') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      go();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [reading, go]);
  return (
    <div
      className="phone-game"
      data-arrows="own"
      data-testid={`game-on-${id}`}
      ref={root}
      tabIndex={-1}
    >
      <div className="phone-game__bar">
        <p>
          <small>{label}</small>
          <b data-testid="pg-score">{score}</b>
        </p>
        <p className="phone-game__middle">{middle}</p>
        <p>
          <small>Best</small>
          <b>{best ?? '–'}</b>
        </p>
      </div>
      <div className="phone-game__board">
        {children}
        {reading ? (
          <div className="phone-game__cover" data-testid="pg-how">
            <h3>How to play</h3>
            <ul>
              {how.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <button className="primary" onClick={go}>
              Play <kbd>Space</kbd>
            </button>
          </div>
        ) : (
          cover && <div className="phone-game__cover">{cover}</div>
        )}
      </div>
      <div className="phone-game__foot">
        <small>{keys}</small>
        <span>
          {actions}
          <button
            onClick={() => read(true)}
            aria-label="How to play"
            title="How to play"
          >
            ?
          </button>
        </span>
      </div>
    </div>
  );
}
