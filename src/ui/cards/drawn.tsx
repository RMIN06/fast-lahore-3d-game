import type { ReactNode } from 'react';
import type { MiniGameId } from '../../minigames/schema';
import {
  BRICK,
  DEEP,
  GOLD,
  INK,
  PAPER,
  PLUM,
  ROSE,
  TILE,
  WOOD,
} from './colours';
import {
  Bat,
  Brick,
  Coin,
  Evening,
  Kite,
  Motorbike,
  Room,
  Shuttle,
} from './pieces';

// A small drawn scene for each game that has no photograph of its own: what one plays
// with, large, in the evening light of the start screen. The window is 360 x 640; the
// movements are in scenes.css. All of it is our own drawing.

export const DRAWN: Partial<Record<MiniGameId, () => ReactNode>> = {
  basketball: () => (
    <>
      <Evening ground="#8c3a2c" />
      <path
        d="M20 640 Q180 470 340 640"
        fill="none"
        stroke={PAPER}
        strokeWidth="6"
      />
      <path d="M306 640 V210" stroke={INK} strokeWidth="16" />
      <rect
        x="112"
        y="112"
        width="196"
        height="140"
        rx="6"
        fill={PAPER}
        stroke={INK}
        strokeWidth="7"
      />
      <rect
        x="176"
        y="168"
        width="70"
        height="58"
        fill="none"
        stroke={ROSE}
        strokeWidth="7"
      />
      <g className="sc-hoop-ball">
        <circle r="37" fill={GOLD} stroke={INK} strokeWidth="5" />
        <path
          d="M-37 0 H37 M0 -37 V37 M-25 -27 Q-4 0 -25 27 M25 -27 Q4 0 25 27"
          fill="none"
          stroke={INK}
          strokeWidth="4"
        />
      </g>
      <g className="sc-net">
        <path
          d="M160 246 L178 330 L200 318 L212 334 L226 318 L246 330 L262 246 M168 280 L212 334 L254 280 M178 330 L226 246 M246 330 L196 246"
          fill="none"
          stroke={PAPER}
          strokeWidth="5"
          strokeLinejoin="round"
        />
      </g>
      <path
        d="M154 246 H268"
        stroke={ROSE}
        strokeWidth="13"
        strokeLinecap="round"
      />
    </>
  ),
  badminton: () => (
    <>
      <Evening ground={DEEP} />
      <path d="M0 470 H360" stroke={PAPER} strokeWidth="8" />
      <path
        d="M0 488 H360 M0 508 H360 M0 528 H360 M30 470 V544 M75 470 V544 M120 470 V544 M165 470 V544 M210 470 V544 M255 470 V544 M300 470 V544 M345 470 V544"
        stroke={PAPER}
        strokeOpacity=".5"
        strokeWidth="2.500"
      />
      <g className="sc-shuttle">
        <Shuttle />
      </g>
      <g className="sc-racket">
        <path d="M0 96 V250" stroke={INK} strokeWidth="11" />
        <path
          d="M0 196 V262"
          stroke={ROSE}
          strokeWidth="21"
          strokeLinecap="round"
        />
        <ellipse
          rx="72"
          ry="94"
          fill="#fff7ea22"
          stroke={INK}
          strokeWidth="20"
        />
        <ellipse rx="72" ry="94" fill="none" stroke={GOLD} strokeWidth="10" />
        <path
          d="M-48 -62 V62 M-24 -82 V82 M0 -88 V88 M24 -82 V82 M48 -62 V62 M-56 -50 H56 M-66 -25 H66 M-67 0 H67 M-66 25 H66 M-56 50 H56"
          stroke={PAPER}
          strokeOpacity=".85"
          strokeWidth="2.500"
        />
      </g>
    </>
  ),
  tabletennis: () => (
    <>
      <Room />
      <path
        fill={DEEP}
        stroke={PAPER}
        strokeWidth="6"
        d="M66 384 H294 L380 566 H-20 Z"
      />
      <path d="M180 384 V566" stroke={PAPER} strokeWidth="4" />
      <path fill="#120b2466" d="M24 418 H336 V456 H24 Z" />
      <path d="M24 418 H336" stroke={PAPER} strokeWidth="6" />
      <g transform="translate(112 292) rotate(-24)">
        <g className="sc-bat-far">
          <Bat colour={TILE} />
        </g>
      </g>
      <g transform="translate(258 470) rotate(28)">
        <g className="sc-bat-near">
          <Bat colour={ROSE} />
        </g>
      </g>
      <g className="sc-pong">
        <circle r="13" fill={PAPER} stroke={INK} strokeWidth="3" />
      </g>
    </>
  ),
  chess: () => (
    <>
      <Room />
      <path fill={WOOD} d="M20 470 H340 L400 640 H-40 Z" />
      <path
        fill={PAPER}
        d="M20 470 H84 L70 526 H0 Z M148 470 H212 V526 H142 Z M276 470 H340 L356 526 H287 Z M70 526 H142 L136 588 H52 Z M212 526 H287 L300 588 H216 Z"
      />
      <g transform="translate(248 330)" stroke={PAPER} strokeWidth="5">
        <path
          fill={PLUM}
          d="M-8 -122 H8 V-104 H24 V-90 H8 V-74 H-8 V-90 H-24 V-104 H-8 Z M-34 -70 Q0 -88 34 -70 L22 -34 H-22 Z M-20 -34 H20 Q22 54 42 104 H-42 Q-22 54 -20 -34 Z M-52 104 H52 V136 H-52 Z"
        />
      </g>
      <g className="sc-knight">
        <path
          fill={PAPER}
          stroke={INK}
          strokeWidth="6"
          strokeLinejoin="round"
          d="M-52 116 C-50 62 -10 46 -14 6 C-30 24 -52 22 -62 40 C-76 48 -90 32 -84 14 C-72 -14 -56 -34 -44 -62 L-48 -98 L-22 -80 C30 -84 62 -34 58 116 Z"
        />
        <circle cx="-34" cy="-34" r="6" fill={INK} />
        <path
          d="M-8 -78 C26 -62 42 -12 40 60"
          fill="none"
          stroke={GOLD}
          strokeWidth="9"
          strokeLinecap="round"
        />
        <path
          fill={PAPER}
          stroke={INK}
          strokeWidth="6"
          strokeLinejoin="round"
          d="M-68 118 H72 V150 H-68 Z"
        />
      </g>
    </>
  ),
  carrom: () => (
    <>
      <rect width="360" height="640" fill="#0f5a63" />
      <circle cx="180" cy="340" r="250" fill="#ffd98a" opacity=".2" />
      <g transform="translate(180 350) rotate(-9)">
        <rect
          x="-172"
          y="-172"
          width="344"
          height="344"
          rx="16"
          fill={WOOD}
          stroke={INK}
          strokeWidth="6"
        />
        <rect x="-142" y="-142" width="284" height="284" fill="#ffdca0" />
        <g fill={INK}>
          <circle cx="-127" cy="-127" r="19" />
          <circle cx="127" cy="-127" r="19" />
          <circle cx="-127" cy="127" r="19" />
          <circle cx="127" cy="127" r="19" />
        </g>
        <g fill="none" stroke={BRICK} strokeWidth="3">
          <path d="M-84 -106 H84 M-84 -92 H84 M-84 106 H84 M-84 92 H84 M-106 -84 V84 M-92 -84 V84 M106 -84 V84 M92 -84 V84" />
          <circle r="47" />
        </g>
        <Coin x={-29} y={8} fill={PAPER} />
        <Coin x={30} y={6} fill={PLUM} />
        <Coin x={-14} y={33} fill={PLUM} />
        <g className="sc-coin-a">
          <Coin x={16} y={-26} fill={PAPER} />
        </g>
        <g className="sc-coin-b">
          <Coin x={-15} y={-25} fill={PLUM} />
        </g>
        <g className="sc-queen">
          <Coin x={0} y={0} fill={ROSE} />
        </g>
        <g className="sc-striker">
          <circle r="20" fill={TILE} stroke={INK} strokeWidth="4" />
          <circle r="9" fill={PAPER} />
        </g>
      </g>
    </>
  ),
  chairush: () => (
    <>
      <Room floor={WOOD} />
      <path fill={BRICK} d="M0 470 H360 V508 H0 Z" />
      <g className="sc-kettle">
        <path
          fill="none"
          stroke={INK}
          strokeWidth="11"
          d="M-54 -46 Q0 -128 54 -46"
        />
        <path
          fill={TILE}
          stroke={PAPER}
          strokeWidth="6"
          strokeLinejoin="round"
          d="M-60 -44 H56 Q82 30 58 58 H-62 Q-78 34 -72 10 L-122 -30 L-112 -46 L-66 -22 Z"
        />
        <path
          fill={GOLD}
          stroke={PAPER}
          strokeWidth="5"
          d="M-34 -46 H32 V-58 H-34 Z"
        />
      </g>
      <path className="sc-pour" d="M121 262 Q112 330 116 398" />
      <g transform="translate(116 400)">
        <path
          fill="#fff7ea55"
          stroke={PAPER}
          strokeWidth="6"
          strokeLinejoin="round"
          d="M-58 -56 H58 L44 74 H-44 Z"
        />
        <path fill="#c98a4b" d="M-49 -18 H49 L40 68 H-40 Z" />
        <ellipse className="sc-tea" cy="-18" rx="49" ry="8" fill="#f0c48a" />
      </g>
      <g transform="translate(268 424)">
        <path
          fill="#c98a4b"
          stroke={PAPER}
          strokeWidth="6"
          strokeLinejoin="round"
          d="M-40 -40 H40 L30 50 H-30 Z"
        />
        <ellipse cy="-38" rx="38" ry="7" fill="#f0c48a" />
        <g
          className="sc-steam"
          fill="none"
          stroke={PAPER}
          strokeWidth="6"
          strokeLinecap="round"
        >
          <path d="M-16 -62 q-14 -22 0 -42 t0 -42" />
          <path d="M14 -62 q-14 -22 0 -42 t0 -42" />
        </g>
      </g>
    </>
  ),
  parkingpuzzle: () => (
    <>
      <rect width="360" height="640" fill="#7a4a52" />
      <path
        d="M0 190 H360 M0 356 H360 M0 522 H360"
        stroke={PAPER}
        strokeOpacity=".5"
        strokeWidth="5"
        strokeDasharray="26 18"
      />
      <g transform="translate(66 274)">
        <Motorbike colour={TILE} />
      </g>
      <g transform="translate(66 440)">
        <Motorbike colour={GOLD} />
      </g>
      <g transform="translate(150 440)">
        <Motorbike colour={PLUM} />
      </g>
      <g transform="translate(296 440)">
        <Motorbike colour={TILE} />
      </g>
      <g transform="translate(236 120)">
        <Motorbike colour={PLUM} />
      </g>
      <g transform="translate(130 120)">
        <Motorbike colour={GOLD} />
      </g>
      <g transform="translate(92 600)">
        <Motorbike colour={PLUM} />
      </g>
      <g transform="translate(222 600)">
        <Motorbike colour={TILE} />
      </g>
      <g className="sc-blocks">
        <Motorbike colour={PLUM} />
      </g>
      <g className="sc-free">
        <g transform="rotate(90) scale(1.12)">
          <Motorbike colour={ROSE} />
        </g>
      </g>
    </>
  ),
  streetcricket: () => (
    <>
      <Evening ground="#5b3448" />
      <path fill={BRICK} opacity=".75" d="M0 330 H96 V478 H0 Z" />
      <path
        d="M0 366 H96 M0 402 H96 M0 438 H96 M30 330 V366 M66 366 V402 M30 402 V438 M66 438 V478"
        stroke={INK}
        strokeOpacity=".35"
        strokeWidth="4"
      />
      <g transform="translate(232 0)">
        <Brick y={526} />
        <Brick y={488} />
        <Brick y={450} />
        <g className="sc-brick-a">
          <Brick y={412} />
        </g>
        <g className="sc-brick-b">
          <Brick y={374} />
        </g>
      </g>
      <g className="sc-tape-ball">
        <circle r="27" fill={PAPER} stroke={INK} strokeWidth="4" />
        <path
          d="M-25 -10 Q0 4 25 -10 M-22 13 Q0 -2 22 13"
          fill="none"
          stroke={ROSE}
          strokeWidth="8"
        />
      </g>
    </>
  ),
  kites: () => (
    <>
      <Evening />
      <g className="sc-kite-far">
        <path
          d="M0 90 Q-30 190 40 330"
          fill="none"
          stroke={PAPER}
          strokeOpacity=".7"
          strokeWidth="2"
        />
        <g transform="scale(.62)">
          <Kite a={PLUM} b={TILE} />
        </g>
      </g>
      <g className="sc-kite-near">
        <path
          d="M0 100 Q50 220 -40 420"
          fill="none"
          stroke={PAPER}
          strokeWidth="3"
        />
        <g transform="scale(1.18)">
          <Kite a={ROSE} b={GOLD} />
        </g>
      </g>
    </>
  ),
  armwrestling: () => (
    <>
      <Room />
      <path
        fill={BRICK}
        stroke={PAPER}
        strokeWidth="6"
        d="M-10 486 H370 V528 H-10 Z"
      />
      <g className="sc-arms" strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M-24 482 L104 474 L180 300"
          fill="none"
          stroke={PAPER}
          strokeWidth="82"
        />
        <path
          d="M384 482 L256 474 L186 300"
          fill="none"
          stroke={PAPER}
          strokeWidth="82"
        />
        <path
          d="M256 474 L190 304"
          fill="none"
          stroke="#a8683f"
          strokeWidth="58"
        />
        <path
          d="M384 482 L256 474 L232 412"
          fill="none"
          stroke={TILE}
          strokeWidth="70"
        />
        <path
          d="M104 474 L176 304"
          fill="none"
          stroke="#d99a6c"
          strokeWidth="58"
        />
        <path
          d="M-24 482 L104 474 L130 412"
          fill="none"
          stroke={ROSE}
          strokeWidth="70"
        />
        <g stroke={PAPER} strokeWidth="7">
          <path
            fill="#a8683f"
            d="M146 262 Q148 214 190 212 Q236 210 238 258 Q240 306 196 316 Q150 316 146 262 Z"
          />
          <path
            fill="#d99a6c"
            d="M136 288 Q124 236 164 226 Q178 224 184 238 L214 236 Q226 240 220 252 Q228 262 218 270 Q224 282 212 288 Q214 300 200 304 L166 312 Q142 312 136 288 Z"
          />
        </g>
        <path
          d="M186 240 L214 238 M186 256 L218 254 M184 272 L216 272 M182 288 L210 289"
          fill="none"
          stroke={INK}
          strokeOpacity=".4"
          strokeWidth="4"
        />
      </g>
    </>
  ),
};
