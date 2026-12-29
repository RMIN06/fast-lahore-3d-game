import { useState } from 'react';
import type { CSSProperties } from 'react';
import { prefersStill } from '../motion';
import evening from './arch/evening.webp';
import passers from './film/pass2.webm';
import passersStill from './film/pass2.webp';
import passer from './film/pass1.webm';
import passerStill from './film/pass1.webp';
import { SeeThrough } from './SeeThrough';

/** Dust in the light of the lamps: left and top (%), size (px), seconds, delay. */
const DUST = Array.from({ length: 16 }, (_, i) => {
  const at = (k: number) => (Math.sin(i * k + k) * 43758.5453) % 1;
  const part = (k: number) => Math.abs(at(k));
  return {
    left: `${30 + part(12.9) * 68}%`,
    top: `${20 + part(78.2) * 70}%`,
    size: 2 + part(37.7) * 5,
    seconds: 9 + part(9.4) * 12,
    delay: -part(61.3) * 20,
  };
});

/** The campus after sunset, out of focus: depth and people behind the menu, no pattern. */
export function Evening({ at }: { at: number }) {
  const [calm] = useState(prefersStill);
  return (
    <div
      className="sheet evening"
      style={{ '--at': at } as CSSProperties}
      aria-hidden
    >
      <img className="evening__campus" src={evening} alt="" />
      <i className="evening__light evening__light--a" />
      <i className="evening__light evening__light--b" />
      <i className="evening__light evening__light--c" />
      {!calm && (
        <>
          <div className="evening__passer evening__passer--a">
            <SeeThrough film={passers} still={passersStill} loop />
          </div>
          <div className="evening__passer evening__passer--b">
            <SeeThrough film={passer} still={passerStill} loop />
          </div>
        </>
      )}
      {DUST.map(({ left, top, size, seconds, delay }, i) => (
        <i
          key={i}
          className="evening__dust"
          style={{
            left,
            top,
            width: size,
            height: size,
            animationDuration: `${seconds}s`,
            animationDelay: `${delay}s`,
          }}
        />
      ))}
      <div className="evening__calm" />
    </div>
  );
}
