import { useEffect, useState } from 'react';
import { useCameraStore } from '../../state/camera-store';
import {
  deletePhoto,
  fileName,
  MOST_PHOTOS,
  onAlbum,
  photos,
} from '../../systems/photos';
import type { Photo } from '../../systems/photos';

/** An address for a picture that is given back when it is no longer shown. */
function usePicture(blob: Blob | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) return;
    const made = URL.createObjectURL(blob);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [blob]);
  return blob ? url : undefined;
}

function Small({ photo, open }: { photo: Photo; open: () => void }) {
  const url = usePicture(photo.small);
  return (
    <button
      onClick={open}
      aria-label={`Picture: ${photo.place}, ${photo.clock}`}
      data-testid="album-photo"
      style={url ? { backgroundImage: `url(${url})` } : undefined}
    />
  );
}

function Large({
  photo,
  close,
  step,
}: {
  photo: Photo;
  close: () => void;
  step: (by: number) => void;
}) {
  const url = usePicture(photo.picture);
  const [sure, setSure] = useState(false);
  useEffect(() => setSure(false), [photo]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') step(-1);
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') step(1);
      else if (e.code === 'Backspace') {
        close();
        e.stopPropagation();
      } else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [step, close]);
  const save = () => {
    const link = document.createElement('a');
    const file = URL.createObjectURL(photo.picture);
    link.href = file;
    link.download = fileName(photo);
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(file), 10_000);
  };
  return (
    <figure className="album__large" data-arrows="own">
      {url && <img src={url} alt={`${photo.place}, ${photo.clock}`} />}
      <figcaption>
        <strong>{photo.place}</strong>
        <small>
          {photo.clock} · {new Date(photo.at).toLocaleDateString('en-GB')}
          {photo.selfie && ' · Selfie'}
        </small>
      </figcaption>
      <div className="phone__modes">
        <button onClick={close} data-sound="back">
          Album
        </button>
        <button className="primary" onClick={save} data-testid="photo-save">
          Save as file
        </button>
        <button
          className="leave"
          data-testid="photo-delete"
          onClick={() => {
            if (!sure) return setSure(true);
            void deletePhoto(photo.id);
            close();
          }}
        >
          {sure ? 'Really delete?' : 'Delete'}
        </button>
      </div>
    </figure>
  );
}

/** Takes the camera out, and shows what it has taken. */
export default function CameraApp() {
  const [album, setAlbum] = useState<Photo[]>();
  const [open, setOpen] = useState<string>();
  useEffect(() => {
    let here = true;
    const load = () => void photos().then((all) => here && setAlbum(all));
    load();
    const off = onAlbum(load);
    return () => {
      here = false;
      off();
    };
  }, []);
  const at = album?.findIndex((p) => p.id === open) ?? -1;
  const photo = album?.[at];
  if (photo && album)
    return (
      <Large
        photo={photo}
        close={() => setOpen(undefined)}
        step={(by) => setOpen((album[at + by] ?? photo).id)}
      />
    );
  return (
    <div className="album">
      <button
        className="primary album__take"
        data-testid="camera-open"
        onClick={() => useCameraStore.getState().raise()}
      >
        Open the camera
      </button>
      {album && album.length > 0 ? (
        <>
          <p className="phone__lead">
            {album.length} of {MOST_PHOTOS} pictures
          </p>
          <div className="album__all">
            {album.map((p) => (
              <Small key={p.id} photo={p} open={() => setOpen(p.id)} />
            ))}
          </div>
        </>
      ) : (
        album && (
          <p className="phone__lead">
            No pictures yet. Go somewhere nice and take one.
          </p>
        )
      )}
      <p className="panel__hint">
        Pictures stay in this browser, on this computer only.
      </p>
    </div>
  );
}
