import { useId } from 'react';
import { skyPicture } from './sky-colors';

/** The campus arch, as a path in a 120 by 140 box. */
const ARCH =
  'M14 133 V60 C14 44 27 34 41 26 C50 21 56 15 60 8 C64 15 70 21 79 26 C93 34 106 44 106 60 V133 Z';

/**
 * A pointed window of Block B that shows the sky of the given game time: sun or moon
 * on its way, dusk colours, stars and lit lamps behind the domes.
 */
export function SkyWindow({ minutes }: { minutes: number }) {
  const id = useId();
  const sky = skyPicture(minutes);
  const x = 32 + sky.disc.x * 56,
    y = 96 - sky.disc.y * 58;
  return (
    <span className="sky-window" aria-hidden>
      <svg viewBox="0 0 120 140">
        <defs>
          <clipPath id={`${id}a`}>
            <path d={ARCH} />
          </clipPath>
          <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={sky.zenith} />
            <stop offset="0.5" stopColor={sky.middle} />
            <stop offset="0.8" stopColor={sky.horizon} />
          </linearGradient>
          <radialGradient id={`${id}g`}>
            <stop
              offset="0"
              stopColor={sky.disc.moon ? '#dfe8ff' : '#fff0c4'}
            />
            <stop
              offset="0.3"
              stopColor={sky.disc.moon ? '#c9d6ff' : '#ffd88a'}
              stopOpacity="0.55"
            />
            <stop offset="1" stopColor="#ffd88a" stopOpacity="0" />
          </radialGradient>
        </defs>
        <g clipPath={`url(#${id}a)`}>
          <rect width="120" height="140" fill={`url(#${id}s)`} />
          {sky.stars > 0.1 && (
            <g fill="#fff" opacity={sky.stars} transform="translate(10 0)">
              <circle cx="30" cy="44" r="1.1" />
              <circle cx="44" cy="30" r="0.9" />
              <circle cx="66" cy="40" r="1.2" />
              <circle cx="74" cy="62" r="0.9" />
              <circle cx="24" cy="70" r="0.8" />
              <circle cx="54" cy="58" r="0.8" />
            </g>
          )}
          <circle cx={x} cy={y} r="24" fill={`url(#${id}g)`} />
          <circle
            cx={x}
            cy={y}
            r={sky.disc.moon ? 6 : 7}
            fill={sky.disc.moon ? '#eef2ff' : '#fff6da'}
          />
          {/* Domes and scalloped parapet, dark against the sky. */}
          <path
            d="M4 140 V112 q3-5 6 0 q3-5 6 0 q3-5 6 0 q3-5 6 0 q3-5 6 0 q3-5 6 0 V106 H43 C43 92 53 86 60 84 C67 86 77 92 77 106 H80 V112 q3-5 6 0 q3-5 6 0 q3-5 6 0 q3-5 6 0 q3-5 6 0 q3-5 6 0 V140 Z"
            fill="#2a1420"
            opacity="0.88"
          />
          {sky.lamps > 0.05 && (
            <g fill="#ffcf7d" opacity={sky.lamps} transform="translate(10 0)">
              <circle cx="24" cy="122" r="2.2" />
              <circle cx="50" cy="118" r="2.6" />
              <circle cx="76" cy="122" r="2.2" />
            </g>
          )}
        </g>
      </svg>
    </span>
  );
}
