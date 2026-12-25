import { useEffect } from 'react';
import { MOST_NOTICES, useConductStore } from '../state/conduct-store';
import './conduct-hud.css';

/** Confidence at the top, the DC notice that lands on the screen, and WASTED. */
export default function ConductHud() {
  const { confidence, notices, letter, won, wasted } = useConductStore();
  useEffect(() => {
    if (!letter || wasted) return;
    const timer = window.setTimeout(
      () => useConductStore.getState().readLetter(),
      4200,
    );
    return () => window.clearTimeout(timer);
  }, [letter, wasted]);
  return (
    <>
      <div
        className="conduct"
        role="meter"
        aria-label="Confidence"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={confidence}
        data-testid="confidence"
        data-notices={notices}
      >
        <b>Confidence</b>
        <span>
          <i style={{ width: `${confidence}%` }} />
        </span>
        <em>{confidence} %</em>
      </div>
      {won && (
        <p key={won.id} className="conduct-won" role="status">
          {won.text}
        </p>
      )}
      {letter && !wasted && (
        <section
          key={letter.id}
          className="dc-notice"
          role="alert"
          data-testid="dc-notice"
        >
          <h2>DC notice</h2>
          <p>{letter.reason}</p>
          <strong>
            {notices} of {MOST_NOTICES}
          </strong>
        </section>
      )}
      {wasted && (
        <section className="wasted" role="alert" data-testid="wasted">
          <h2>Wasted</h2>
          <p>Three DC notices. Your progress is gone.</p>
          <button onClick={() => useConductStore.getState().again()}>
            Start again
          </button>
        </section>
      )}
    </>
  );
}
