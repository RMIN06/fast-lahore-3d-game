import type { KeyLine } from '../../../ui/keys-parse';

/** The keys of "Lost in the fog" that do something now; the bar draws them. */
export function fogKeys(now: {
  /** Somebody stands close enough to be asked. */
  near: boolean;
  /** Breath for the next shout. */
  ready: boolean;
  /** Between two rounds. */
  pause: boolean;
  captions: boolean;
  /** The film of the beginning. */
  film?: boolean;
}): readonly KeyLine[] {
  if (now.film) return [['E', 'skip']];
  const words: KeyLine = [
    '1',
    now.captions ? 'captions off' : 'show the calls',
  ];
  const go: KeyLine[] = [
    ['Mouse', 'turn to his voice'],
    ['WASD', 'walk'],
    ['Shift', 'run'],
  ];
  if (now.pause) return [...go, words];
  return [
    ...(now.near ? [['E', 'ask: "Zain?"'] as const] : []),
    ...(now.ready ? [['Click', 'shout for Zain'] as const] : []),
    ...go,
    words,
  ];
}
