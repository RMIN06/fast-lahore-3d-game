import type { JSX } from 'react';
import { useAppStore } from '../../state/app-store';
import { gameClock } from '../../state/clock-store';
import { CampusMap } from '../CampusMap';
import { skyPicture } from '../sky-colors';
import type { TileId } from './tiles';

// The pictures of the pause tiles: the map is the real one, three come from the start
// cards of the games (taken in the game itself), the others are drawn here.

const CARDS: Partial<Record<TileId, string>> = {
  games: 'attendance',
  friends: 'farewell',
  photos: 'mystery',
};

export function TileArt({ id }: { id: TileId }) {
  const woman = useAppStore((s) => s.profile?.avatar.body === 'female');
  if (id === 'map')
    return (
      <span className="tile-art tile-art--map" aria-hidden>
        <CampusMap />
      </span>
    );
  const card = CARDS[id];
  if (card) {
    const name = id === 'friends' && woman ? `${card}-women` : card;
    return (
      <img
        className="tile-art"
        src={`/games/cards/${name}.webp`}
        alt=""
        draggable={false}
      />
    );
  }
  const Drawn = DRAWN[id];
  return Drawn ? (
    <svg
      className="tile-art"
      viewBox="0 0 280 160"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
    >
      <Drawn />
    </svg>
  ) : null;
}

/** The dome of a gateway, for the drawings that show a place. */
const ARCH = 'M0 60 V24 q0 -18 18 -24 q18 6 18 24 V60 Z';

function PhoneArt() {
  const apps = [
    '#1f9d63',
    '#c7772a',
    '#6b4bc4',
    '#b8433a',
    '#1a8c98',
    '#1f6b57',
    '#a83a72',
    '#2c5f86',
    '#7a6540',
  ];
  return (
    <>
      <rect width="280" height="160" fill="#4a2350" />
      <circle cx="225" cy="30" r="90" fill="#ff5d7a" opacity="0.28" />
      <g transform="translate(138 14) rotate(9)">
        <rect width="104" height="200" rx="17" fill="#120b24" />
        <rect x="5" y="5" width="94" height="190" rx="13" fill="#2b1b4d" />
        <rect
          x="5"
          y="5"
          width="94"
          height="62"
          rx="13"
          fill="#ff8a5c"
          opacity="0.75"
        />
        <rect x="36" y="10" width="32" height="8" rx="4" fill="#120b24" />
        {apps.map((c, i) => (
          <rect
            key={c}
            x={14 + (i % 3) * 28}
            y={48 + Math.floor(i / 3) * 29}
            width="21"
            height="21"
            rx="6"
            fill={c}
          />
        ))}
      </g>
    </>
  );
}

function SettingsArt() {
  return (
    <>
      <rect width="280" height="160" fill="#173f4d" />
      <circle cx="250" cy="150" r="110" fill="#14b3ab" opacity="0.3" />
      {[
        [34, 0.72, '#ffb224'],
        [66, 0.38, '#14b3ab'],
        [98, 0.86, '#ff5d7a'],
      ].map(([y, at, color]) => (
        <g key={String(y)} transform={`translate(90 ${Number(y)})`}>
          <rect width="160" height="9" rx="4.500" fill="#0c2530" />
          <rect
            width={160 * Number(at)}
            height="9"
            rx="4.500"
            fill={String(color)}
          />
          <circle cx={160 * Number(at)} cy="4.500" r="10" fill="#fff7ea" />
        </g>
      ))}
    </>
  );
}

/** The sky of this hour over the roofs. */
function TimeArt() {
  const sky = skyPicture(gameClock.minutes);
  return (
    <>
      <defs>
        <linearGradient id="tile-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={sky.zenith} />
          <stop offset="0.6" stopColor={sky.middle} />
          <stop offset="1" stopColor={sky.horizon} />
        </linearGradient>
      </defs>
      <rect width="280" height="160" fill="url(#tile-sky)" />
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

function TasksArt() {
  return (
    <>
      <rect width="280" height="160" fill="#7a3a24" />
      <circle cx="40" cy="10" r="100" fill="#ffb224" opacity="0.28" />
      <g transform="translate(142 14) rotate(5)">
        <rect width="108" height="150" rx="9" fill="#fff7ea" />
        <rect x="36" y="-7" width="36" height="15" rx="5" fill="#c8502f" />
        {[26, 54, 82].map((y, i) => (
          <g key={y}>
            <rect
              x="13"
              y={y}
              width="17"
              height="17"
              rx="4"
              fill={i < 2 ? '#14b3ab' : '#e6d6c8'}
            />
            {i < 2 && (
              <path
                d={`M16.500 ${y + 8.5} l4 4 l6.500 -7.500`}
                fill="none"
                stroke="#fff"
                strokeWidth="2.600"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            <rect
              x="38"
              y={y + 5}
              width={i === 1 ? 42 : 56}
              height="7"
              rx="3.500"
              fill="#cdb8b0"
            />
          </g>
        ))}
      </g>
    </>
  );
}

function ControlsArt() {
  const keys = [
    ['W', 158, 30],
    ['A', 122, 66],
    ['S', 158, 66],
    ['D', 194, 66],
  ] as const;
  return (
    <>
      <rect width="280" height="160" fill="#33205c" />
      <path
        d={ARCH}
        transform="translate(196 -8) scale(3.200)"
        fill="#ff5d7a"
        opacity="0.16"
      />
      {keys.map(([label, x, y]) => (
        <g key={label} transform={`translate(${x} ${y})`}>
          <rect y="4" width="32" height="31" rx="7" fill="#120b24" />
          <rect
            width="32"
            height="31"
            rx="7"
            fill={label === 'W' ? '#ffb224' : '#fff7ea'}
          />
          <text
            x="16"
            y="21.500"
            textAnchor="middle"
            fontSize="16"
            fontWeight="700"
            fill="#1d1335"
            fontFamily="inherit"
          >
            {label}
          </text>
        </g>
      ))}
    </>
  );
}

const DRAWN: Partial<Record<TileId, () => JSX.Element>> = {
  phone: PhoneArt,
  settings: SettingsArt,
  time: TimeArt,
  tasks: TasksArt,
  controls: ControlsArt,
};
