import { lazy, Suspense, useEffect, useRef } from 'react';
import type { MouseEvent } from 'react';
import type { BoardHud, MiniGameHud as Hud } from '../minigames/types';
import { WORLD_GAMES } from '../minigames/schema';
import type { MiniGameId } from '../minigames/schema';
import { useAppStore } from '../state/app-store';
import { useConductStore } from '../state/conduct-store';
import { useMiniGameStore } from '../state/minigame-store';
import { useTaskStore } from '../state/task-store';
import { keepsBest } from '../systems/best-results';
import { DailyLine } from './DailyGoal';
import { KeysBar } from './KeysBar';
import { MatchBoard } from './MatchBoard';
import { useSide } from './side';
import './minigame-hud.css';

const ClassHud = lazy(() => import('./ClassHud'));
const SeatMenu = lazy(() => import('./SeatMenu'));

/** The menus of the cricket match. */
const GroundMenu = lazy(() => import('./GroundMenu'));

const StoryPanel = lazy(() => import('../stories/ui/StoryPanel'));

/** The screen of the games around the campus, fetched with the first of them. */
const WorldHud = lazy(() => import('./world/WorldHud'));

const NO_KEYS: NonNullable<Hud['keys']> = [];

/** The game that runs, or the offer beside a classroom chair. */
export function MiniGameHud() {
  const seated = useTaskStore((s) => Boolean(s.seated));
  const playing = useMiniGameStore((s) => Boolean(s.active));
  return (
    <>
      <GameHud />
      {seated && !playing && (
        <Suspense fallback={null}>
          <SeatMenu />
        </Suspense>
      )}
    </>
  );
}

/** The score without a running clock in it: only a point makes the number pop. */
const pointsOf = (score = '') => score.replace(/\d+:\d\d|\d+(\.\d)? ?s\b/g, '');

/** Mini-game HUD (score, clock, controls, charge) and the result card. */
function GameHud() {
  const active = useMiniGameStore((s) => s.active);
  const hud = useMiniGameStore((s) => s.hud);
  const card = useMiniGameStore((s) => Boolean(s.card));
  const wasted = useConductStore((s) => s.wasted);
  const accident = useAppStore((s) => s.overlay === 'accident');
  const last = useMiniGameStore((s) => s.last);
  if (active && hud?.board)
    return (
      <BoardPanel
        id={active.id}
        title={active.title}
        hud={hud}
        board={hud.board}
      />
    );
  if (active && hud?.classroom)
    return (
      <Suspense fallback={null}>
        <ClassHud
          id={active.id}
          title={active.title}
          score={hud.score}
          status={hud.status}
          hud={hud.classroom}
          keys={hud.keys}
          help={hud.help}
        />
      </Suspense>
    );
  if (active && hud?.story)
    return (
      <Suspense fallback={null}>
        <StoryPanel
          id={active.id}
          title={active.title}
          story={hud.story}
          keys={hud.keys}
          help={hud.help}
        />
      </Suspense>
    );
  if (active && hud?.world)
    return (
      <Suspense fallback={null}>
        <WorldHud
          id={active.id}
          title={active.title}
          hud={hud}
          world={hud.world}
        />
      </Suspense>
    );
  if (active && hud?.own && (hud.setup || hud.question))
    return (
      <Suspense fallback={null}>
        <GroundMenu hud={hud} />
      </Suspense>
    );
  if (active && hud?.question?.menu)
    return <GameMenu title={hud.question.menu} hud={hud} />;
  // Nothing to say: a film before the game.
  if (active && hud && !hud.score && !hud.status && !hud.help) return null;
  // Under the start card nothing has begun.
  if (active && card && !hud) return null;
  if (active)
    return (
      <section
        className={hud?.own ? 'gone' : 'minigame-hud'}
        aria-label="Mini-game"
        data-testid="minigame-hud"
      >
        {hud?.match && <MatchBoard match={hud.match} />}
        <h2>{active.title}</h2>
        <strong key={pointsOf(hud?.score)} data-testid="mg-score">
          {hud?.score ?? ''}
        </strong>
        <p data-testid="mg-status">{hud?.status ?? 'Starting…'}</p>
        {hud?.charge !== undefined && (
          <div className="minigame-hud__meter" aria-label="Power">
            <span style={{ width: `${Math.round(hud.charge * 100)}%` }} />
          </div>
        )}
        {hud?.question && <Question question={hud.question} />}
        {hud && (
          // A game that draws its keys itself says so with `own`.
          <KeysBar
            id={active.id}
            keys={hud.keys ?? (hud.own ? NO_KEYS : undefined)}
            help={hud.help}
          />
        )}
      </section>
    );
  if (!last || wasted || accident) return null;
  return <Result last={last} />;
}

/** What came of the game: a band out of the left edge. */
function Result({
  last,
}: {
  last: NonNullable<ReturnType<typeof useMiniGameStore.getState>['last']>;
}) {
  const band = useSide<HTMLElement>('left');
  return (
    <section
      ref={band}
      className="minigame-hud minigame-hud--result"
      role="status"
      data-testid="mg-result"
    >
      <h2>{last.title}</h2>
      <strong>{last.finished ? last.summary : 'You left the game.'}</strong>
      {last.best && (
        <p className="minigame-hud__best" data-testid="mg-best">
          {last.best.isNew ? <b>New best!</b> : 'Your best so far:'}{' '}
          {last.best.best.text}
        </p>
      )}
      <DailyLine game={last.finished ? last.id : undefined} />
      {last.details?.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {!last.details && !WORLD_GAMES.has(last.id) && !keepsBest(last.id) && (
        <p className="panel__hint">The score of this game is not kept.</p>
      )}
      {last.mode !== undefined && (
        <button
          className="primary"
          data-testid="mg-again"
          onClick={() => useMiniGameStore.getState().start(last.id, last.mode!)}
        >
          Play again
        </button>
      )}{' '}
      <button onClick={() => useMiniGameStore.setState({ last: undefined })}>
        Close
      </button>
    </section>
  );
}

/** Questions before a game and its pause: a menu for the mouse and the keys. */
function GameMenu({ title, hud }: { title: string; hud: Hud }) {
  const choose = useMiniGameStore((s) => s.choose);
  const question = hud.question!;
  return (
    <section
      className="game-menu"
      aria-label={title}
      data-testid="minigame-hud"
    >
      <h2>{title}</h2>
      <p data-testid="mg-question">{question.text}</p>
      <ol data-many={question.options.length > 4 || undefined}>
        {question.options.map((o, i) => (
          <li key={`${question.text}:${i}`}>
            <button
              data-testid={`mg-option-${i + 1}`}
              onClick={() => choose(i)}
            >
              <kbd>{i + 1}</kbd> {o}
            </button>
          </li>
        ))}
      </ol>
      <p className="game-menu__help">{hud.help}</p>
    </section>
  );
}

function Question({ question }: { question: NonNullable<Hud['question']> }) {
  const choose = useMiniGameStore((s) => s.choose);
  return (
    <div className="minigame-hud__question">
      <pre data-testid="mg-question">{question.text}</pre>
      <ol>
        {question.options.map((o, i) => (
          <li key={`${question.text}:${i}`}>
            <button
              data-testid={`mg-option-${i + 1}`}
              onClick={() => choose(i)}
            >
              <kbd>{i + 1}</kbd> {o}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Beside the board: who plays, what happened, and the buttons. */
function BoardPanel({
  id,
  title,
  hud,
  board,
}: {
  id: MiniGameId;
  title: string;
  hud: Hud;
  board: BoardHud;
}) {
  const act = useMiniGameStore((s) => s.act);
  const moves = useRef<HTMLOListElement>(null);
  const count = board.moves?.join().length ?? 0;
  useEffect(() => {
    const list = moves.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [count]);
  // The keyboard goes back to the board after a click on a button.
  const press = (e: MouseEvent<HTMLButtonElement>, id: string) => {
    if (e.detail > 0) e.currentTarget.blur();
    act(id);
  };
  return (
    <section
      className="board-panel"
      aria-label={title}
      data-testid="minigame-hud"
      data-state={board.state}
    >
      {hud.score !== title && <h2>{title}</h2>}
      {board.players.length > 0 && (
        <ul className="board-panel__players">
          {board.players.map((p, i) => (
            <li
              key={i}
              className={p.active ? 'is-active' : undefined}
              aria-current={p.active || undefined}
            >
              <span style={{ background: p.color }} aria-hidden />
              <b>{p.name}</b>
              <small>{p.note}</small>
            </li>
          ))}
        </ul>
      )}
      <div className="board-panel__now">
        <strong data-testid="mg-score">{hud.score}</strong>
        <p data-testid="mg-status">{hud.status}</p>
      </div>
      {hud.question && <Question question={hud.question} />}
      {board.moves && board.moves.length > 0 && (
        <ol
          ref={moves}
          className={
            board.wide ? 'board-panel__moves is-wide' : 'board-panel__moves'
          }
          data-testid="mg-moves"
        >
          {board.moves.map((m) => (
            <li key={m.split(' ', 1)[0]}>{m}</li>
          ))}
        </ol>
      )}
      {board.actions.length > 0 && (
        <div className="board-panel__actions">
          {board.actions.map((a) => (
            <button
              key={a.id}
              data-testid={`mg-act-${a.id}`}
              disabled={a.disabled}
              aria-pressed={a.on}
              onClick={(e) => press(e, a.id)}
            >
              {a.label} <kbd>{a.key}</kbd>
            </button>
          ))}
        </div>
      )}
      <KeysBar id={id} keys={hud.keys} help={hud.help} />
      <p className="gone" role="status" aria-live="polite">
        {board.say}
      </p>
    </section>
  );
}
