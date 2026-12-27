import { useAppStore } from '../state/app-store';
import type { CLOCKS } from '../systems/save';

type Clock = (typeof CLOCKS)[number];
const CLOCK_LABELS: Record<Clock, string> = {
  fast: 'Fast day (24 minutes)',
  lahore: 'Real Lahore time',
};
const CLOCK_NOTES: Record<Clock, string> = {
  fast: 'You begin by day, when students are about. A whole day takes 24 minutes.',
  lahore: 'The hour it is in Lahore now. At night the campus is empty.',
};
/** The fast day first: with it the campus is full of life at any hour. */
const ORDER: readonly Clock[] = ['fast', 'lahore'];

/** Real time in Lahore or a day that passes in 24 minutes. */
export function ClockChoice({ name }: { name: string }) {
  const clock = useAppStore((s) => s.settings.clock ?? 'lahore');
  const setSettings = useAppStore((s) => s.setSettings);
  return (
    <fieldset className="pills">
      <legend>Time on campus</legend>
      {ORDER.map((choice) => (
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
      <small className="clock-note">{CLOCK_NOTES[clock]}</small>
    </fieldset>
  );
}
