import { useEffect, useRef, useState } from 'react';
import { prefersStill } from '../motion';

/**
 * People without a background: a film with a see-through ground. Where the browser
 * cannot show one, or the player wants less movement, the still picture stays.
 */
export function SeeThrough({
  film,
  still,
  loop = false,
  playing = true,
  className = '',
  onEnd,
}: {
  film: string;
  still: string;
  loop?: boolean;
  playing?: boolean;
  className?: string;
  onEnd?: () => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const [calm] = useState(prefersStill);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    // React does not write the attribute, and without it a browser may refuse to begin.
    video.muted = true;
    if (!playing) {
      video.pause();
      return;
    }
    video.currentTime = 0;
    void video.play().catch(() => undefined);
  }, [playing]);
  if (calm || failed || !film)
    return <img className={className} src={still} alt="" draggable={false} />;
  return (
    <video
      ref={ref}
      className={className}
      src={film}
      poster={still}
      loop={loop}
      muted
      playsInline
      preload={playing ? 'auto' : 'metadata'}
      disablePictureInPicture
      onEnded={onEnd}
      onError={() => setFailed(true)}
    />
  );
}
