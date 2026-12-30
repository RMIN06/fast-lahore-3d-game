import { makeFace } from '../realism/own-face';
import type { OwnFace } from '../realism/own-face';
import type { PersonId } from '../realism/people';
import { usePictureStore } from '../state/picture-store';
import { pixelsOf } from '../systems/look-from-picture';
import type { Pixels } from '../systems/look-from-picture';
import { findMarks } from '../systems/own-face';
import type { Marks } from '../systems/own-face';

// Whoever is the player on this screen wears the face of the player's own picture. The
// picture is opened once, and each body gets its sheet once, however many places show it.

/** The kept picture opened, and where the face is in it. */
interface Opened {
  picture: string;
  pixels: Pixels;
  found: Marks | undefined;
}
let opened: Promise<Opened> | undefined, whose: string | undefined;
export function openPicture(picture: string): Promise<Opened> {
  if (whose !== picture || !opened) {
    whose = picture;
    opened = pixelsOf(picture).then((pixels) => ({
      picture,
      pixels,
      found: findMarks(pixels),
    }));
  }
  return opened;
}

/** Sheets that are made, with what they were made from. The newest few are enough. */
const made: { key: string; face: OwnFace | undefined }[] = [];
const MOST = 4;

async function faceFor(person: PersonId, tone: string) {
  const { picture, marks, faceOn } = usePictureStore.getState();
  if (!picture || !faceOn) return undefined;
  const { pixels, found } = await openPicture(picture);
  const at = marks ?? found;
  if (!at) return undefined;
  const key = [
    person,
    tone,
    picture.length,
    picture.slice(-60),
    JSON.stringify(at),
  ].join();
  const there = made.find((m) => m.key === key);
  if (there) return there.face;
  const face = makeFace(person, pixels, at, tone);
  made.push({ key, face });
  while (made.length > MOST) made.shift()!.face?.sheet.dispose();
  return face;
}

/** Puts the own face on this figure and follows every change of the picture, until the answer is called. */
export function wearOwnFace(
  figure: { face(own: OwnFace | undefined): void },
  person: PersonId,
  tone: string,
): () => void {
  let live = true,
    turn = 0;
  const put = () => {
    const mine = (turn += 1);
    faceFor(person, tone).then(
      (face) => live && mine === turn && figure.face(face),
      () => undefined, // a picture that cannot be opened: the figure keeps its own face
    );
  };
  if (usePictureStore.getState().picture) put();
  const stop = usePictureStore.subscribe((now, before) => {
    if (
      now.picture !== before.picture ||
      now.marks !== before.marks ||
      now.faceOn !== before.faceOn
    )
      put();
  });
  return () => {
    live = false;
    stop();
  };
}
