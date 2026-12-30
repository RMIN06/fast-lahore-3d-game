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
  className = '',
  onEnd,
}: {
  film: string;
  still: string;
  loop?: boolean;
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
    // Taken away below, and React begins every effect twice in development.
    if (!video.hasAttribute('src')) video.src = film;
    void video.play().catch(() => undefined);
    return () => {
      // A film that is only taken off the page keeps its decoder until the browser tidies up.
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [film]);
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
      preload="auto"
      disablePictureInPicture
      onEnded={onEnd}
      onError={() => setFailed(true)}
    />
  );
}
