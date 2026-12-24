import { actClock } from './acts-store';

// Salams that were said aloud, for the movement that goes with them. The voices
// tell it here with one line, for example in src/game/Greetings.tsx:
//   useEffect(() => onGreeting(heardGreeting), []);

/** The part of a greeting (src/systems/greetings.ts of the voices) that is needed. */
export interface HeardGreeting {
  /** Id of an NPC, or `player`. */
  speaker: string;
  listener: string;
}

/** Who greets whom, and since when on the clock of the acts, by NPC id. */
export const greetedAt = new Map<string, { with: string; at: number }>();

export function heardGreeting({ speaker, listener }: HeardGreeting): void {
  const at = Math.round(actClock.now * 1000) / 1000;
  if (speaker !== 'player') greetedAt.set(speaker, { with: listener, at });
  if (listener !== 'player') greetedAt.set(listener, { with: speaker, at });
}

/** Two people greet once and then not again for this long (s). */
const ONCE_IN = 180;
const met = new Map<string, number>();
export const pairOf = (a: string, b: string): string =>
  a < b ? `${a}|${b}` : `${b}|${a}`;

/** Greeted a while ago? Not when it is just now: both are asked in the same moment. */
export function metBefore(a: string, b: string, clock: number): boolean {
  const at = met.get(pairOf(a, b));
  return at !== undefined && at < clock && clock - at < ONCE_IN;
}
export function haveMet(a: string, b: string, clock: number): void {
  if (met.size > 300)
    for (const [pair, at] of met) if (clock - at > ONCE_IN) met.delete(pair);
  met.set(pairOf(a, b), clock);
}
/** Tests only. */
export const forgetGreetings = (): void => {
  met.clear();
  greetedAt.clear();
};
