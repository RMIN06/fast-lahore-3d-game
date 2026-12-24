// Lets the rest of the game quieten the phone's music without knowing how it
// is played. No Web Audio in here, so anybody may import it.
//
//   const release = holdMusic('quran');   // silent, goes on where it was
//   release();
//   const louder = duckMusic('dialogue'); // soft while somebody talks
//   louder();
//   stopMusic();                          // off, the player starts it again

const holds = new Map<string, number>(),
  ducks = new Map<string, number>();
const listeners = new Set<() => void>(),
  stops = new Set<() => void>();
export const DUCKED = 0.22;

function take(list: Map<string, number>, reason: string): () => void {
  list.set(reason, (list.get(reason) ?? 0) + 1);
  for (const l of listeners) l();
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    const left = (list.get(reason) ?? 1) - 1;
    if (left > 0) list.set(reason, left);
    else list.delete(reason);
    for (const l of listeners) l();
  };
}
/** Silent until the returned function is called; it goes on where it stopped. */
export const holdMusic = (reason: string) => take(holds, reason);
/** Soft until the returned function is called. */
export const duckMusic = (reason: string) => take(ducks, reason);
/** Off, as if the player had pressed stop. */
export const stopMusic = (): void => stops.forEach((s) => s());

/** Why it is silent now, if it is. */
export const heldBy = (): string | undefined => [...holds.keys()][0];
/** 0 held, 0.22 ducked, 1 free. */
export const musicLevel = (): number =>
  holds.size ? 0 : ducks.size ? DUCKED : 1;
export function onMusicLevel(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export function onStopMusic(listener: () => void): () => void {
  stops.add(listener);
  return () => void stops.delete(listener);
}
