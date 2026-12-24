import { useEffect, useRef, useState } from 'react';
import { useAppStore } from '../../state/app-store';
import { useCameraStore, ZOOM } from '../../state/camera-store';
import { usePhoneStore } from '../../state/phone-store';
import { toggledMode, usePlayerStore } from '../../state/player-store';
import { useWorldStore } from '../../state/world-store';
import { MOST_PHOTOS } from '../../systems/photos';

/**
 * The phone held up in both hands: a frame round the live view. Click or Enter
 * takes the picture, the wheel zooms, V turns the camera round.
 */
export function CameraView() {
  const up = useCameraStore((s) => s.up);
  return up ? <Viewfinder /> : null;
}

function Viewfinder() {
  const zoom = useCameraStore((s) => s.zoom);
  const last = useCameraStore((s) => s.last);
  const wanted = useCameraStore((s) => s.wanted);
  const selfie = usePlayerStore((s) => s.mode === 'third');
  const place = useWorldStore((s) => s.location.roomCode);
  const [locked, setLocked] = useState(false);
  const first = useRef(wanted);
  // Turned round, the lens starts wide again.
  useEffect(() => useCameraStore.setState({ zoom: 1 }), [selfie]);

  useEffect(() => {
    // The rest of the interface steps aside (phone.css).
    document.documentElement.dataset.camera = 'up';
    const store = useCameraStore.getState();
    // Asked each time: a group photo changes what the shutter does.
    const shoot = () => useCameraStore.getState().shoot();
    const key = (e: KeyboardEvent) => {
      const act: Record<string, (() => void) | undefined> = {
        Enter: shoot,
        NumpadEnter: shoot,
        Space: shoot,
        Equal: () => store.zoomBy(1.25),
        NumpadAdd: () => store.zoomBy(1.25),
        Minus: () => store.zoomBy(0.8),
        NumpadSubtract: () => store.zoomBy(0.8),
      };
      const go = act[e.code];
      if (!go) return;
      e.preventDefault();
      e.stopPropagation(); // the space bar does not jump now
      const zooms = e.code !== 'Space' && !e.code.endsWith('Enter');
      if (zooms || !e.repeat) go();
    };
    const press = (e: MouseEvent) => {
      // The first click only takes the mouse; then clicks take pictures.
      if (e.button === 0 && document.pointerLockElement) shoot();
      if (e.button === 2) {
        const p = usePlayerStore.getState();
        p.setMode(toggledMode(p.mode));
      }
    };
    const wheel = (e: WheelEvent) => store.zoomBy(e.deltaY < 0 ? 1.15 : 0.87);
    const lock = () => setLocked(Boolean(document.pointerLockElement));
    const menu = (e: Event) => e.preventDefault();
    lock();
    window.addEventListener('keydown', key, true);
    window.addEventListener('mousedown', press);
    window.addEventListener('wheel', wheel, { passive: true });
    window.addEventListener('contextmenu', menu);
    document.addEventListener('pointerlockchange', lock);
    return () => {
      delete document.documentElement.dataset.camera;
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('mousedown', press);
      window.removeEventListener('wheel', wheel);
      window.removeEventListener('contextmenu', menu);
      document.removeEventListener('pointerlockchange', lock);
    };
  }, []);

  const album = () => {
    useCameraStore.getState().lower();
    usePhoneStore.getState().openApp('camera');
    useAppStore.getState().setOverlay('phone');
  };
  return (
    <section
      className="camera-view"
      aria-label="Phone camera"
      data-testid="camera-view"
    >
      <div className="camera-view__phone">
        <div className="camera-view__window" data-viewfinder>
          <i className="camera-view__thirds" aria-hidden />
          {wanted !== first.current && (
            <i className="camera-view__blink" key={wanted} aria-hidden />
          )}
          <span className="camera-view__zoom" data-testid="camera-zoom">
            {zoom.toFixed(1)}×
          </span>
          {last && !last.kept && (
            <p className="camera-view__full" role="alert">
              The album is full ({MOST_PHOTOS} pictures). Delete some to keep
              new ones.
            </p>
          )}
        </div>
        <div className="camera-view__side">
          <button
            className="camera-view__last"
            onClick={album}
            aria-label="Open the album"
            style={last ? { backgroundImage: `url(${last.url})` } : undefined}
          />
          <button
            className="camera-view__shutter"
            aria-label="Take a picture"
            data-sound=""
            onClick={() => useCameraStore.getState().shoot()}
          />
          <small>{selfie ? 'Selfie' : place ? place : 'Photo'}</small>
        </div>
      </div>
      <p className="camera-view__help">
        {!locked && <b>Click the picture to look around.</b>}
        <span>
          <kbd>Click</kbd> or <kbd>Enter</kbd> take
        </span>
        <span>
          <kbd>Wheel</kbd> zoom {ZOOM.least}–{ZOOM.most}×
        </span>
        <span>
          <kbd>V</kbd> {selfie ? 'turn back' : 'selfie'}
        </span>
        <span>
          <kbd>Esc</kbd> put away
        </span>
      </p>
    </section>
  );
}
