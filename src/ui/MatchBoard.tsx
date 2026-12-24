import { createPortal } from 'react-dom';
import type { MatchHud } from '../minigames/types';
import './match-board.css';

/** Score and clock of a match, big at the top, and what the referee says. */
export function MatchBoard({ match: m }: { match: MatchHud }) {
  return createPortal(
    <div className="match-board" data-testid="match-board" data-state={m.state}>
      <div className="match-board__bar">
        <span className="match-board__side">
          <i style={{ background: m.colors[0] }} aria-hidden />
          You
        </span>
        <b>{m.you}</b>
        <span className="match-board__time">
          <strong
            className={m.last === undefined ? undefined : 'is-last'}
            data-testid="match-clock"
          >
            {m.clock}
          </strong>
          <small>{m.half}</small>
        </span>
        <b>{m.them}</b>
        <span className="match-board__side match-board__side--them">
          Them
          <i style={{ background: m.colors[1] }} aria-hidden />
        </span>
      </div>
      {m.text && (
        <p
          className={`match-board__call match-board__call--${m.tone}`}
          role="status"
          data-testid="match-call"
        >
          {m.text}
        </p>
      )}
      {m.last !== undefined && m.last > 0 && (
        <span key={m.last} className="match-board__count" aria-hidden>
          {m.last}
        </span>
      )}
    </div>,
    // Not the body: React would add all its listeners there once more.
    document.getElementById('root') ?? document.body,
  );
}
