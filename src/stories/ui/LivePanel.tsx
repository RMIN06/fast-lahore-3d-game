import { useEffect, useRef } from 'react';
import type { LiveHud } from '../../minigames/types';
import './live.css';

/** Signs of a story played by hand: aim, subtitles, counters, one big word. */
export default function LivePanel({ live }: { live: LiveHud }) {
  const { aim, over, caption, chips, meter, way, keys, big, photo, title } =
    live;
  return (
    <div className="live">
      {live.glass && <Picture canvas={live.glass} className="live__glass" />}
      {chips && chips.length > 0 && (
        <dl className="live__chips">
          {chips.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd key={value}>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="live__top">
        {way && (
          <p className="live__way">
            <svg
              viewBox="0 0 24 24"
              style={{ transform: `rotate(${way.turn}rad)` }}
              aria-hidden
            >
              <path d="M12 3l6.5 16L12 15.4 5.5 19z" />
            </svg>
            <span>{way.metres} m</span>
          </p>
        )}
        {meter && (
          <p className="live__meter" data-tone={meter.tone}>
            <span>{meter.label}</span>
            <i>
              <b style={{ width: `${Math.round(meter.value * 100)}%` }} />
            </i>
          </p>
        )}
      </div>
      {aim && (
        <svg className="live__aim" viewBox="-50 -50 100 100" data-on={aim.on}>
          <circle r="2.4" />
          {aim.power !== undefined && (
            <>
              <circle className="live__ring" r="24" />
              <circle
                className="live__power"
                r="24"
                pathLength={1}
                strokeDasharray={`${aim.power} 1`}
              />
            </>
          )}
        </svg>
      )}
      {over && <p className="live__over">{over}</p>}
      {big && (
        <p className="live__big" data-tone={big.tone} key={`b${big.id}`}>
          {big.text}
        </p>
      )}
      {title && (
        <p className="live__title" key={`t${title.id}`}>
          <small>{title.small}</small>
          <span>{title.text}</span>
        </p>
      )}
      {photo && (
        <figure className="live__photo" data-large={photo.large}>
          <Picture canvas={photo.canvas} className="live__print" />
          {photo.label && <figcaption>{photo.label}</figcaption>}
        </figure>
      )}
      {caption && (
        <p
          className="live__caption"
          key={`c${caption.id}`}
          role="status"
          data-testid="live-caption"
        >
          <strong>{caption.who}</strong> {caption.text}
        </p>
      )}
      {keys && keys.length > 0 && (
        <p className="live__keys" data-testid="story-prompts">
          {keys.map(([key, does]) => (
            <span key={key + does}>
              <kbd>{key}</kbd> {does}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

function Picture({
  canvas,
  className,
}: {
  canvas: HTMLCanvasElement;
  className: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.append(canvas);
    return () => canvas.remove();
  }, [canvas]);
  return <div className={className} ref={box} />;
}
