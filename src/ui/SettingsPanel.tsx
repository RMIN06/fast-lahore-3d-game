import { useAppStore } from '../state/app-store';
import { useSceneStore } from '../state/scene-store';
import { DEFAULT_MIX, DETAIL_LEVELS, DETAILS, GRAPHICS } from '../systems/save';
import type { Detail, Settings } from '../systems/save';
import { advice, STEP_NAMES, TARGETS } from '../systems/quality';
import { stepOf } from '../systems/presets';
import { ClockChoice } from './ClockChoice';
import { useSide } from './side';
import { useFps } from './use-fps';

const MIX = [
  ['ambience', 'Ambience'],
  ['effects', 'Effects'],
  ['footsteps', 'Footsteps'],
  ['ui', 'Interface'],
] as const;

const QUALITY_LABELS: Record<Settings['graphics'], string> = {
  auto: 'Automatic (recommended)',
  smooth: 'Smooth',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  ultra: 'Ultra',
};
const DETAIL_LABELS: Record<(typeof DETAILS)[number], string> = {
  sharpness: 'Sharpness',
  shadows: 'Shadows',
  plants: 'Trees and grass',
  people: 'People',
  distance: 'View distance',
  effects: 'Glow and reflections',
};
const LEVEL_LABELS: Record<(typeof DETAIL_LEVELS)[number], string> = {
  smooth: 'Lowest',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

/** What the game runs at right now, so the player can judge a choice at once. */
function LiveSpeed({ graphics }: { graphics: Settings['graphics'] }) {
  useSceneStore((s) => s.step); // Automatic moves while the menu is open
  const fps = useFps();
  return (
    <p className="speed" data-testid="speed">
      <b>{fps ?? '–'} FPS</b> {STEP_NAMES[stepOf(graphics)]} picture.{' '}
      {fps !== undefined && advice(fps, graphics === 'auto')}
    </p>
  );
}

/** Graphics preset, master volume and the audio mixer (PRD §5, M12). */
export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const settings = useAppStore((s) => s.settings);
  const setSettings = useAppStore((s) => s.setSettings);
  const playing = useAppStore((s) => s.screen === 'game');
  const detail = settings.detail ?? {};
  const setDetail = (key: keyof Detail, level: string) => {
    const next = { ...detail };
    if (level) next[key] = level as NonNullable<Detail[typeof key]>;
    else delete next[key];
    setSettings({ detail: Object.keys(next).length ? next : undefined });
  };
  const side = useSide<HTMLElement>();
  return (
    <section ref={side} className="panel" role="dialog" aria-label="Settings">
      <h2>Settings</h2>
      <h3>Picture</h3>
      <fieldset>
        <legend>Picture quality</legend>
        {GRAPHICS.map((preset) => (
          <label key={preset}>
            <input
              type="radio"
              name="graphics"
              value={preset}
              checked={settings.graphics === preset}
              onChange={() => setSettings({ graphics: preset })}
            />
            {QUALITY_LABELS[preset]}
          </label>
        ))}
      </fieldset>
      <p className="panel__hint">
        Automatic measures your computer while you play and keeps the best
        picture that still runs smoothly. The other choices stay fixed.
      </p>
      {playing && <LiveSpeed graphics={settings.graphics} />}
      {settings.graphics === 'auto' && (
        <fieldset>
          <legend>Automatic aims for</legend>
          {TARGETS.map((fps) => (
            <label key={fps}>
              <input
                type="radio"
                name="target-fps"
                value={fps}
                checked={(settings.targetFps ?? 60) === fps}
                onChange={() => setSettings({ targetFps: fps })}
              />
              {fps} FPS
            </label>
          ))}
        </fieldset>
      )}
      <label className="check">
        <input
          type="checkbox"
          checked={settings.showFps ?? false}
          onChange={(event) => setSettings({ showFps: event.target.checked })}
        />
        Show FPS while playing
      </label>
      <details className="fine-tune">
        <summary>Fine-tune the picture</summary>
        {DETAILS.map((key) => (
          <label key={key}>
            {DETAIL_LABELS[key]}
            <select
              value={detail[key] ?? ''}
              onChange={(event) => setDetail(key, event.target.value)}
            >
              <option value="">Follow picture quality</option>
              {DETAIL_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {LEVEL_LABELS[level]}
                </option>
              ))}
            </select>
          </label>
        ))}
        <button
          disabled={!settings.detail}
          onClick={() => setSettings({ detail: undefined })}
        >
          Reset fine-tuning
        </button>
      </details>
      <h3>Controls</h3>
      <label className="check">
        <input
          type="checkbox"
          checked={settings.arrowKeysTurn ?? false}
          onChange={(event) =>
            setSettings({ arrowKeysTurn: event.target.checked })
          }
        />
        Arrow keys turn
      </label>
      <p className="panel__hint">
        Left and Right arrow then turn you round. A and D still step sideways.
      </p>
      <label className="check">
        <input
          type="checkbox"
          data-testid="set-scary"
          checked={settings.scary ?? true}
          onChange={(event) => setSettings({ scary: event.target.checked })}
        />
        Scary scenes
      </label>
      <label className="check">
        <input
          type="checkbox"
          data-testid="set-shake"
          checked={settings.shake ?? true}
          onChange={(event) => setSettings({ shake: event.target.checked })}
        />
        Screen shake
      </label>
      <label className="check">
        <input
          type="checkbox"
          data-testid="set-motion-blur"
          checked={settings.motionBlur ?? true}
          onChange={(event) =>
            setSettings({ motionBlur: event.target.checked })
          }
        />
        Motion blur (high quality only)
      </label>
      <p className="panel__hint">
        Without scary scenes the same moments are bright and short.
      </p>
      <label className="check">
        <input
          type="checkbox"
          data-testid="set-minimap"
          checked={settings.miniMap ?? true}
          onChange={(event) => setSettings({ miniMap: event.target.checked })}
        />
        Mini-map
      </label>
      <label>
        Mouse speed {Math.round((settings.mouse ?? 1) * 100)}%
        <input
          type="range"
          min={25}
          max={300}
          step={5}
          value={Math.round((settings.mouse ?? 1) * 100)}
          onChange={(event) =>
            setSettings({ mouse: Number(event.target.value) / 100 })
          }
          aria-label="Mouse speed"
        />
      </label>
      <p className="panel__hint">
        How fast the mouse turns the view and aims in the games.
      </p>
      <ClockChoice name="clock-settings" />
      <p className="panel__hint">
        Lahore time shows the hour, the sun and the crowd of the real campus
        right now. A fast day lasts 24 minutes: one minute is one hour.
      </p>
      <label>
        Volume {Math.round(settings.volume * 100)}%
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(settings.volume * 100)}
          onChange={(event) =>
            setSettings({ volume: Number(event.target.value) / 100 })
          }
          aria-label="Volume"
        />
      </label>
      {MIX.map(([key, label]) => {
        const mix = { ...DEFAULT_MIX, ...settings.audio };
        return (
          <label key={key}>
            {label} {Math.round(mix[key] * 100)}%
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(mix[key] * 100)}
              onChange={(event) =>
                setSettings({
                  audio: { ...mix, [key]: Number(event.target.value) / 100 },
                })
              }
              aria-label={`${label} volume`}
            />
          </label>
        );
      })}
      <p className="panel__hint">
        The game makes its sounds itself; only the footsteps are recordings.
      </p>
      <button onClick={onClose}>Back</button>
    </section>
  );
}
