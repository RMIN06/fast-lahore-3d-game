import { useEffect } from 'react';
import type { CSSProperties } from 'react';
import { MINIGAMES } from '../../minigames/registry';
import { useAppStore } from '../../state/app-store';
import { gamesHere, useGuideStore } from '../../state/guide-store';
import { useMiniGameStore } from '../../state/minigame-store';
import { useTaskStore } from '../../state/task-store';
import { DailyLine } from '../DailyGoal';
import { useMenuStore } from '../menus/store';
import { useSide } from '../side';
import { useSheet } from '../title/stage';
import { outcomeOf } from './outcome';
import './cards.css';

type Last = NonNullable<ReturnType<typeof useMiniGameStore.getState>['last']>;

const putAway = () => useMiniGameStore.setState({ last: undefined });

/** So long the line about a game that was left stays (ms). */
const LEFT_MS = 3600;

export function ResultCard({ last }: { last: Last }) {
  const { finished, details, score } = last;
  // "Another time, then." is a result too, but there is nothing to show for it.
  const something = details?.length || (score && Object.keys(score).length);
  return finished && something ? <Result last={last} /> : <Left last={last} />;
}

/** Nothing came of it: one line that goes by itself. */
function Left({ last }: { last: Last }) {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (useMiniGameStore.getState().last === last) putAway();
    }, LEFT_MS);
    return () => window.clearTimeout(timer);
  }, [last]);
  return (
    <p className="left-line" role="status" data-testid="mg-result">
      <b>{last.title}</b> {last.finished ? last.summary : 'You left the game.'}
      <button tabIndex={-1} aria-label="Close" onClick={putAway}>
        <svg viewBox="0 0 16 16" aria-hidden>
          <path d="M3 3 13 13 M13 3 3 13" />
        </svg>
      </button>
    </p>
  );
}

/** Another game: what else is played at this place, or the page with all of them. */
function other() {
  putAway();
  const here = gamesHere();
  if (here.length > 1 || (here[0] && MINIGAMES[here[0]].modes.length > 1)) {
    useGuideStore.setState({ here });
    useAppStore.getState().setOverlay('play');
    return;
  }
  useAppStore.getState().setOverlay('pause');
  useMenuStore.setState({ page: 'games' });
}

/** Petals of marigold and rose, as they are thrown at a wedding. */
const PETALS = Array.from({ length: 22 }, (_, i) => ({
  '--x': `${(i * 137) % 100}%`,
  '--late': `${((i * 61) % 100) / 60}s`,
  '--long': `${2.6 + ((i * 29) % 100) / 70}s`,
  '--far': `${((i * 83) % 160) - 80}px`,
  '--turn': `${300 + ((i * 47) % 400)}deg`,
  background: ['#ffb224', '#ff5d7a', '#ff8a3c'][i % 3],
})) as CSSProperties[];

/** The result first, then the numbers that matter, then what comes next. */
function Result({ last }: { last: Last }) {
  const page = useSide<HTMLElement>('left', undefined, useSheet<HTMLElement>());
  const seated = useTaskStore((s) => Boolean(s.seated));
  const { feel, head, numbers } = outcomeOf(last.summary, last.score);
  const way = MINIGAMES[last.id].modes.find((m) => m.id === last.mode)?.label;
  return (
    <section
      ref={page}
      className={`cards-page result minigame-hud--result result--${feel}`}
      role="status"
      data-testid="mg-result"
      data-feel={feel}
    >
      <div className="result__wash" />
      {(feel === 'won' || last.best?.isNew) && (
        <div className="result__petals" aria-hidden>
          {PETALS.map((style, i) => (
            <i key={i} style={style} />
          ))}
        </div>
      )}
      <div className="cards-words">
        <p className="cards-ask">
          {last.title}
          {way && <span>{way}</span>}
        </p>
        <h2 key={head}>{head}</h2>
        {numbers.length > 0 && (
          <ul className="result__numbers">
            {numbers.map((n) => (
              <li key={n.label}>
                <b>{n.value}</b> <span>{n.label}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="result__line">{last.summary}</p>
        {last.best && (
          <p
            className={`result__best${last.best.isNew ? ' is-new' : ''}`}
            data-testid="mg-best"
          >
            {last.best.isNew ? <b>New best!</b> : 'Your best so far:'}{' '}
            {last.best.best.text}
          </p>
        )}
        <DailyLine game={last.id} />
        {last.details && last.details.length > 0 && (
          <ul className="result__more">
            {last.details.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
        <div className="result__next">
          {last.mode !== undefined && (
            <button
              className="is-first"
              data-testid="mg-again"
              onClick={() => {
                const { start } = useMiniGameStore.getState();
                const why = start(last.id, last.mode!);
                if (!why) return;
                putAway();
                useTaskStore.getState().notify(why);
              }}
            >
              Play again
            </button>
          )}
          {!seated && (
            <button data-testid="mg-other" onClick={other}>
              Another game
            </button>
          )}
          <button onClick={putAway}>Close</button>
        </div>
      </div>
    </section>
  );
}
