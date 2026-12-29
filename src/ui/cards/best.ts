import { bestOf } from '../../minigames/world/best';
import { bestSoFar } from '../../systems/best-results';

// "Your best" on the card where one chooses: of this game and this way to play it.

/** Games that keep a number of their own (minigames/world/best.ts), and its words. */
const OWN: Record<
  string,
  { key: (mode: string) => string; say: (n: number) => string } | undefined
> = {
  streetcricket: { key: () => 'streetcricket', say: (n) => `${n} runs` },
  bikerepair: {
    key: (mode) => `bikerepair:${mode}`,
    say: (n) => `${n} ${n === 1 ? 'bike' : 'bikes'} in one visit`,
  },
  kites: { key: (mode) => `kites:${mode}`, say: (n) => `${n} points` },
};

export function bestText(game: string, mode: string): string | undefined {
  const own = OWN[game];
  if (!own) return bestSoFar(game, mode)?.text;
  const value = bestOf(own.key(mode));
  return value === undefined ? undefined : own.say(value);
}
