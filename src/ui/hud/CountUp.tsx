import { useEffect, useRef, useState } from 'react';
import { prefersStill } from '../motion';
import { changeText, COUNT_MS, countAt } from './count';

/**
 * A number of the HUD. When it changes it pops, counts to the new value and a
 * small "+40" floats off. The counting writes the text itself: React draws once.
 */
export function Count({
  value,
  unit = '',
  className,
}: {
  value: number;
  unit?: string;
  className?: string;
}) {
  const text = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  const [change, setChange] = useState<{ id: number; text: string }>();
  useEffect(() => {
    const from = shown.current;
    if (from === value) return;
    setChange((c) => ({
      id: (c?.id ?? 0) + 1,
      text: changeText(from, value, unit),
    }));
    if (prefersStill()) {
      shown.current = value;
      if (text.current) text.current.textContent = `${value}${unit}`;
      return;
    }
    const began = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const n = countAt(from, value, now - began);
      if (n !== shown.current) {
        shown.current = n;
        if (text.current) text.current.textContent = `${n}${unit}`;
      }
      if (n !== value) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      shown.current = value;
      if (text.current) text.current.textContent = `${value}${unit}`;
    };
  }, [value, unit]);
  useEffect(() => {
    if (!change) return;
    const timer = window.setTimeout(() => setChange(undefined), COUNT_MS + 500);
    return () => window.clearTimeout(timer);
  }, [change]);
  return (
    <span
      className={`hud-count${change ? ' is-new' : ''}${className ? ` ${className}` : ''}`}
      data-value={value}
    >
      <span ref={text} key={change?.id ?? 0} className="hud-count__n">
        {shown.current}
        {unit}
      </span>
      {change?.text && (
        <i
          key={change.id}
          className={`hud-count__by${change.text.startsWith('+') ? ' is-up' : ' is-down'}`}
          aria-hidden
        >
          {change.text}
        </i>
      )}
    </span>
  );
}
