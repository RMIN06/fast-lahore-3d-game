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

/** Four numbers and the box: what is found so far. */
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
