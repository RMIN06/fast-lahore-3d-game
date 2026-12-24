import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { choicesOf } from '../systems/photo-choices';
import type { Photo } from '../systems/photos';
import { useAppStore } from '../state/app-store';
import { useCameraStore } from '../state/camera-store';
import { Choices } from './Choices';
import type { Choice } from './flow';
import { POSE_LABEL } from './formation';
import { dateLine, printName, printOf } from './print';
import { deeds, useGroupPhotoStore } from './store';
import './group-photo.css';

/** Clicks beside the buttons must not catch the mouse again now. */
const onCanvas = (e: Event) => {
  if (e.target instanceof HTMLCanvasElement) e.stopPropagation();
};
const choose = (choice: Choice) => {
  if (choice === 'bye')
    // The mouse looks around again; if the browser refuses, a click does it.
    void Promise.resolve(
      document.querySelector('canvas')?.requestPointerLock?.(),
    ).catch(() => undefined);
  deeds.choose?.(choice);
};

/** What lies over the picture while friends are being photographed. */
export default function GroupPhotoHud() {
  const phase = useGroupPhotoStore((s) => s.phase);
  const way = useGroupPhotoStore((s) => s.way);
  const pose = useGroupPhotoStore((s) => s.pose);
  const number = useGroupPhotoStore((s) => s.number);
  const dark = useGroupPhotoStore((s) => s.dark);
  const planning = useGroupPhotoStore((s) => s.planning);
  const taken = useGroupPhotoStore((s) => s.photos.length);
  const busy = useAppStore((s) => s.overlay !== null);
  const looking = phase === 'look';
  const on = phase !== 'waiting' && phase !== 'bye';

  useEffect(() => {
    // While the choices are open they have the keys (Choices.tsx).
    if (!on || busy || planning) return;
    const swap = way === 'swap';
    const key = (e: KeyboardEvent) => {
      const digit = /^(?:Digit|Numpad)([1-5])$/.exec(e.code)?.[1];
      let done = true;
      if (looking) {
        if (digit === '1') choose('swap');
        else if (digit === '2') choose('selfie');
        else if (digit === '3') choose('camera');
        else if (digit === '5' || e.code === 'KeyC') deeds.plan?.(true);
        else if (digit === '4' || e.code === 'Escape') choose('bye');
        else done = false;
      } else if (e.code === 'KeyE') deeds.finish?.();
      else if (e.code === 'KeyC') deeds.plan?.(true);
      else if (swap && ['Enter', 'Space'].includes(e.code)) deeds.press?.();
      else if (swap && e.code === 'Escape') deeds.finish?.();
      else done = false;
      if (!done || e.repeat) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [on, busy, planning, looking, way]);

  // The mouse is for the buttons, beside the choices too.
  const pointing = on && !busy && (planning || looking || way === 'swap');
  useEffect(() => {
    if (!pointing) return;
    window.addEventListener('click', onCanvas, true);
    return () => window.removeEventListener('click', onCanvas, true);
  }, [pointing]);

  // The rest of the interface steps aside, as with the phone's camera.
  const film = on && !looking && !busy;
  useEffect(() => {
    if (!film) return;
    document.documentElement.dataset.photo = 'on';
    return () => void delete document.documentElement.dataset.photo;
  }, [film]);

  return (
    <>
      <i className="group-photo-dark" data-on={dark} aria-hidden />
      {on && planning && !busy && <Choices />}
      {film && (
        <section
          className="group-photo"
          data-testid="group-photo"
          data-phase={phase}
          data-way={way}
          data-pose={pose}
          data-taken={taken}
          data-planning={planning}
        >
          {planning ? null : number > 0 ? (
            <b className="group-photo__number" key={number} role="status">
              {number}
            </b>
          ) : (
            <p className="group-photo__line" role="status">
              {phase === 'gather' && <span>They are getting ready…</span>}
              {phase === 'after' && <span>Got it!</span>}
              {phase === 'ready' && (
                <>
                  <strong>
                    {pose === 'own' ? 'Everybody their own' : POSE_LABEL[pose]}
                  </strong>
                  {way === 'swap' ? (
                    <span>Look at the phone!</span>
                  ) : (
                    <span>
                      <kbd>Click</kbd> 3, 2, 1
                    </span>
                  )}
                </>
              )}
              {phase !== 'after' && way !== 'selfie' && (
                <span>
                  <kbd>C</kbd> choices
                </span>
              )}
              {phase !== 'after' && (
                <span>
                  <kbd>E</kbd> {taken ? 'show them' : 'not now'}
                </span>
              )}
            </p>
          )}
        </section>
      )}
      {looking && !busy && <Prints />}
    </>
  );
}

/** The pictures of this meeting as prints, and what comes next. */
function Prints() {
  const photos = useGroupPhotoStore((s) => s.photos);
  const [picked, pick] = useState<string>();
  const photo = photos.find((p) => p.id === picked) ?? photos.at(-1);
  const planning = useGroupPhotoStore((s) => s.planning);
  return (
    <section
      className="group-photo-look"
      data-testid="group-photo-look"
      data-phase="look"
      data-planning={planning}
      aria-label="The group photo"
    >
      {photo ? (
        <Print key={photo.id} photo={photo} />
      ) : (
        <p className="group-photo-look__wait">One moment…</p>
      )}
      {photos.length > 1 && (
        <div className="group-photo-look__strip">
          {photos.map((p, i) => (
            <Small
              key={p.id}
              photo={p}
              on={p === photo}
              name={`Picture ${i + 1}`}
              pick={() => pick(p.id)}
            />
          ))}
        </div>
      )}
      {!planning && (
        <div className="group-photo-look__next">
          <button onClick={() => choose('swap')}>
            <kbd>1</kbd> You take one of me with them
          </button>
          <button onClick={() => choose('selfie')}>
            <kbd>2</kbd> A selfie together
          </button>
          <button onClick={() => choose('camera')}>
            <kbd>3</kbd> One more of them
          </button>
          <button onClick={() => choose('bye')}>
            <kbd>4</kbd> Give them a wave and go
          </button>
          <button onClick={() => deeds.plan?.(true)}>
            <kbd>5</kbd> Poses, people and the look of the print
          </button>
        </div>
      )}
    </section>
  );
}

function useUrl(blob: Blob | undefined): string | undefined {
  const [url, set] = useState<string>();
  useEffect(() => {
    if (!blob) return;
    const made = URL.createObjectURL(blob);
    set(made);
    return () => URL.revokeObjectURL(made);
  }, [blob]);
  return url;
}

function Print({ photo }: { photo: Photo }) {
  const [print, set] = useState<Blob>();
  const stored = useAppStore((s) => s.settings.groupPhoto);
  const { look, frame, line, date } = useMemo(
    () => choicesOf(stored),
    [stored],
  );
  const words = useDeferredValue(line);
  const full = useCameraStore((s) => s.last?.kept === false);
  useEffect(() => {
    let there = true;
    void printOf(photo, { look, frame, line: words, date })
      .catch(() => photo.picture)
      .then((b) => there && set(b));
    return () => void (there = false);
  }, [photo, look, frame, words, date]);
  const url = useUrl(print);
  return (
    <figure className="group-photo-look__print">
      {url && (
        <img
          src={url}
          alt={`Group photo, ${photo.place}, ${dateLine(photo.at)}`}
          data-testid="group-photo-print"
        />
      )}
      <figcaption>
        <span>
          {full
            ? 'The album of your phone is full. Save the print to keep it.'
            : 'It is in the album of your phone. It stays on this computer.'}
        </span>
        {url && (
          <a href={url} download={printName(photo)}>
            Save the print
          </a>
        )}
      </figcaption>
    </figure>
  );
}

function Small(p: {
  photo: Photo;
  on: boolean;
  name: string;
  pick: () => void;
}) {
  const url = useUrl(p.photo.small);
  return (
    <button
      aria-label={p.name}
      aria-pressed={p.on}
      onClick={p.pick}
      style={url ? { backgroundImage: `url(${url})` } : undefined}
    />
  );
}
