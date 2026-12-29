import { useId } from 'react';
import { skyPicture } from '../sky-colors';

/** The sky of an hour behind the domes, 280 wide and 160 high. */
export function SkyDrawing({ minutes }: { minutes: number }) {
  const id = useId();
  const sky = skyPicture(minutes);
  return (
    <>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={sky.zenith} />
          <stop offset="0.6" stopColor={sky.middle} />
          <stop offset="1" stopColor={sky.horizon} />
        </linearGradient>
      </defs>
      <rect width="280" height="160" fill={`url(#${id})`} />
      {sky.stars > 0.1 &&
        [30, 74, 118, 160, 204, 246].map((x, i) => (
          <circle
            key={x}
            cx={x}
            cy={18 + ((i * 37) % 60)}
            r="1.500"
            fill="#fff"
            opacity={sky.stars}
          />
        ))}
      <circle
        cx={40 + sky.disc.x * 200}
        cy={118 - sky.disc.y * 84}
        r="30"
        fill="#ffe2a0"
        opacity="0.25"
      />
      <circle
        cx={40 + sky.disc.x * 200}
        cy={118 - sky.disc.y * 84}
        r="15"
        fill={sky.disc.moon ? '#eef2ff' : '#fff3cf'}
      />
      <path
        d="M0 160 V118 h64 v-9 h22 v9 h28 c0 -26 14 -34 26 -40 c12 6 26 14 26 40 h28 v-9 h22 v9 h64 v42 Z"
        fill="#2a1420"
      />
    </>
  );
}
