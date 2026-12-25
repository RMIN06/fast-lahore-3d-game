import { useEffect, useRef, useState } from 'react';
import { clearFx, fx, lookTo, mayScare, shake, slowMotion } from '../fx/screen';
import { fxPlay, fxWant } from '../fx/sound';
import { useAppStore } from '../state/app-store';
import { useCameraStore } from '../state/camera-store';
import { gameClock } from '../state/clock-store';
import { MOST_NOTICES, useConductStore } from '../state/conduct-store';
import type { Progress } from '../state/conduct-store';
import { useFaithStore } from '../state/faith-store';
import { lostLines, warning } from './conduct-words';
import { Tiles } from './conduct-parts';
import { startOver } from './start-over';
import { WonSign } from './WonSign';
import './conduct-hud.css';

// Three glazed tiles on a piece of wall are the confidence. A DC notice is a
// letter of the office: it falls in, the stamp bangs on it, and in that moment
// one tile breaks off. The third one: colours fade, one last heartbeat, WASTED.

const STAMP_MS = 760;
const READ_MS = 5600;
/** From the letter on, when it is the last one. */
const FADE_MS = 1700,
  HEART_MS = 3000,
  WASTED_MS = 3900,
  BUTTON_MS = 1500;

/** The stamp has hit: the tile may fall. */
function useStamped(id: number | undefined): boolean {
  const [stamped, setStamped] = useState<number>();
  useEffect(() => {
    if (id === undefined) return;
    fxWant('ui');
    fxPlay('fx-ui-letter', { vital: true });
    const timer = window.setTimeout(() => {
      setStamped(id);
      fxPlay('fx-ui-stamp', { vital: true });
      fxPlay('fx-ui-crack', { delay: 0.09, vital: true });
      shake(0.018, 0.3);
    }, STAMP_MS);
    return () => window.clearTimeout(timer);
  }, [id]);
  return id !== undefined && stamped === id;
}

export default function ConductHud() {
  const { confidence, notices, letter, won, wasted } = useConductStore();
  const overlay = useAppStore((s) => s.overlay);
  const camera = useCameraStore((s) => s.up);
  const quiet = useFaithStore((s) => s.quiet);
  const stamped = useStamped(letter?.id);
  // Until the stamp hits, the meter still shows what it was.
  const waiting = letter !== undefined && !stamped;
  const shown = waiting ? Math.max(0, notices - 1) : notices;

  // A sign is shown once, for its own reward: not again after a new start.
  const [seen, setSeen] = useState(won?.id);
  useEffect(() => {
    if (wasted) setSeen(won?.id);
  }, [wasted, won?.id]);

  useEffect(() => fxWant('ui'), []);
  useEffect(() => {
    if (!letter || wasted) return;
    const timer = window.setTimeout(
      () => useConductStore.getState().readLetter(),
      READ_MS,
    );
    return () => window.clearTimeout(timer);
  }, [letter, wasted]);

  const hidden = (overlay && overlay !== 'wasted') || camera || quiet;
  return (
    <>
      {!hidden && overlay !== 'wasted' && (
        <div
          className="conduct"
          role="meter"
          aria-label="Confidence"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={confidence}
          data-testid="confidence"
          data-notices={notices}
          data-jolt={stamped || undefined}
        >
          <Tiles key={shown} gone={shown} falls={stamped} />
          <p>
            <b>
              {waiting
                ? Math.round(100 - (100 / MOST_NOTICES) * shown)
                : confidence}{' '}
              %
            </b>
            <span>Confidence</span>
          </p>
        </div>
      )}
      {won && won.id !== seen && !wasted && (
        <WonSign
          key={`won-${won.id}`}
          text={won.text}
          away={Boolean(overlay) || camera}
          onOver={() => setSeen(won.id)}
        />
      )}
      {letter && overlay !== 'wasted' && (
        <Letter
          key={`letter-${letter.id}`}
          reason={letter.reason}
          notices={notices}
          last={wasted}
        />
      )}
      {wasted && <Wasted />}
    </>
  );
}

/** A letter of an invented office, half printed, half written by hand. */
function Letter({
  reason,
  notices,
  last,
}: {
  reason: string;
  notices: number;
  last: boolean;
}) {
  const profile = useAppStore((s) => s.profile);
  const [at] = useState(() => gameClock.label());
  return (
    <section
      className={`dc-notice${last ? ' is-last' : ''}`}
      role="alert"
      aria-label={`DC notice ${notices} of ${MOST_NOTICES}: ${reason}`}
      data-testid="dc-notice"
    >
      <div className="dc-paper">
        <header>
          <b>Disciplinary Committee</b>
          <span>Last office at the end of the corridor</span>
        </header>
        <dl>
          <dt>To</dt>
          <dd>
            {profile?.displayName || profile?.rollNumber || 'The student'}
          </dd>
          <dt>Seen</dt>
          <dd>{at}</dd>
        </dl>
        <h2>DC notice</h2>
        <p>The committee has been told:</p>
        <p className="dc-reason">{reason}</p>
        <p>
          We take one third of your confidence. {warning(notices, MOST_NOTICES)}
        </p>
        <footer>
          <svg viewBox="0 0 120 34" aria-hidden>
            <path d="M4 25c9-20 17-24 18-16s-9 20-3 17 12-19 16-17-4 15 1 14 7-9 11-9-2 9 3 8 7-8 11-7 1 7 6 6 10-9 16-9 8 6 32 1" />
          </svg>
          <span>For the committee</span>
        </footer>
        <Ink />
        <strong className="dc-stamp">
          <span>DC notice</span>
          <b>
            {notices} of {MOST_NOTICES}
          </b>
        </strong>
      </div>
      <svg className="dc-hand" viewBox="0 0 150 170" aria-hidden>
        <defs>
          <linearGradient id="dc-wood" x1="0" x2="1">
            <stop offset="0" stopColor="#5a2c17" />
            <stop offset="0.35" stopColor="#b8703e" />
            <stop offset="0.6" stopColor="#8d4c27" />
            <stop offset="1" stopColor="#401d0e" />
          </linearGradient>
        </defs>
        <path
          fill="url(#dc-wood)"
          d="M75 4c25 0 36 15 36 31 0 15-15 21-19 34-3 10-2 27 3 41H55c5-14 6-31 3-41-4-13-19-19-19-34C39 19 50 4 75 4Z"
        />
        <path fill="url(#dc-wood)" d="M12 110h126l8 34H4Z" />
        <path fill="#2a1420" d="M5 144h140v12H5Z" />
        <path
          fill="#fff"
          opacity=".22"
          d="M55 14c-9 6-11 17-7 27 1-12 4-20 12-27Z"
        />
      </svg>
    </section>
  );
}

/** Worn rubber: the ink is missing in small spots. */
function Ink() {
  return (
    <svg className="gone" aria-hidden>
      <filter id="dc-ink" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.55 0.7"
          numOctaves={2}
          seed={8}
        />
        <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -5.2 3.5" />
        <feComposite in="SourceGraphic" operator="in" />
      </filter>
    </svg>
  );
}

const useNow = <T,>(value: T) => {
  const ref = useRef(value);
  ref.current = value;
  return ref;
};

/** Keys belong to this screen: the game under it must not hear them. */
function useOnlyKey(on: boolean, press: () => void) {
  const live = useNow({ on, press });
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (/^F\d+$/.test(e.code)) return;
      e.stopImmediatePropagation();
      if (e.code === 'Tab') return;
      e.preventDefault();
      const start = ['KeyE', 'Enter', 'Space', 'NumpadEnter'].includes(e.code);
      if (start && !e.repeat && live.current.on) live.current.press();
    };
    window.addEventListener('keydown', down, true);
    return () => window.removeEventListener('keydown', down, true);
  }, [live]);
}

/** What there was before the last notice took it. */
const before: { progress: Progress } = {
  progress: useConductStore.getState().progress,
};
useConductStore.subscribe((s, was) => {
  if (s.wasted && !was.wasted) before.progress = was.progress;
});

function Wasted() {
  const [step, setStep] = useState<
    'fades' | 'over' | 'ready' | 'dark' | 'open'
  >('fades');
  const [lost] = useState(() => lostLines(before.progress));
  useEffect(() => {
    const scary = mayScare();
    slowMotion(0.35, WASTED_MS / 1000 + 1);
    const timers = [
      window.setTimeout(() => {
        lookTo({ grey: 1, ...(scary ? { edges: 0.9 } : {}) }, 1.5);
        slowMotion(0.12, 60);
      }, FADE_MS),
      window.setTimeout(() => {
        fxWant('heart');
        fxPlay('fx-heart-beat', { gain: 1.6, vital: true });
        if (scary) {
          fx.heart.strength = 1;
          fx.heart.pulse = 1;
        }
      }, HEART_MS),
      window.setTimeout(() => {
        // Stops the game and gives the mouse back.
        useAppStore.getState().setOverlay('wasted');
        setStep('over');
        fxPlay('fx-ui-wasted', { vital: true });
        fxPlay('fx-ui-stamp', { vital: true });
        shake(0.05, 0.5);
      }, WASTED_MS),
      window.setTimeout(() => setStep('ready'), WASTED_MS + BUTTON_MS),
    ];
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      clearFx();
    };
  }, []);

  const again = () => {
    setStep('dark');
    fxPlay('fx-ui-place', { vital: true });
  };
  useOnlyKey(step === 'ready', again);
  useEffect(() => {
    if (step !== 'dark') return;
    // The store closes this screen at once; `Dawn` keeps it dark a little longer.
    const timer = window.setTimeout(() => {
      const dawn = document.createElement('div');
      dawn.className = 'wasted-dawn';
      document.body.append(dawn);
      startOver(() => {
        dawn.classList.add('is-open');
        window.setTimeout(() => dawn.remove(), 900);
      });
    }, 320);
    return () => window.clearTimeout(timer);
  }, [step]);

  if (step === 'fades') return null;
  return (
    <section
      className={`wasted is-${step}`}
      role="alertdialog"
      aria-label="WASTED"
      data-testid="wasted"
    >
      <Ink />
      <h2>WASTED</h2>
      {lost.length > 0 ? (
        <ul aria-label="Lost">
          {lost.map((line, i) => (
            <li key={line} style={{ animationDelay: `${0.55 + i * 0.22}s` }}>
              {line}
              <i style={{ animationDelay: `${0.85 + i * 0.22}s` }} />
            </li>
          ))}
        </ul>
      ) : (
        <p>You had nothing to lose yet. Lucky.</p>
      )}
      <div className="menu wasted__go">
        <button
          className="primary"
          data-testid="wasted-again"
          disabled={step !== 'ready'}
          onClick={again}
        >
          Start again <kbd>E</kbd>
        </button>
      </div>
    </section>
  );
}
