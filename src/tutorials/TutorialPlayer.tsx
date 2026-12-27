import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { LazySession } from '../minigames/lazy';
import { MINIGAMES } from '../minigames/registry';
import type { MiniGameId } from '../minigames/schema';
import {
  gameInput,
  sessionRef,
  useMiniGameStore,
} from '../state/minigame-store';
import { freeMouse, takeMouse } from '../state/mouse-lock';
import { CapRow } from '../ui/Keycaps';
import { capsOf } from '../ui/keys-parse';
import { listenAsPlayer } from './keys';
import { loadTutorial, useTutorialStore } from './store';
import { STAGE } from './types';
import type { Tutorial, TutorialStep } from './types';
import './tutorial-player.css';

// The film of a tutorial, over everything. The game under it stands still
// (MiniGameHost) and hears no key (keys.ts). A step repeats until Next.

/** The step comes and goes softly at both ends of its loop (s). */
const FADE = 0.22;
/** With "less movement" in the system: still pictures, this long each (s). */
const STILL = 2.4,
  STILLS = [0.14, 0.38, 0.62, 0.86];
/** Presses at least this long show how long they are held (s). */
const LONG_PRESS = 0.55;

/** How many ways to play the start card asks about. */
const asks = () => {
  const session = sessionRef.current;
  return session instanceof LazySession ? session.asks.length : 0;
};
const wantsStill = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function TutorialPlayer() {
  const id = useTutorialStore((s) => s.open);
  if (!id) return null;
  return createPortal(<Player key={id} id={id} />, document.body);
}

function Player({ id }: { id: MiniGameId }) {
  const [tutorial, setTutorial] = useState<Tutorial>();
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  /** Moves the film back to the beginning of the step. */
  const again = useRef<() => void>(() => undefined);
  // A card that still asks how to play is not skipped.
  const atCard = useMiniGameStore((s) => s.card !== undefined) && asks() < 2;
  const last = tutorial ? at === tutorial.steps.length - 1 : false;

  useEffect(() => {
    let gone = false;
    loadTutorial(id).then(
      (t) => !gone && setTutorial(t),
      () => !gone && setFailed(true),
    );
    return () => {
      gone = true;
    };
  }, [id]);

  // The mouse is needed for the buttons; a game that had it gets it back.
  useEffect(() => {
    const had = document.pointerLockElement;
    const before = document.activeElement;
    freeMouse();
    gameInput.clear();
    dialog.current?.focus({ preventScroll: true });
    return () => {
      gameInput.clear();
      const { card, menu, active, request } = useMiniGameStore.getState();
      if (had instanceof HTMLElement && active && !card && !menu && !request)
        takeMouse(had);
      else if (before instanceof HTMLElement && before.isConnected)
        before.focus({ preventScroll: true });
    };
  }, []);

  const close = useCallback(() => useTutorialStore.getState().close(), []);
  /** "Got it, play" does what it says when only the start card is waiting. */
  const play = useCallback(() => {
    close();
    const { card, begin } = useMiniGameStore.getState();
    if (!card || asks() > 1) return;
    const session = sessionRef.current;
    if (session instanceof LazySession) session.pick(0);
    begin();
  }, [close]);
  const go = useCallback(
    (by: number) => {
      const next = at + by;
      if (!tutorial || next < 0) return;
      if (next >= tutorial.steps.length) return;
      setAt(next);
      setPaused(false);
    },
    [at, tutorial],
  );
  const pause = useCallback(() => setPaused((p) => !p), []);
  const repeat = useCallback(() => {
    again.current();
    setPaused(false);
  }, []);

  useEffect(
    () =>
      listenAsPlayer((event) => {
        const on = document.activeElement;
        const chosen =
          on instanceof HTMLButtonElement &&
          dialog.current?.contains(on) &&
          on.matches(':focus-visible');
        switch (event.code) {
          case 'ArrowRight':
            go(1);
            break;
          case 'ArrowLeft':
            go(-1);
            break;
          case 'Space':
            // A button that was chosen with Tab does its own work.
            if (chosen) return;
            if (!event.repeat) pause();
            break;
          case 'Enter':
          case 'NumpadEnter':
            if (chosen) return;
            if (event.repeat) break;
            if (last || failed) play();
            else go(1);
            break;
          case 'KeyR':
            if (!event.repeat) repeat();
            break;
          case 'Escape':
            close();
            break;
          case 'Tab': {
            // Stays in here.
            const all = [
              ...dialog.current!.querySelectorAll<HTMLElement>(
                'button:enabled',
              ),
            ];
            const i = all.indexOf(on as HTMLElement),
              n = all.length;
            all[(i + (event.shiftKey ? (i < 0 ? 0 : -1) : 1) + n) % n]?.focus();
            break;
          }
          default:
            return;
        }
        event.preventDefault();
      }),
    [close, failed, go, last, pause, play, repeat],
  );

  /** After a click the keys belong to the film again, not to the button. */
  const click = (what: () => void) => () => {
    what();
    dialog.current?.focus({ preventScroll: true });
  };
  const { title } = MINIGAMES[id];
  const step = tutorial?.steps[at];
  const theme = tutorial?.theme;
  return (
    <div
      ref={dialog}
      className="tutorial"
      role="dialog"
      aria-modal
      aria-label={`${title}: tutorial`}
      tabIndex={-1}
      data-testid="tutorial"
      data-step={at + 1}
      data-paused={paused}
      style={
        theme &&
        ({
          '--back': theme.back,
          '--main': theme.main,
          '--accent': theme.accent,
        } as CSSProperties)
      }
    >
      <button className="tutorial__close" onClick={close}>
        Close <kbd>Esc</kbd>
      </button>
      <div className="tutorial__sheet">
        <div className="tutorial__stage">
          {step && theme && (
            <Film
              step={step}
              back={theme.back}
              paused={paused}
              onAgain={(fn) => (again.current = fn)}
            />
          )}
          {failed && (
            <p className="tutorial__failed">
              The tutorial could not be loaded. The keys are on the card.
            </p>
          )}
        </div>
        <div className="tutorial__bar">
          <div className="tutorial__keys" aria-hidden>
            {step?.keys?.map((k) => (
              <Keys key={k.key} name={k.key} />
            ))}
          </div>
          <div className="tutorial__words" aria-live="polite">
            <p className="tutorial__kicker">
              {title}
              {tutorial && (
                <span>
                  {' '}
                  · {at + 1} of {tutorial.steps.length}
                </span>
              )}
            </p>
            {step && (
              <div key={at} className="tutorial__says">
                <h2>{step.title}</h2>
                <p>{step.text}</p>
                {step.keys && step.keys.length > 0 && (
                  <p className="gone">
                    Keys: {step.keys.map((k) => k.key).join(', ')}
                  </p>
                )}
              </div>
            )}
          </div>
          <div className="tutorial__side">
            <div className="tutorial__go">
              <button
                disabled={at === 0}
                data-testid="tutorial-back"
                onClick={click(() => go(-1))}
              >
                <kbd>←</kbd> Back
              </button>
              {last || failed ? (
                <button
                  className="is-main"
                  data-testid="tutorial-done"
                  onClick={play}
                >
                  {atCard ? 'Got it, play' : 'Got it'}
                </button>
              ) : (
                <button
                  className="is-main"
                  data-testid="tutorial-next"
                  onClick={click(() => go(1))}
                >
                  Next <kbd>→</kbd>
                </button>
              )}
            </div>
            <div className="tutorial__film">
              <button
                aria-label={paused ? 'Go on (Space)' : 'Pause (Space)'}
                title={paused ? 'Go on (Space)' : 'Pause (Space)'}
                onClick={click(pause)}
              >
                <svg viewBox="0 0 20 20" aria-hidden>
                  <path
                    d={paused ? 'M5 3v14l12-7Z' : 'M4 3h4v14H4Zm8 0h4v14h-4Z'}
                  />
                </svg>
              </button>
              <button
                aria-label="Play this step again (R)"
                title="Play this step again (R)"
                onClick={click(repeat)}
              >
                <svg viewBox="0 0 20 20" aria-hidden>
                  <path d="M10 3a7 7 0 1 1-6.7 5h2.7a4.5 4.5 0 1 0 4-2.5V9L4.5 4.5 10 0Z" />
                </svg>
              </button>
              <ol className="tutorial__dots" aria-label="Steps">
                {tutorial?.steps.map((s, i) => (
                  <li key={s.title}>
                    <button
                      aria-label={`Step ${i + 1}: ${s.title}`}
                      aria-current={i === at ? 'step' : undefined}
                      onClick={click(() => {
                        setAt(i);
                        setPaused(false);
                      })}
                    >
                      <i>{i === at && <b data-film="way" />}</i>
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The canvas. Everything that moves is written straight to the page, not through React. */
function Film({
  step,
  back,
  paused,
  onAgain,
}: {
  step: TutorialStep;
  back: string;
  paused: boolean;
  onAgain: (again: () => void) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const time = useRef(0);
  const halted = useRef(paused);
  halted.current = paused;

  useEffect(() => {
    const el = canvas.current!,
      c = el.getContext('2d', { alpha: false })!;
    const root = el.closest('.tutorial')!;
    const still = wantsStill();
    time.current = 0;
    onAgain(() => (time.current = 0));
    let dirty = true;
    const fit = () => {
      const w = Math.round(
        el.getBoundingClientRect().width *
          Math.min(2, window.devicePixelRatio || 1),
      );
      if (w && el.width !== w) {
        el.width = w;
        el.height = Math.round((w * STAGE.height) / STAGE.width);
        dirty = true;
      }
    };
    const sizes = new ResizeObserver(fit);
    sizes.observe(el);
    fit();

    const presses = (step.keys ?? []).map((k, i) => ({
      down: k.down,
      el: root.querySelectorAll<HTMLElement>('.tutorial__key')[i],
      was: false,
    }));
    const push = (key: HTMLElement | undefined, on: boolean) => {
      key?.classList.toggle('is-down', on);
      for (const cap of key?.querySelectorAll('[data-codes], [data-up]') ?? [])
        cap.toggleAttribute('data-down', on);
    };
    const way = root.querySelector<HTMLElement>('[data-film="way"]');
    const press = (t: number) => {
      for (const p of presses) {
        let held = 0,
          on = false,
          long = false;
        for (const [a, b] of p.down)
          if (t >= a && t < b) {
            on = true;
            long = b - a >= LONG_PRESS;
            held = (t - a) / (b - a);
          }
        if (on !== p.was) {
          p.was = on;
          push(p.el, on);
        }
        if (on || held)
          p.el?.style.setProperty('--held', long ? held.toFixed(3) : '0');
      }
    };
    let broken = false;
    const paint = (t: number) => {
      const k = el.width / STAGE.width;
      c.setTransform(k, 0, 0, k, 0, 0);
      c.fillStyle = back;
      c.fillRect(0, 0, STAGE.width, STAGE.height);
      if (!broken) {
        c.save();
        try {
          step.draw(c, t);
        } catch (error) {
          // The words and keys still help.
          broken = true;
          console.error(error);
        }
        c.restore();
      }
      const soft = still
        ? 0
        : Math.max(1 - t / FADE, 1 - (step.seconds - t) / FADE);
      if (soft > 0) {
        c.setTransform(k, 0, 0, k, 0, 0);
        c.globalAlpha = Math.min(1, soft);
        c.fillStyle = back;
        c.fillRect(0, 0, STAGE.width, STAGE.height);
        c.globalAlpha = 1;
      }
    };
    let before = performance.now(),
      shown = -1,
      frame = 0;
    const next = (now: number) => {
      frame = requestAnimationFrame(next);
      const dt = Math.min(0.1, (now - before) / 1000);
      before = now;
      if (!halted.current) time.current += dt;
      const long = still ? STILL * STILLS.length : step.seconds;
      if (time.current >= long) time.current %= long;
      const t = still
        ? STILLS[Math.floor(time.current / STILL)]! * step.seconds
        : time.current;
      if (t === shown && !dirty) return;
      dirty = false;
      shown = t;
      paint(t);
      press(t);
      if (way) way.style.transform = `scaleX(${time.current / long})`;
      el.dataset.t = t.toFixed(1);
    };
    frame = requestAnimationFrame(next);
    if (!still)
      el.animate(
        [
          { opacity: 0, transform: 'scale(0.985)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 260, easing: 'ease-out' },
      );
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      for (const p of presses) push(p.el, false);
    };
    // `onAgain` only hands out a function.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, back]);

  return (
    <canvas
      ref={canvas}
      width={STAGE.width}
      height={STAGE.height}
      role="img"
      aria-label={step.title}
      data-testid="tutorial-film"
    />
  );
}

function Keys({ name }: { name: string }) {
  const row = useMemo(() => capsOf(name), [name]);
  return (
    <div className="tutorial__key">
      <CapRow row={row} />
      <span className="tutorial__note">
        {row.hold && 'hold'}
        <i />
      </span>
    </div>
  );
}
