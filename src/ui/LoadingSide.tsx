import { useState } from 'react';
import type { CSSProperties } from 'react';
import { useSide } from './side';
import { backdrop } from './title/backdrop-zoom';

/** When the picture began to come nearer; the program and the campus share it. */
let began = 0;
let lastSeen = -Infinity;

/**
 * The campus is on its way: the side of the pages before, and its seam is sewn from
 * the top to the bottom. Behind it one walks on to the door of Block B.
 */
export function LoadingSide({
  share,
  tip,
  steps = [],
  testId,
}: {
  share: number;
  tip?: string | undefined;
  steps?: readonly (readonly [string, boolean])[];
  testId?: string;
}) {
  const side = useSide<HTMLElement>('side', 420);
  const [style] = useState(() => {
    const now = performance.now();
    if (now - lastSeen > 1000) began = now;
    return {
      '--from': backdrop.zoom,
      '--walked': `${Math.round(began - now)}ms`,
    } as CSSProperties;
  });
  lastSeen = performance.now();
  const percent = Math.round(share * 100);
  return (
    <section
      ref={side}
      className="loading-screen"
      role="status"
      aria-label="Loading"
      data-testid={testId}
      style={style}
    >
      <div className="side">
        <div
          className="loading-seam"
          style={{ clipPath: `inset(0 0 ${100 - share * 100}%)` }}
        />
        <h2>Loading campus…</h2>
        <div
          className="loading-bar"
          role="progressbar"
          aria-label="Campus loaded"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          data-testid={testId && 'loading-bar'}
        >
          {percent}%
        </div>
        <ul>
          {steps.map(([label, ok]) => (
            <li key={label} className={ok ? 'done' : ''}>
              {label}
            </li>
          ))}
        </ul>
        <p className="loading-tip">{tip && <span key={tip}>{tip}</span>}</p>
      </div>
    </section>
  );
}
