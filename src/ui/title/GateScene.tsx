import { useState } from 'react';
import { prefersStill } from '../motion';
import guard from './film/guard.webm';
import guardStill from './film/guard.webp';
import passer from './film/pass1.webm';
import passerStill from './film/pass1.webp';
import passers from './film/pass2.webm';
import passersStill from './film/pass2.webp';
import front from './gate/front.webp';
import { SeeThrough } from './SeeThrough';

/** Gate 3 in the morning: the guard holds out his hand for the card, students go by. */
export function GateScene() {
  const [calm] = useState(prefersStill);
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
        {!calm && (
          <>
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
          <SeeThrough film={guard} still={guardStill} />
        </div>
      </div>
    </div>
  );
}
