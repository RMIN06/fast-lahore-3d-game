import { useAppStore } from '../state/app-store';
import { plainNames } from '../ui/plain-names';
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
  ['R', 'back on the road'],
  ['E', 'get out'],
] as const;

/** Speed and keys while driving. */
export default function DrivingHud() {
  const s = useDriveStore();
  const overlay = useAppStore((a) => a.overlay);
  if (!s.on || overlay) return null;
  return (
    <div className="drive-hud" data-testid="drive-hud">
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
      </div>
    </div>
  );
}
