import { Component, lazy, Suspense, useState } from 'react';
import type { ReactNode } from 'react';
import type { Avatar } from '../systems/save';
import portal from './assets/portal.webp';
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
      <rect x={19} y={96} width={10} height={76} rx={5} fill="#2f3540" />
      <rect x={31} y={96} width={10} height={76} rx={5} fill="#2f3540" />
      <circle cx={30} cy={19} r={13} fill={avatar.skinTone} />
    </svg>
  );
}

/** The player's character standing in the arch of Block B, with its height. */
export function AvatarView({
  avatar,
  height,
}: {
  avatar: Avatar;
  height: number;
}) {
  const [webgl] = useState(webglAvailable);
  const drawn = <Figure avatar={avatar} />;
  return (
    <div className="avatar-stage" role="img" aria-label="Avatar preview">
      <div className="avatar-stage__inside">
        {webgl ? (
          <DrawnInstead drawn={drawn}>
            <Suspense fallback={null}>
              <AvatarScene avatar={avatar} />
            </Suspense>
          </DrawnInstead>
        ) : (
          drawn
        )}
      </div>
      <img src={portal} alt="" draggable={false} />
      <span className="avatar-stage__height">{height.toFixed(2)} m</span>
    </div>
  );
}
