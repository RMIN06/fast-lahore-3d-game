import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { archPath } from './arch';
import { BIRD } from './day';
import { APART, HEIGHT, MIDDLE, SIZE } from './arcade';
import { prefersStill } from '../motion';
import { FootballIcon } from './FootballIcon';
import { SCENES } from './scenes';
import type { Scene, SceneId } from './scenes';
import { SeeThrough } from './SeeThrough';

/** How a scene rests before it begins again (ms). */
const REST_MS = 700;
/** The frame lies 30 outside the window on every side. */
const FRAME = archPath({ x: 30, y: 58, w: 360, h: 612 });

export interface ArchItem {
  id: string;
  scene: SceneId;
}

/** The arcade: the chosen arch stands in the light, the others slide past behind it. */
export function Arches({
  items,
  chosen,
}: {
  items: readonly ArchItem[];
  chosen: number;
}) {
  const n = items.length;
  return (
    <div className="arches" aria-hidden>
      <svg width="0" height="0">
        <defs>
          <clipPath id="arch-hole">
            <path d={FRAME} />
          </clipPath>
          <pattern
            id="arch-tiles"
            width="16"
            height="16"
            patternUnits="userSpaceOnUse"
          >
            <rect width="16" height="16" fill="#0b6d72" />
            <path d="M8,1 L15,8 L8,15 L1,8 Z" fill="#14b3ab" />
            <path d="M8,5.4 L10.6,8 L8,10.6 L5.4,8 Z" fill="#fff7ea" />
          </pattern>
        </defs>
      </svg>
      {items.map(({ id, scene }, i) => {
        // The row is a ring: the way from the last to the first is one step.
        let d = i - chosen;
        if (d > n / 2) d -= n;
        if (d < -n / 2) d += n;
        const far = Math.min(2, Math.abs(d));
        const hidden = Math.abs(d) > 2 || d === -2;
        return (
          <Arch
            key={id}
            scene={SCENES[scene]}
            front={d === 0}
            style={
              {
                '--x': `${MIDDLE + Math.sign(d) * (hidden ? 700 : APART[far]!) - 180}px`,
                '--y': `${HEIGHT[far]}px`,
                '--s': SIZE[far],
                zIndex: 4 - far,
                opacity: hidden ? 0 : 1,
              } as CSSProperties
            }
          />
        );
      })}
    </div>
  );
}

function Arch({
  scene,
  front,
  style,
}: {
  scene: Scene;
  front: boolean;
  style: CSSProperties;
}) {
  // Everything in it begins again together: the kick and the ball it sends.
  const [round, setRound] = useState(0);
  const frame = useRef<SVGSVGElement>(null);
  // The ball goes through the arch, not only through a picture of it: it shakes.
  useEffect(() => {
    if (!front || !scene.hit || prefersStill()) return;
    const shake = frame.current?.animate(
      [
        { transform: 'none' },
        { transform: 'scale(1.04) rotate(-0.8deg)' },
        { transform: 'scale(0.99) rotate(0.4deg)' },
        { transform: 'none' },
      ],
      { delay: scene.hit, duration: 340, easing: 'ease-out' },
    );
    return () => shake?.cancel();
  }, [front, round, scene]);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  const again = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setRound((r) => r + 1), REST_MS);
  };
  return (
    <div className={`arch ${front ? 'arch--front' : ''}`} style={style}>
      <svg ref={frame} className="arch__window" viewBox="0 0 420 700">
        <path d={FRAME} fill="#120b24" stroke="#120b24" strokeWidth="42" />
        <path
          d={FRAME}
          fill="none"
          stroke="url(#arch-tiles)"
          strokeWidth="32"
        />
        <path d={FRAME} fill="none" stroke="#fff7ea" strokeWidth="5" />
        <g clipPath="url(#arch-hole)">
          <image
            className={`arch__back ${scene.runs && front ? 'arch__back--runs' : ''}`}
            href={scene.back}
            x="-10"
            y="6"
            width="440"
            height="684"
            preserveAspectRatio="xMidYMid slice"
          />
          <rect
            className="arch__veil"
            x="30"
            y="0"
            width="360"
            height="700"
            fill="#120b24"
          />
        </g>
      </svg>
      <div className="arch__people" key={front ? 'on' : 'off'}>
        {scene.air && front && <Air kind={scene.air} />}
        {scene.figures.map(({ film, still, x, y, h, loop, passes, far }) => {
          const figure = (
            <div
              key={film}
              className={`arch__figure ${passes && front ? 'arch__figure--passes' : ''}`}
              style={{ left: x, bottom: y, height: h }}
            >
              {/* Only the chosen arch has a film; the others would cost time for nothing. */}
              {front ? (
                <SeeThrough
                  key={loop ? 'loop' : round}
                  film={film}
                  still={still}
                  loop={loop ?? false}
                  {...(loop || far ? {} : { onEnd: again })}
                />
              ) : (
                <img src={still} alt="" />
              )}
            </div>
          );
          return passes || far ? (
            <div key={film} className="arch__inside">
              {figure}
            </div>
          ) : (
            figure
          );
        })}
        {scene.ball && front && (
          <span key={round} className={`arch__ball arch__ball--${scene.ball}`}>
            <FootballIcon />
          </span>
        )}
      </div>
    </div>
  );
}

/** Papers out of an open bag, birds or leaves: nine of them, each on its own way. */
function Air({ kind }: { kind: NonNullable<Scene['air']> }) {
  return (
    <div className={`air air--${kind}`}>
      {Array.from({ length: 9 }, (_, i) => (
        <i key={i} style={{ '--i': i } as CSSProperties}>
          {kind === 'birds' ? (
            <svg viewBox="-20 -12 40 24">
              <path d={BIRD} />
            </svg>
          ) : null}
        </i>
      ))}
    </div>
  );
}
