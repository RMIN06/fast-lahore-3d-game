import type { KeyLine } from '../../ui/keys-parse';

/**
 * The keys of street cricket that do something now; the bar draws them. The
 * menu before a round has its own numbers.
 */
export function streetKeys(
  phase: 'ready' | 'runup' | 'flight' | 'hit' | 'called' | 'round' | 'done',
  /** The bat has been swung at this ball: one try each. */
  swung: boolean,
): readonly KeyLine[] {
  if (phase === 'round' || phase === 'done') return [];
  // The ball is away: only the arrow for the next one can be turned.
  const away = phase === 'hit' || phase === 'called' || swung;
  const aim: KeyLine = [
    'Mouse / A / D',
    away ? 'aim the next ball' : 'turn the arrow',
  ];
  if (away) return [aim];
  return [
    aim,
    ['Left click / Space', 'hit on green'],
    ['Right click', 'soft push on green'],
  ];
}
