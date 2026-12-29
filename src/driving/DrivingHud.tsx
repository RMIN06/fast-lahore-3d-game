import { useAppStore } from '../state/app-store';
import { plainNames } from '../ui/plain-names';
import { useFireStore } from './burn';
import { useDriveStore } from './store';
import './driving.css';

const KEYS = [
  ['W', 'gas'],
  ['S', 'brake, reverse'],
  ['A D', 'steer'],
  ['Space', 'handbrake'],
  ['H', 'horn'],
  ['F', 'lights'],
  ['C', 'view'],
  ['Wheel', 'zoom'],
  ['R', 'get unstuck'],
  ['E', 'get out'],
] as const;

/** Fire! The ring runs down while there is time. Also for who is out already. */
function FireSign() {
  const show = useFireStore((f) => f.show);
  const left = useFireStore((f) => f.left);
  if (!show) return null;
  if (show === 'dead')
    return (
      <p className="drive-fire dead" role="status" data-testid="drive-dead">
        The engine is dead. Get out: <kbd>E</kbd>
      </p>
    );
  return (
    <div className="drive-fire" role="alert" data-testid="drive-fire">
      <svg viewBox="0 0 40 40" aria-hidden>
        <circle cx="20" cy="20" r="16" pathLength="1" />
        <circle
          cx="20"
          cy="20"
          r="16"
          pathLength="1"
          strokeDasharray={`${left} 1`}
        />
      </svg>
      {show === 'in' ? (
        <strong>
          Fire! Get out: <kbd>E</kbd>
        </strong>
      ) : (
        <strong>Fire! Get away from the car!</strong>
      )}
    </div>
  );
}

/** Speed and keys while driving. */
export default function DrivingHud() {
  const s = useDriveStore();
  const overlay = useAppStore((a) => a.overlay);
  const damage = useFireStore((f) => f.damage);
  if (overlay) return null;
  if (!s.on) return <FireSign />;
  return (
    <div className="drive-hud" data-testid="drive-hud">
      <FireSign />
      {s.hint && (
        <p className="drive-hint" role="status" data-testid="drive-hint">
          {s.hint}
        </p>
      )}
      {s.offer.length > 0 && (
        <p className="drive-offer" data-testid="drive-offer">
          Car ramp:
          {s.offer.map((label, i) => (
            <span key={label}>
              <kbd>{i + 1}</kbd> {plainNames(label)}
            </span>
          ))}
        </p>
      )}
      <div
        className={`drive-keys${s.keys ? '' : ' gone'}`}
        aria-hidden={!s.keys}
      >
        {KEYS.map(([key, does]) => (
          <span key={key}>
            <kbd>{key}</kbd> {does}
          </span>
        ))}
      </div>
      <div className="drive-dial">
        <span className="drive-gear">{s.gear}</span>
        <strong data-testid="drive-speed">{s.speed}</strong>
        <span className="drive-unit">km/h</span>
        <span className={`drive-lamp${s.lights ? ' on' : ''}`} title="Lights">
          ◗
        </span>
        <span
          className={`drive-lamp hand${s.hand ? ' on' : ''}`}
          title="Handbrake"
        >
          P
        </span>
        <span
          className={`drive-lamp engine${damage >= 60 ? ' on' : ''}`}
          title="Engine"
        >
          !
        </span>
      </div>
    </div>
  );
}
