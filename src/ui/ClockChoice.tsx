import { useAppStore } from '../state/app-store';
import { CLOCKS } from '../systems/save';

const CLOCK_LABELS: Record<(typeof CLOCKS)[number], string> = {
  lahore: 'Real Lahore time',
  fast: 'Fast day (24 minutes)',
};

/** Real time in Lahore or a day that passes in 24 minutes. */
export function ClockChoice({ name }: { name: string }) {
  const clock = useAppStore((s) => s.settings.clock ?? 'lahore');
  const setSettings = useAppStore((s) => s.setSettings);
  return (
    <fieldset className="pills">
      <legend>Time on campus</legend>
      {CLOCKS.map((choice) => (
        <label key={choice}>
          <input
            type="radio"
            name={name}
            value={choice}
            checked={clock === choice}
            onChange={() => setSettings({ clock: choice })}
          />
          {CLOCK_LABELS[choice]}
        </label>
      ))}
    </fieldset>
  );
}
