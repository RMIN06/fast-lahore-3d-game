import type { KeyLine } from '../../../ui/keys-parse';
import type { Cables, Fuses } from './jobs';

/** What E does at the place where the hand is (`picked`, -1: at nothing). */
function atBox(
  c: Cables | undefined,
  f: Fuses | undefined,
  picked: number,
): string | undefined {
  if (c?.hand !== undefined) return picked < 0 ? 'let it drop' : 'put it in';
  if (picked < 0) return undefined;
  if (c) return 'take the cable';
  if (!f) return undefined;
  if (picked === f.holders.length)
    return f.hand === 'burnt'
      ? 'throw it away'
      : !f.hand && f.tray > 0 && f.holders.includes('empty')
        ? 'take a new fuse'
        : undefined;
  const there = f.holders[picked];
  if (!f.hand) return there === 'burnt' ? 'pull it out' : undefined;
  return f.hand === 'new' && there === 'empty' ? 'put it in' : undefined;
}

/** The keys of "Campus after dark" that do something now; the bar draws them. */
export function nightKeys(now: {
  hands: 'none' | 'walk' | 'work' | 'lever' | 'cord' | 'empty';
  /** The story leads: one can only look, or work with the hands. */
  cinema: boolean;
  /** A box stands within reach. */
  near: boolean;
  cables?: Cables | undefined;
  fuses?: Fuses | undefined;
  picked: number;
  /** The lever or the cord waits for a pull. */
  pulls: boolean;
  /** The cord is right out. */
  out: boolean;
}): readonly KeyLine[] {
  const { hands, cables: c, fuses: f } = now;
  if (hands === 'work') {
    if ((c ?? f)?.done) return [];
    const does = atBox(c, f, now.picked);
    return [
      ...(does ? [['E', does] as const] : []),
      ['Mouse', 'move your hand'],
      ['A / D', 'to the next thing'],
    ];
  }
  if (hands === 'lever')
    return now.pulls ? [['Hold E', 'pull the lever down']] : [];
  if (hands === 'cord') {
    if (!now.pulls) return [];
    return now.out
      ? [['Let go of E', 'and pull again']]
      : [['Hold E', 'pull the cord out']];
  }
  if (now.cinema) return [];
  return [
    ...(now.near ? [['E', 'open the box'] as const] : []),
    ['WASD', 'walk'],
    ['Shift', 'run'],
    ['Mouse', 'look round'],
  ];
}
