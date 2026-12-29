import {
  confidenceAfter,
  MOST_NOTICES,
  useConductStore,
} from '../../state/conduct-store';
import { FULL, LOW, useHealthStore } from '../../state/health-store';
import { Count } from './CountUp';
import { MeterMark } from './signs';
import type { MeterSign } from './signs';
import { useHudStore } from './store';
import { useHere } from './use-here';
import { useLateRise } from './use-late';

// The three values of the player, top left: health (rose, a heart), stamina
// (turquoise, a flash), confidence (marigold, the flower). Thin bars. A bar is there
// while it is not full or has just changed, and when everything is called back.

function Meter({
  sign,
  name,
  value,
  here,
  row,
  state,
  unit,
  testId,
  extra,
  className = '',
}: {
  sign: MeterSign;
  name: string;
  /** 0..100 */
  value: number;
  here: boolean;
  row: number;
  state: 'good' | 'low' | 'bad';
  unit?: string;
  testId: string;
  extra?: Record<string, string | number | undefined>;
  className?: string;
}) {
  const part = Math.max(0, Math.min(1, value / 100));
  return (
    <div
      className={`meter is-${sign} comes${here ? ' is-here' : ''} ${className}`}
      role="meter"
      aria-label={name}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      aria-hidden={!here}
      data-testid={testId}
      data-state={state}
      data-full={value >= 100 || undefined}
      style={{ ['--row' as string]: row }}
      {...extra}
    >
      <MeterMark sign={sign} />
      <span className="meter__bar">
        <i className="meter__was" style={{ transform: `scaleX(${part})` }} />
        <i className="meter__left" style={{ transform: `scaleX(${part})` }} />
      </span>
      <Count value={value} unit={unit} className="meter__n" />
      <span className="gone">{name}</span>
    </div>
  );
}

export function Meters() {
  const health = useHealthStore((s) =>
    Math.round((Math.ceil(s.health) / FULL) * 100),
  );
  const stamina = useHudStore((s) => Math.round(s.stamina * 100));
  const notices = useConductStore((s) => s.notices);
  const wasted = useConductStore((s) => s.wasted);
  // Until the stamp hits the letter, the bar shows what it was.
  const confidence = confidenceAfter(useLateRise(notices));

  const healthHere = useHere(health, { held: health < 100 });
  const staminaHere = useHere(stamina, { held: stamina < 100 });
  const confidenceHere = useHere(confidence, { held: confidence < 100 });
  // Those that are there stand together at the top.
  const rows = [healthHere, staminaHere, confidenceHere];
  const row = (i: number) => rows.slice(0, i).filter(Boolean).length;
  const low = (LOW / FULL) * 100;
  return (
    <div
      className="hud-meters"
      data-rows={wasted ? 0 : rows.filter(Boolean).length}
    >
      <Meter
        sign="health"
        name="Health"
        value={health}
        here={healthHere && !wasted}
        row={row(0)}
        state={health <= low ? 'bad' : health <= 55 ? 'low' : 'good'}
        testId="health"
        className="health"
      />
      <Meter
        sign="stamina"
        name="Stamina"
        value={stamina}
        here={staminaHere && !wasted}
        row={row(1)}
        state={stamina <= 20 ? 'bad' : stamina <= 45 ? 'low' : 'good'}
        testId="stamina"
      />
      <Meter
        sign="confidence"
        name="Confidence"
        value={confidence}
        here={confidenceHere && !wasted}
        row={row(2)}
        state={
          confidence <= 100 / MOST_NOTICES + 1
            ? 'bad'
            : confidence < 100
              ? 'low'
              : 'good'
        }
        unit=" %"
        testId="confidence"
        className="conduct"
        extra={{ 'data-notices': notices }}
      />
    </div>
  );
}
