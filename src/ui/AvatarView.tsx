import { skinOf } from '../systems/wardrobe';
import {
  Component,
  lazy,
  Suspense,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { PointerEvent, ReactNode, RefObject } from 'react';
import type { Avatar } from '../systems/save';
import { figureFiles } from '../systems/students';
import { favour } from '../world/downloads';
import { webglAvailable } from './release-helpers';

const AvatarScene = lazy(() => import('./AvatarScene'));

/** Keeps registration usable when the 3D figure cannot be drawn. */
class DrawnInstead extends Component<
  { children: ReactNode; drawn: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render() {
    return this.state.failed ? this.props.drawn : this.props.children;
  }
}

/** A flat figure for browsers without 3D graphics. */
function Figure({ avatar }: { avatar: Avatar }) {
  const legs = avatar.wear?.legs ?? '#2f3540';
  const scarf = avatar.wear?.scarf ?? '#39445a';
  return (
    <svg className="avatar-stage__figure" viewBox="0 0 60 180" aria-hidden>
      <rect
        x={13}
        y={36}
        width={34}
        height={76}
        rx={15}
        fill={avatar.outfitColor}
      />
      {[19, 31].map((x) => (
        <rect key={x} x={x} y={96} width={10} height={76} rx={5} fill={legs} />
      ))}
      {avatar.body === 'female' && (
        <path
          d="M30 2a17 17 0 0 0-17 17v22q17 16 34 0V19A17 17 0 0 0 30 2Z"
          fill={scarf}
        />
      )}
      <circle cx={30} cy={19} r={11} fill={skinOf(avatar)} />
    </svg>
  );
}

/** The player's character standing at the gate, with its height; `photo` gets its face. */
export function AvatarView({
  avatar,
  height,
  photo,
  atYou,
  close = false,
}: {
  avatar: Avatar;
  height: number;
  /** It looks at the player and not at the guard. */
  atYou?: boolean;
  /** Head and shoulders in place of the whole figure. */
  close?: boolean;
  photo?: RefObject<HTMLCanvasElement>;
}) {
  const [webgl] = useState(webglAvailable);
  const { body, hair, wear } = avatar;
  const suit = wear?.suit;
  // Asked for here, while the program that draws the figure is still on its way.
  useLayoutEffect(
    () =>
      webgl ? favour(figureFiles({ body, hair, wear: { suit } })) : undefined,
    [webgl, body, hair, suit],
  );
  const drawn = <Figure avatar={avatar} />;
  const pulled = useRef(0);
  const pull = (e: PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      pulled.current += e.movementX;
  };
  return (
    <div
      className={`avatar-stage${close ? ' avatar-stage--close' : ''}`}
      role="img"
      aria-label="Avatar preview"
      title="Pull to turn"
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={pull}
    >
      <div className="avatar-stage__inside">
        {webgl ? (
          <DrawnInstead drawn={drawn}>
            <Suspense fallback={null}>
              <AvatarScene
                avatar={avatar}
                photo={photo}
                pulled={pulled}
                atYou={atYou}
                close={close}
              />
            </Suspense>
          </DrawnInstead>
        ) : (
          drawn
        )}
      </div>
      <span className="avatar-stage__height">{height.toFixed(2)} m</span>
    </div>
  );
}
