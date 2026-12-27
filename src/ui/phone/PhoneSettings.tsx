import { useAppStore } from '../../state/app-store';
import { useChatStore } from '../../state/chat-store';
import { useDuffStore } from '../../state/duff-store';
import { DEFAULT_MIX } from '../../systems/save';
import { ClockChoice } from '../ClockChoice';

/** The few settings one wants while walking; the rest is in the game's menu. */
export function PhoneSettings() {
  const settings = useAppStore((s) => s.settings);
  const setSettings = useAppStore((s) => s.setSettings);
  const setOverlay = useAppStore((s) => s.setOverlay);
  const muted = useChatStore((s) => s.muted);
  const duff = useDuffStore((s) => s.volume);
  const mix = settings.audio ?? DEFAULT_MIX;
  const slider = (
    label: string,
    value: number,
    change: (value: number) => void,
  ) => (
    <label className="phone-setting">
      <span>
        {label} <b>{Math.round(value * 100)}%</b>
      </span>
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round(value * 100)}
        aria-label={label}
        onChange={(e) => change(Number(e.target.value) / 100)}
      />
    </label>
  );
  return (
    <div className="phone-settings">
      {slider('All sound', settings.volume, (volume) =>
        setSettings({ volume }),
      )}
      {slider('Phone and buttons', mix.ui, (ui) =>
        setSettings({ audio: { ...mix, ui } }),
      )}
      {slider('Duff', duff, (volume) =>
        useDuffStore.getState().setVolume(volume),
      )}
      <label className="phone-setting phone-setting--check">
        <input
          type="checkbox"
          checked={!muted}
          onChange={(e) => useChatStore.setState({ muted: !e.target.checked })}
        />
        Show new class messages
      </label>
      <label className="phone-setting phone-setting--check">
        <input
          type="checkbox"
          data-testid="phone-minimap"
          checked={settings.miniMap ?? true}
          onChange={(e) => setSettings({ miniMap: e.target.checked })}
        />
        Mini-map while walking
      </label>
      <ClockChoice name="clock-phone" />
      <button onClick={() => setOverlay('settings')}>
        Picture and all settings
      </button>
    </div>
  );
}
