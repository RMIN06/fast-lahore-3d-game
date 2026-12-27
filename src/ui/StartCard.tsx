import { Suspense, lazy, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { fxPlay, fxWant } from '../fx/sound';
import { cardOf } from '../minigames/cards';
import { LazySession } from '../minigames/lazy';
import { MINIGAMES } from '../minigames/registry';
import type { GameCard } from '../minigames/types';
import { useAppStore } from '../state/app-store';
import { sessionRef, useMiniGameStore } from '../state/minigame-store';
import { freeMouse } from '../state/mouse-lock';
import { TutorialButton } from '../tutorials/TutorialButton';
import { useTutorialStore } from '../tutorials/store';
import { CapRow } from './Keycaps';
import { rowsOf } from './keys-parse';
import './start-card.css';

// Everything a small game says before and around the play hangs from the top of
// the picture on two chains, like the signs of the campus: the start card, the
// Esc menu and the line that says what to do now.

const LIFT_MS = 260;

const TutorialPlayer = lazy(() => import('../tutorials/TutorialPlayer'));
/** The film of a game, over everything; fetched when somebody wants to see it. */
function Tutorials() {
  const open = useTutorialStore((s) => s.open !== undefined);
  return open ? (
    <Suspense fallback={null}>
      <TutorialPlayer />
    </Suspense>
  ) : null;
}

export function Keys({ keys }: { keys: GameCard['keys'] }) {
  return (
    <dl className="start-card__keys">
      {rowsOf(keys).map((row) => (
        <div key={row.id}>
          <dt>
            {row.hold && <em className="caps__hold">hold</em>}
            <CapRow row={row} />
          </dt>
          <dd>{row.does}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The picture of the game; a file that is not there leaves no hole. */
function Picture({ src }: { src: string }) {
  const [broken, setBroken] = useState<string>();
  if (broken === src) return null;
  return (
    <img
      className="start-card__picture"
      src={src}
      alt=""
      width={640}
      height={360}
      onError={() => setBroken(src)}
    />
  );
}

/** Keeps what was shown for a moment, so that the sign can be pulled up. */
function useLifted<T>(now: T | undefined): { seen?: T; lifted: boolean } {
  const [seen, setSeen] = useState(now);
  useEffect(() => {
    if (now !== undefined) {
      setSeen(now);
      return;
    }
    const timer = window.setTimeout(() => setSeen(undefined), LIFT_MS);
    return () => window.clearTimeout(timer);
  }, [now]);
  const shown = now ?? seen;
  return {
    ...(shown === undefined ? {} : { seen: shown }),
    lifted: now === undefined,
  };
}

function Sign({
  title,
  label,
  lifted,
  testId,
  small = false,
  children,
}: {
  title: string;
  label: string;
  lifted: boolean;
  testId: string;
  small?: boolean;
  children: ReactNode;
}) {
  useEffect(() => {
    if (lifted) return;
    freeMouse();
    fxWant('ui');
    fxPlay('fx-ui-sign');
    // Its chains hang where the clock is.
    const page = document.documentElement;
    page.classList.add('has-sign');
    return () => page.classList.remove('has-sign');
  }, [lifted]);
  return (
    <section
      className={`start-card${small ? ' start-card--menu' : ''}${lifted ? ' is-lifted' : ''}`}
      {...(lifted
        ? { 'aria-hidden': true }
        : { role: 'dialog', 'aria-label': label, 'data-testid': testId })}
    >
      <div className="start-card__plate">
        <h2>{title}</h2>
        {children}
      </div>
    </section>
  );
}

/** The start card, and the tutorial that it offers. */
export function StartCard() {
  return (
    <>
      <Card />
      <Tutorials />
    </>
  );
}

/** Before a game: one picture, one sentence, the keys, Start. No clock runs. */
function Card() {
  const id = useMiniGameStore((s) => s.active?.id);
  const card = useMiniGameStore((s) => s.card);
  const name = useMiniGameStore((s) => s.active?.title);
  const [title, setTitle] = useState(name ?? '');
  const wasted = useAppStore(
    (s) => s.overlay === 'wasted' || s.overlay === 'accident',
  );
  const { seen, lifted } = useLifted(card);
  useEffect(() => {
    if (card && name) setTitle(name);
  }, [card, name]);
  if (!seen || wasted) return null;
  const { begin, exit } = useMiniGameStore.getState();
  // Started with E at its place: how to play is asked here, not on one more screen.
  const session = sessionRef.current;
  const ways = session instanceof LazySession && !lifted ? session.asks : [];
  const pick = (i: number) => {
    if (session instanceof LazySession) session.pick(i);
    begin();
  };
  return (
    <Sign
      title={name ?? title}
      label={name ?? title}
      lifted={lifted}
      testId="start-card"
    >
      {seen.picture && <Picture src={seen.picture} />}
      <p data-testid={ways.length ? 'mg-question' : undefined}>{seen.goal}</p>
      <Keys keys={seen.keys} />
      {id && !lifted && <TutorialButton id={id} />}
      {ways.length > 1 && (
        <div className="menu start-card__ways">
          {ways.map((way, i) => (
            <button
              key={way.id}
              className={i ? '' : 'primary'}
              data-testid={`mg-option-${i + 1}`}
              onClick={() => pick(i)}
            >
              <kbd>{i + 1}</kbd> {way.label}
            </button>
          ))}
        </div>
      )}
      <div
        className={`menu start-card__go${ways.length > 1 ? ' is-only-leave' : ''}`}
      >
        {ways.length < 2 && (
          <button
            className="primary"
            data-testid="card-start"
            disabled={lifted}
            onClick={() => pick(0)}
          >
            Start <kbd>E</kbd>
          </button>
        )}
        <button
          data-testid="card-leave"
          disabled={lifted}
          onClick={exit}
          className="start-card__leave"
        >
          Leave <kbd>Esc</kbd>
        </button>
      </div>
    </Sign>
  );
}

/** Esc in a game: go on, once more, or out. */
export function GameEscMenu() {
  const open = useMiniGameStore((s) => s.menu);
  const active = useMiniGameStore((s) => s.active);
  // Games with a page of their own before the start have no card.
  const works = useMiniGameStore((s) => (s.menu ? s.hud?.keys : undefined));
  const wasted = useAppStore(
    (s) => s.overlay === 'wasted' || s.overlay === 'accident',
  );
  if (!open || !active || wasted) return null;
  const { closeMenu, again, exit } = useMiniGameStore.getState();
  const keys = cardOf(MINIGAMES[active.id], active.mode)?.keys ?? works;
  return (
    <Sign
      title={active.title}
      label={`${active.title}: paused`}
      lifted={false}
      testId="game-esc"
      small
    >
      <p>The game waits.</p>
      {keys && keys.length > 0 && <Keys keys={keys} />}
      <TutorialButton id={active.id} />
      <div className="menu start-card__choices">
        <button className="primary" data-testid="esc-on" onClick={closeMenu}>
          <kbd>1</kbd> Go on
        </button>
        <button data-testid="esc-again" onClick={again}>
          <kbd>2</kbd> Start again
        </button>
        <button data-testid="esc-leave" className="leave" onClick={exit}>
          <kbd>3</kbd> Leave
        </button>
      </div>
    </Sign>
  );
}

/** One line at the top: what to do now. A story card that says the same is enough. */
export function GoalLine() {
  const goal = useMiniGameStore((s) =>
    s.card ||
    s.menu ||
    // A story played by hand has no card of its own.
    (!s.hud?.story?.live && s.hud?.goal === s.hud?.story?.goal)
      ? undefined
      : s.hud?.goal,
  );
  const covered = useAppStore((s) => s.overlay !== null);
  const shown = goal && !covered ? goal : undefined;
  // The other signs of a game make room (start-card.css).
  useEffect(() => {
    if (!shown) return;
    const page = document.documentElement;
    page.classList.add('has-goal');
    return () => page.classList.remove('has-goal');
  }, [shown]);
  if (!shown) return null;
  return (
    <p key={shown} className="goal-line" role="status" data-testid="goal-line">
      {shown}
    </p>
  );
}
