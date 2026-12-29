import { useEffect, useState } from 'react';
import { useAppStore } from '../state/app-store';
import { formatTime } from '../systems/time';
import { HomeSky } from './title/HomeSky';
import { hourAt, minutesAt } from './title/day';
import { SeeThrough } from './title/SeeThrough';
import { useSheet } from './title/stage';
import { useArrival, useFarewell } from './title/travel';
import { Word } from './title/Word';
import walk from './title/home/walk.webm';
import walkStill from './title/home/walk.webp';
import passers from './title/film/pass2.webm';
import passersStill from './title/film/pass2.webp';
import runner from './title/film/run1.webm';
import runnerStill from './title/film/run1.webp';
import passer from './title/film/pass1.webm';
import passerStill from './title/film/pass1.webp';

/** The program and the campus share one loading: the second one goes on where the first stood. */
let lastSeen = -Infinity;
const SAME_MS = 1000;

/**
 * The campus is on its way: your name stands in the sky behind the domes and fills with
 * light, while a whole day goes by from dawn to night.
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
  const page = useSheet<HTMLElement>();
  const profile = useAppStore((s) => s.profile);
  const [goesOn] = useState(() => performance.now() - lastSeen < SAME_MS);
  useEffect(() => {
    const seen = () => {
      lastSeen = performance.now();
    };
    seen();
    return seen;
  });
  useArrival(page);
  // The campus stands: straight on through the gate of the picture.
  useFarewell(page, share > 0.9 ? 'going--in' : undefined, 820);
  const percent = Math.round(share * 100);
  const minutes = minutesAt(share);
  const hour = hourAt(minutes);
  const name =
    profile?.displayName?.trim() || profile?.rollNumber || 'Fast Lahore';
  const doing = steps.find(([, ok]) => !ok)?.[0] ?? 'Opening the doors';
  return (
    <section
      ref={page}
      className={`loading-screen start start--load is-hour-${hour} ${goesOn ? 'goes-on' : ''}`}
      role="status"
      aria-label="Loading"
      data-testid={testId}
    >
      <h2 className="gone">Loading campus…</h2>
      <div aria-hidden>
        <HomeSky word={name} hour={hour} most={4} filled={share} way={share}>
          <div className="load__passer load__passer--a">
            <SeeThrough film={passers} still={passersStill} loop />
          </div>
          <div className="load__passer load__passer--b">
            <SeeThrough film={passer} still={passerStill} loop />
          </div>
          <div className="load__passer load__passer--c">
            <SeeThrough film={runner} still={runnerStill} loop />
          </div>
          <SeeThrough
            className="load__you"
            film={walk}
            still={walkStill}
            loop
          />
        </HomeSky>
        <div className="load__sweep" />
      </div>
      <div className="start__shade load__shade" />
      <div className="words">
        <div className="load__tip">
          <ul>
            {steps.map(([label, ok]) => (
              <li key={label} className={ok ? 'done' : ''}>
                {label}
              </li>
            ))}
          </ul>
          <small aria-hidden>{doing}</small>
          <p>{tip && <span key={tip}>{tip}</span>}</p>
        </div>
        <div className="load__clock" aria-hidden>
          <Word text={formatTime(minutes)} align="xMaxYMax" />
        </div>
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
        <div className="load__day" aria-hidden>
          <i style={{ transform: `scaleX(${share})` }} />
        </div>
      </div>
    </section>
  );
}
