import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { fxPlay, fxWant } from '../fx/sound';
import type { Badge } from './hunt';

/** A handwritten note. */
export function Paper({ text }: { text: string }) {
  return (
    <blockquote className="mystery-paper" data-testid="mystery-paper">
      {text}
    </blockquote>
  );
}

/** A small medal in gold, silver or bronze. */
export function BadgeMark({ badge }: { badge: Badge }) {
  return (
    <i className="mystery-medal" data-badge={badge} aria-label={badge}>
      ★
    </i>
  );
}

/** The numbers on the pieces one has, and the box. */
export function Pips({ digits, step }: { digits: number[]; step: number }) {
  return (
    <span className="mystery-pips" aria-label={`${step} of 5 steps done`}>
      {digits.map((d, i) => (
        <i key={i} data-done={i < step} data-now={i === step}>
          {i < step ? d : ''}
        </i>
      ))}
      <i data-done={step > 4} data-now={step === 4}>
        ▣
      </i>
    </span>
  );
}

/** A class on the page while a sign hangs there: the clock and compass make room (start-card.css). */
export function usePageClass(name: string, on: boolean) {
  useEffect(() => {
    if (!on) return;
    const page = document.documentElement;
    page.classList.add(name);
    return () => page.classList.remove(name);
  }, [name, on]);
}

/** The same sign on two chains that every small game has before and in the play. */
export function Sign({
  title,
  label = title,
  testId,
  small = false,
  children,
}: {
  title: string;
  label?: string;
  testId: string;
  small?: boolean;
  children: ReactNode;
}) {
  usePageClass('has-sign', true);
  useEffect(() => {
    fxWant('mystery');
    fxPlay('fx-mystery-flutter', { gain: 0.6 });
  }, []);
  return (
    <section
      className={`start-card${small ? ' start-card--menu' : ''}`}
      role="dialog"
      aria-label={label}
      data-testid={testId}
    >
      <div className="start-card__plate">
        <h2>{title}</h2>
        {children}
      </div>
    </section>
  );
}

/** What the keys do. */
export function Keys({ keys }: { keys: readonly [string, string][] }) {
  return (
    <dl className="start-card__keys">
      {keys.map(([key, does]) => (
        <div key={key}>
          <dt>
            <kbd>{key}</kbd>
          </dt>
          <dd>{does}</dd>
        </div>
      ))}
    </dl>
  );
}
