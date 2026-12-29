import { BRICK, GOLD, INK, PAPER, PLUM, ROSE, WOOD } from './colours';

// The things in the drawn scenes (drawn.tsx), in the evening light of the start screen.

/** Open air: the sun goes down behind domes and palms. */
export function Evening({ ground = '#4a2036' }: { ground?: string }) {
  return (
    <>
      <rect width="360" height="640" fill="url(#cards-sky)" />
      <circle className="sc-sun" cx="118" cy="330" r="64" fill="#ffd98a" />
      <g fill="#ffe3c4" opacity=".5">
        <path
          className="sc-cloud"
          d="M190 150 q22 -30 52 -12 q34 -18 46 14 q34 0 32 20 H172 q-4 -20 18 -22 Z"
        />
        <path
          className="sc-cloud sc-cloud--late"
          d="M20 226 q18 -22 40 -8 q28 -12 36 12 q24 0 22 14 H6 q-2 -16 14 -18 Z"
        />
      </g>
      <path
        fill="#7a2c4a"
        d="M0 420 V356 h40 v-12 h26 v12 h52 c0 -40 26 -50 34 -68 c8 18 34 28 34 68 h20 c0 -56 42 -70 52 -98 c10 28 52 42 52 98 h50 V420 Z"
      />
      <path fill={ground} d="M0 404 H360 V640 H0 Z" />
    </>
  );
}

/** Indoors: a warm lamp over a wall of turquoise. */
export function Room({ floor = '#4a2036' }: { floor?: string }) {
  return (
    <>
      <rect width="360" height="640" fill="#0f5a63" />
      <path fill="#ffd98a" opacity=".22" d="M180 60 L-40 470 H400 Z" />
      <path d="M180 0 V96" stroke={INK} strokeWidth="4" />
      <path fill={GOLD} d="M136 128 q6 -34 44 -34 t44 34 Z" />
      <ellipse cx="180" cy="129" rx="30" ry="6" fill={PAPER} />
      <path fill={floor} d="M0 452 H360 V640 H0 Z" />
    </>
  );
}

export const Shuttle = () => (
  <g stroke={PAPER} strokeWidth="5" strokeLinejoin="round">
    <path fill="#ffe3c4" d="M-26 -58 L26 -58 L12 0 H-12 Z" />
    <path
      fill="none"
      stroke={BRICK}
      strokeWidth="3"
      d="M-12 -56 L-5 -4 M12 -56 L5 -4 M0 -58 V-4 M-20 -34 H20"
    />
    <path fill={ROSE} d="M-14 0 H14 a14 16 0 0 1 -28 0 Z" />
  </g>
);

export const Bat = ({ colour }: { colour: string }) => (
  <g stroke={PAPER} strokeWidth="6" strokeLinejoin="round">
    <path fill={WOOD} d="M-13 58 H13 L16 142 Q0 152 -16 142 Z" />
    <path
      fill={colour}
      d="M0 -78 C48 -78 76 -42 72 0 C69 34 40 52 20 66 H-20 C-40 52 -69 34 -72 0 C-76 -42 -48 -78 0 -78 Z"
    />
    <path
      fill="none"
      stroke={INK}
      strokeOpacity=".25"
      strokeWidth="5"
      d="M-54 26 Q0 58 54 26"
    />
  </g>
);

/** From above, as it waits in the yard. */
export const Motorbike = ({ colour }: { colour: string }) => (
  <g stroke={INK} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
    <path strokeWidth="13" d="M0 -58 V-34 M0 40 V62" />
    <path fill="none" strokeWidth="6" d="M-27 -30 Q0 -44 27 -30" />
    <path fill={colour} d="M-13 -30 Q0 -40 13 -30 L15 2 H-15 Z" />
    <path fill={PLUM} d="M-12 4 H12 L10 48 H-10 Z" />
    <circle cx="0" cy="-41" r="7" fill={PAPER} />
  </g>
);

export const Coin = ({
  x,
  y,
  fill,
}: {
  x: number;
  y: number;
  fill: string;
}) => (
  <g transform={`translate(${x} ${y})`}>
    <circle r="14" fill={fill} stroke={INK} strokeWidth="3" />
    <circle r="7" fill="none" stroke={INK} strokeOpacity=".4" strokeWidth="2" />
  </g>
);

export const Kite = ({ a, b }: { a: string; b: string }) => (
  <g stroke={PAPER} strokeWidth="5" strokeLinejoin="round">
    <path fill={a} d="M0 -84 L74 0 L0 84 L-74 0 Z" />
    <path fill={b} stroke="none" d="M0 -78 L68 0 H-68 Z" />
    <circle cy="-20" r="17" fill={PAPER} stroke="none" />
    <path fill={b} d="M-22 104 L0 78 L22 104 Z" />
    <path
      fill="none"
      stroke={INK}
      strokeOpacity=".5"
      strokeWidth="3"
      d="M0 -84 V84 M-74 0 Q0 -84 74 0"
    />
  </g>
);

export const Brick = ({ y, x = 0 }: { y: number; x?: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <rect
      x="-46"
      width="92"
      height="34"
      rx="3"
      fill={BRICK}
      stroke={PAPER}
      strokeWidth="5"
    />
    <path d="M-28 12 H28" stroke={INK} strokeOpacity=".3" strokeWidth="6" />
  </g>
);
