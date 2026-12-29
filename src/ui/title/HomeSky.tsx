import type { ReactNode } from 'react';
import { BIRD } from './day';
import type { Hour } from './day';
import { Word } from './Word';

import dawnFront from './home/h0-f.webp';
import dawnSky from './home/h0-s.webp';
import morningFront from './home/h1-f.webp';
import morningSky from './home/h1-s.webp';
import noonFront from './home/h2-f.webp';
import noonSky from './home/h2-s.webp';
import eveningFront from './home/h3-f.webp';
import eveningSky from './home/h3-s.webp';
import nightFront from './home/h4-f.webp';
import nightSky from './home/h4-s.webp';

/** Block A from the Love Garden at five hours of one day: the sky, and what stands in front. */
const HOURS = [
  [dawnSky, dawnFront],
  [morningSky, morningFront],
  [noonSky, noonFront],
  [eveningSky, eveningFront],
  [nightSky, nightFront],
] as const;

const INK = ['#fffdf6', '#ffe6bf', '#ffbd84'];

/**
 * The domes with a word standing in the sky behind them. The first picture and the
 * loading share it. `hour` is lit; only the hours up to `most` are fetched.
 */
export function HomeSky({
  word,
  hour,
  most,
  filled,
  way,
  children,
}: {
  word: string;
  hour: Hour;
  most: Hour;
  /** Share of the word that is full of light; without it all of it is. */
  filled?: number;
  /** Share of the day: the sun goes over the domes, then the moon comes. */
  way?: number;
  /** Who stands in front of the domes. */
  children?: ReactNode;
}) {
  const hours = HOURS.slice(0, most + 1);
  return (
    <div className="sheet domes">
      <div className="domes__cam">
        <div className="domes__layer domes__sky">
          {hours.map(([sky], i) => (
            <img key={sky} src={sky} alt="" className={i <= hour ? 'on' : ''} />
          ))}
        </div>
        <div className="domes__glow" />
        {way !== undefined && (
          <>
            <div className="orbit" style={{ rotate: `${way * 215 - 88}deg` }}>
              <i className="orbit__sun" />
            </div>
            <div className="orbit" style={{ rotate: `${way * 215 - 235}deg` }}>
              <i className="orbit__moon" />
            </div>
          </>
        )}
        <div className="domes__layer domes__middle">
          <div className="domes__word">
            <Word
              text={word}
              ink={INK}
              className={filled === undefined ? '' : 'word--empty'}
            />
            {filled !== undefined && (
              <div
                className="domes__fill"
                style={{ clipPath: `inset(${(1 - filled) * 100}% -5% -10%)` }}
              >
                <Word text={word} ink={INK} />
              </div>
            )}
          </div>
          <Birds />
        </div>
        <div className="domes__layer domes__front">
          {hours.map(([, front], i) => (
            <img
              key={front}
              src={front}
              alt=""
              className={i <= hour ? 'on' : ''}
            />
          ))}
        </div>
        {/* The palms are cut out of the same picture, so that the wind can move them. */}
        <div className="domes__layer domes__front">
          {['left', 'right'].map((side) => (
            <div key={side} className={`palm palm--${side}`}>
              {hours.map(([, front], i) => (
                <img
                  key={front}
                  src={front}
                  alt=""
                  className={i <= hour ? 'on' : ''}
                />
              ))}
            </div>
          ))}
        </div>
        <div className="domes__layer domes__people">{children}</div>
      </div>
    </div>
  );
}

/** Birds that leave the domes together: x, y, size, delay (s). */
const FLOCK = [
  [0, 0, 1, 0],
  [26, -14, 0.8, 0.12],
  [-22, -20, 0.9, 0.2],
  [48, 6, 0.7, 0.26],
  [-44, 4, 0.75, 0.34],
  [14, -34, 0.65, 0.42],
  [70, -20, 0.6, 0.5],
  [-66, -26, 0.6, 0.62],
  [36, -46, 0.55, 0.7],
] as const;

function Birds() {
  return (
    <div className="birds">
      {FLOCK.map(([x, y, s, wait], i) => (
        <span
          key={i}
          style={{ left: x, top: y, scale: s, animationDelay: `${wait}s` }}
        >
          <svg viewBox="-20 -12 40 24">
            <path d={BIRD} />
          </svg>
        </span>
      ))}
    </div>
  );
}
