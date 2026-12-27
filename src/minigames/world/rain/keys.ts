import type { KeyLine } from '../../../ui/keys-parse';
import type { Dash, Storm } from './rules';

/** The keys of "Rain dash" that do something now; the bar draws them. */
export function rainKeys(
  d: Pick<Dash, 'over' | 'toTurn' | 'down' | 'sheltered'>,
  s: Pick<Storm, 'warned' | 'gustLeft' | 'burst'>,
  tight: boolean,
): readonly KeyLine[] {
  // On the ground nothing helps but waiting.
  if (d.down > 0) return [];
  const jump: KeyLine = ['Space', 'jump over water'];
  // Under a roof it comes back by itself: E is only quicker.
  if (d.over && d.sheltered)
    return [
      ['WASD', 'walk'],
      ['Shift', 'run'],
      ['E', `back sooner: ${d.toTurn} ×`],
      jump,
    ];
  if (d.over)
    return [
      ['E', `umbrella back: ${d.toTurn} ×`],
      ['WASD', 'walk'],
      ['Shift', 'run'],
      jump,
    ];
  const gust = s.warned || s.gustLeft > 0;
  if (tight)
    return [
      ['Let go', gust ? 'after the gust' : 'and run on'],
      ['WASD', 'small steps'],
      jump,
    ];
  const hold: KeyLine = [
    'Hold left mouse',
    gust ? 'now: umbrella tight!' : 'umbrella tight',
  ];
  const go: KeyLine[] = [
    ['WASD', s.burst > 0 ? 'to a blue ring' : 'walk'],
    ['Shift', 'run'],
  ];
  return gust ? [hold, ...go, jump] : [...go, hold, jump];
}
