import { useEffect, useRef, useState } from 'react';
import { useAppStore } from '../state/app-store';
import { useHealthStore } from '../state/health-store';
import { AccidentScene, SKIP_MS, watchVehicles } from './accident-scene';
import type { AccidentStep } from './accident-scene';
import './accident.css';

/**
 * Health is at 0: grey, dark, WASTED in soot, and awake again at the Medical
 * Centre. What happens when is in accident-scene.ts.
 */
export default function Accident() {
  const down = useHealthStore((s) => s.down);
  const [step, setStep] = useState<AccidentStep>();
  const [line, setLine] = useState('');
  const scene = useRef<AccidentScene>(undefined);

  useEffect(() => watchVehicles(), []);
  useEffect(() => {
    if (!down) return;
    scene.current?.stop();
    if (!useHealthStore.getState().down) return;
    const now = new AccidentScene((s) => {
      setLine(now.line);
      setStep(s);
    });
    scene.current = now;
    now.start();
  }, [down]);
  useEffect(() => () => scene.current?.stop(), []);

  // Keys and clicks belong to the scene: the game under it must not hear them.
  // While the eyes open one may walk already, but no menu comes over them.
  const wakes = step === 'opens';
  const busy = step === 'falls' || step === 'dark' || wakes;
  useEffect(() => {
    if (!busy) return;
    const walk = /^(Key[WASD]|Arrow.+|Shift.+)$/;
    const key = (e: KeyboardEvent) => {
      if (/^F\d+$/.test(e.code) || (wakes && walk.test(e.code))) return;
      e.stopImmediatePropagation();
      if (e.code === 'Tab') return;
      e.preventDefault();
      if (!e.repeat && ['KeyE', 'Enter', 'Space', 'Escape'].includes(e.code))
        scene.current?.skip();
    };
    const click = (e: MouseEvent) => {
      if (wakes) return;
      e.stopImmediatePropagation();
      scene.current?.skip();
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('mousedown', click, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('mousedown', click, true);
    };
  }, [busy, wakes]);

  useEffect(() => {
    if (!wakes || useAppStore.getState().settings.shake === false) return;
    const { classList } = document.documentElement;
    classList.add('accident-wakes');
    return () => classList.remove('accident-wakes');
  }, [wakes]);

  return (
    <>
      {step === 'dark' && <Dark />}
      {wakes && (
        <div className="accident-lids" aria-hidden>
          <i />
          <i />
        </div>
      )}
      {(wakes || step === 'line') && line && (
        <p className="accident-line" role="status" data-testid="accident-line">
          {line}
        </p>
      )}
    </>
  );
}

function Dark() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // The picture is dark a little after the hit: from then on E is a way out.
    const timer = window.setTimeout(() => setReady(true), SKIP_MS / 4);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <section
      className="accident"
      role="alertdialog"
      aria-label="WASTED. An accident."
      data-testid="accident"
    >
      {/* Soot: the letters are eaten away in small spots, most at the top. */}
      <svg className="gone" aria-hidden>
        <filter id="accident-soot" x="-4%" y="-8%" width="108%" height="116%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.035 0.06"
            numOctaves={3}
            seed={14}
            result="smoke"
          />
          <feDisplacementMap in="SourceGraphic" in2="smoke" scale="11" />
          <feComposite operator="in" in2="SourceGraphic" result="torn" />
          <feColorMatrix
            in="smoke"
            values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -4.6 3.2"
          />
          <feComposite in="torn" operator="in" />
        </filter>
      </svg>
      <h2>WASTED</h2>
      <p>Ouch. You keep your missions and points.</p>
      {ready && (
        <small>
          <kbd>E</kbd>Wake up
        </small>
      )}
    </section>
  );
}
