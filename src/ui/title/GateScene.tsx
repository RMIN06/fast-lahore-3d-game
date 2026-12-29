import { useEffect, useRef, useState } from 'react';
import { prefersStill } from '../motion';
import guard from './film/guard.webm';
import guardStill from './film/guard.webp';
import hello from './film/hello.webm';
import helloStill from './film/hello.webp';
import runner from './film/run1.webm';
import runnerStill from './film/run1.webp';
import passer from './film/pass1.webm';
import passerStill from './film/pass1.webp';
import passers from './film/pass2.webm';
import passersStill from './film/pass2.webp';
import front from './gate/front.webp';
import { SeeThrough } from './SeeThrough';

const ASKS_EVERY_MS = 7000;

/** Gate 3 in the morning: the guard holds out his hand for the card, students go by. */
export function GateScene({ ready }: { ready: boolean }) {
  const [calm] = useState(prefersStill);
  // He holds out his hand again after a while, and at once when the card is filled in.
  const [asks, setAsks] = useState(0);
  const [waves, setWaves] = useState(0);
  useEffect(() => {
    if (ready) setAsks((n) => n + 1);
  }, [ready]);
  useEffect(() => {
    const timer = setTimeout(() => setAsks((n) => n + 1), ASKS_EVERY_MS);
    return () => clearTimeout(timer);
  }, [asks]);
  const rest = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(rest.current), []);
  const waveAgain = () => {
    rest.current = setTimeout(() => setWaves((n) => n + 1), 3200);
  };
  return (
    <div className="sheet gate" aria-hidden>
      <div className="gate__cam">
        <img className="gate__wall" src={front} alt="" />
        <div className="gate__light" />
        <div className="gate__leaf gate__leaf--left">
          <img src={front} alt="" />
        </div>
        <div className="gate__leaf gate__leaf--right">
          <img src={front} alt="" />
        </div>
        <div className="gate__sun" />
        <div className="gate__friend">
          <SeeThrough
            key={waves}
            film={hello}
            still={helloStill}
            onEnd={waveAgain}
          />
        </div>
        {!calm && (
          <>
            <div className="gate__passer gate__passer--c">
              <SeeThrough film={runner} still={runnerStill} loop />
            </div>
            <div className="gate__passer gate__passer--a">
              <SeeThrough film={passers} still={passersStill} loop />
            </div>
            <div className="gate__passer gate__passer--b">
              <SeeThrough film={passer} still={passerStill} loop />
            </div>
          </>
        )}
        <div className="gate__guard">
          <i />
          <SeeThrough key={asks} film={guard} still={guardStill} />
        </div>
      </div>
    </div>
  );
}
