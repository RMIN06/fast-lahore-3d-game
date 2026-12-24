import { Recitation } from '../systems/recitation';
import type { Hold } from '../systems/recitation';
import { useFaithStore } from './faith-store';

// The one player of the game. It lives outside the phone's screen, so the
// recitation goes on when the phone is put away.

let player: Recitation | undefined;

export const recitation = (): Recitation =>
  (player ??= new Recitation(
    () => new Audio(),
    (heard) => useFaithStore.setState({ heard }),
  ));

/** Does nothing while nobody has listened yet. */
export const holdRecitation = (why: Hold, held: boolean) =>
  player?.hold(why, held);
export const recitationVolume = (level: number) => player?.volume(level);
export const stopRecitation = () => player?.stop();
