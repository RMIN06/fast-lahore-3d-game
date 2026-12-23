import { useAppStore } from '../state/app-store';
import { DEFAULT_MIX, GRAPHICS } from '../systems/save';

const MIX = [
  ['ambience', 'Ambience'],
  ['effects', 'Effects'],
  ['ui', 'Interface'],
] as const;

/** Graphics preset, master volume and the audio mixer (PRD §5, M12). */
export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const settings = useAppStore((s) => s.settings);
  const setSettings = useAppStore((s) => s.setSettings);
  return (
    <section className="panel" role="dialog" aria-label="Settings">
      <h2>Settings</h2>
      <fieldset>
        <legend>Graphics preset</legend>
        {GRAPHICS.map((preset) => (
          <label key={preset}>
            <input
              type="radio"
              name="graphics"
              value={preset}
              checked={settings.graphics === preset}
              onChange={() => setSettings({ graphics: preset })}
            />
            {preset === 'auto'
              ? 'Automatic (recommended)'
              : preset[0]!.toUpperCase() + preset.slice(1)}
          </label>
        ))}
      </fieldset>
      <p className="panel__hint">
        Automatic measures your computer while you play and keeps the best
        picture that still runs smoothly. The other choices stay fixed.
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
        const mix = settings.audio ?? DEFAULT_MIX;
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
        All campus sounds are synthesised in the browser (no recordings).
      </p>
      <button onClick={onClose}>Back</button>
    </section>
  );
}
