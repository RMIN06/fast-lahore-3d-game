import { useEffect, useId, useState } from 'react';

// Large words in Protest Strike (SIL Open Font License). They are measured once the
// typeface is there, so that a word always fills its place and never jumps.

const FACE = '"Protest Strike"';
let there = false;
let coming: Promise<unknown> | undefined;
const load = () =>
  (coming ??= document.fonts
    .load(`100px ${FACE}`)
    .catch(() => undefined)
    .then(() => {
      there = true;
    }));

let pen: CanvasRenderingContext2D | null | undefined;
/** Width of a word whose capitals are 100 high, and the type size for it. */
function measure(text: string) {
  pen ??= document.createElement('canvas').getContext('2d');
  if (!pen) return { wide: text.length * 70, size: 140 };
  pen.font = `100px ${FACE}`;
  const cap = pen.measureText('H').actualBoundingBoxAscent || 70;
  return {
    wide: Math.max(1, (pen.measureText(text).width / cap) * 100),
    size: 10_000 / cap,
  };
}

/** One line in capitals, as large as its box allows. `ink`: colours from the top down. */
export function Word({
  text,
  ink,
  className = '',
  align = 'xMidYMax',
}: {
  text: string;
  ink?: readonly string[];
  className?: string;
  align?: 'xMidYMax' | 'xMinYMid' | 'xMaxYMax';
}) {
  const id = useId();
  const [ready, setReady] = useState(there);
  useEffect(() => {
    if (ready) return;
    let live = true;
    void load().then(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, [ready]);
  const capitals = text.toUpperCase();
  const { wide, size } = measure(capitals);
  return (
    <svg
      className={`word ${ready ? '' : 'word--waits'} ${className}`}
      viewBox={`0 0 ${wide} 100`}
      preserveAspectRatio={`${align} meet`}
      aria-hidden
    >
      {ink && (
        <linearGradient
          id={id}
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="0"
          x2="0"
          y2="100"
        >
          {ink.map((colour, i) => (
            <stop
              key={colour}
              offset={i / (ink.length - 1)}
              stopColor={colour}
            />
          ))}
        </linearGradient>
      )}
      <text y="100" fontSize={size} fill={ink ? `url(#${id})` : 'currentColor'}>
        {capitals}
      </text>
    </svg>
  );
}
