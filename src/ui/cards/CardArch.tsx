import { useState } from 'react';
import { cardOf } from '../../minigames/cards';
import { MINIGAMES } from '../../minigames/registry';
import type { MiniGameId } from '../../minigames/schema';
import { archPath } from '../title/arch';
import { SCENES } from '../title/scenes';
import type { SceneId } from '../title/scenes';
import { SeeThrough } from '../title/SeeThrough';
import { useSheet } from '../title/stage';
import { useSide } from '../side';
import { DRAWN } from './drawn';
import './scenes.css';

// The arch of the start screen with a game in it: students from the start screen, a
// drawn scene, or the picture of the game that moves slowly.

const FRAME = archPath({ x: 30, y: 58, w: 360, h: 612 });

/** Games that the students of the start screen play already. */
const FILMS: Partial<Record<MiniGameId, SceneId>> = {
  futsal: 'kick',
  cricket: 'six',
  bookhunt: 'read',
};

export function CardArch({
  game,
  picture: given,
}: {
  game?: MiniGameId | undefined;
  /** Of something that is no small game, or of another way to play it. */
  picture?: string | undefined;
}) {
  const film = game && FILMS[game];
  const scene = film && SCENES[film];
  const Drawn = game && DRAWN[game];
  const picture =
    given ??
    (game && cardOf(MINIGAMES[game], MINIGAMES[game].modes[0]!.id)?.picture);
  // Everything in it begins again together after a short rest.
  const [round, setRound] = useState(0);
  return (
    <div className="arch arch--front cards-arch" aria-hidden>
      <svg className="arch__window" viewBox="0 0 420 700">
        <defs>
          <clipPath id="cards-hole">
            <path d={FRAME} />
          </clipPath>
          <linearGradient id="cards-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#c9427a" />
            <stop offset=".34" stopColor="#ff8a72" />
            <stop offset=".62" stopColor="#ffc27a" />
          </linearGradient>
          <pattern
            id="cards-tiles"
            width="16"
            height="16"
            patternUnits="userSpaceOnUse"
          >
            <rect width="16" height="16" fill="#0b6d72" />
            <path d="M8,1 L15,8 L8,15 L1,8 Z" fill="#14b3ab" />
            <path d="M8,5.4 L10.6,8 L8,10.6 L5.4,8 Z" fill="#fff7ea" />
          </pattern>
        </defs>
        <path d={FRAME} fill="#120b24" stroke="#120b24" strokeWidth="42" />
        <path
          d={FRAME}
          fill="none"
          stroke="url(#cards-tiles)"
          strokeWidth="32"
        />
        <g clipPath="url(#cards-hole)">
          {/* The evening sky until the picture is there. */}
          <path d={FRAME} fill="url(#cards-sky)" />
          {scene ? (
            <image
              className="arch__back"
              href={scene.back}
              x="-10"
              y="6"
              width="440"
              height="684"
              preserveAspectRatio="xMidYMid slice"
            />
          ) : Drawn ? (
            <g transform="translate(30 30)">
              <Drawn />
            </g>
          ) : (
            picture && (
              <image
                className="sc-photo"
                href={picture}
                x="-340"
                y="30"
                width="1100"
                height="640"
                preserveAspectRatio="xMidYMid slice"
              />
            )
          )}
        </g>
        <path d={FRAME} fill="none" stroke="#fff7ea" strokeWidth="5" />
      </svg>
      {scene && (
        <div className="arch__people">
          {scene.figures
            .filter((f) => !('far' in f && f.far))
            .map(({ film: src, still, x, y, h, ...f }) => (
              <div
                key={src}
                className="arch__figure"
                style={{ left: x, bottom: y, height: h }}
              >
                <SeeThrough
                  key={round}
                  film={src}
                  still={still}
                  loop={'loop' in f}
                  onEnd={() => setTimeout(() => setRound((r) => r + 1), 600)}
                />
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

/** Beside a start card: the same arch in the free half of the window. */
export function StartArch(what: Parameters<typeof CardArch>[0]) {
  const sheet = useSheet<HTMLDivElement>();
  const way = useSide<HTMLDivElement>('fade', 150, sheet);
  return (
    <div className="start-card__arch" ref={way}>
      <CardArch {...what} />
    </div>
  );
}
