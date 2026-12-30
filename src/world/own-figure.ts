import { freeFace, makeFace } from '../realism/own-face';
import type { OwnFace } from '../realism/own-face';
import { loadPerson } from '../realism/people';
import type { PersonId } from '../realism/people';
import { usePictureStore } from '../state/picture-store';
import { pixelsOf } from '../systems/look-from-picture';
import type { Pixels } from '../systems/look-from-picture';
import type { Found } from '../systems/own-head';

// Whoever is the player on this screen wears the face of the player's own picture. The
// picture is opened once, and each body gets its sheet once, however many places show it.

let opened: Promise<Pixels> | undefined, whose: string | undefined;
/** The kept picture opened. */
export function openPicture(picture: string): Promise<Pixels> {
  if (whose !== picture || !opened) {
    whose = picture;
    opened = pixelsOf(picture);
  }
  return opened;
}

let looked: Promise<Found | undefined> | undefined, inWhat: string | undefined;
/**
 * Face and hair in the kept picture. The finder is downloaded only for a picture it
 * has not seen; nothing: no face in it. It fails when the finder cannot be loaded, and
 * may then be asked again.
 */
export function faceIn(picture: string): Promise<Found | undefined> {
  const { found } = usePictureStore.getState();
  if (found) return Promise.resolve(found);
  if (inWhat !== picture || !looked) {
    inWhat = picture;
    looked = (async () => {
      const image = new Image();
      image.src = picture;
      const [{ findPoints }] = await Promise.all([
        import('./face-finder'),
        image.decode(),
      ]);
      const seen = await findPoints(image);
      const store = usePictureStore.getState();
      if (seen && store.picture === picture) store.mark(seen);
      return seen;
    })();
    looked.catch(() => (inWhat = undefined));
  }
  return looked;
}

/** Heads that are made, with what they were made from. The newest few are enough. */
const made: { key: string; face: OwnFace | undefined }[] = [];
const MOST = 4;

async function faceFor(person: PersonId, tone: string) {
  const { picture, faceOn } = usePictureStore.getState();
  if (!picture || !faceOn) return undefined;
  const found = await faceIn(picture);
  if (!found) return undefined;
  const [pixels, bodies, body] = await Promise.all([
    openPicture(picture),
    import('../realism/face-points.json'),
    loadPerson(person),
  ]);
  const key = [person, tone, picture.length, picture.slice(-60)].join();
  const there = made.find((m) => m.key === key);
  if (there) return there.face;
  const face = makeFace(person, bodies.default, body, pixels, found, tone);
  made.push({ key, face });
  while (made.length > MOST) freeFace(made.shift()!.face);
  return face;
}

/** How many figures wear it now, for the tests. */
export const faces = { worn: 0, hair: false };

/** Puts the own face on this figure and follows every change of the picture, until the answer is called. */
export function wearOwnFace(
  figure: { face(own: OwnFace | undefined): void },
  person: PersonId,
  tone: string,
): () => void {
  let live = true,
    turn = 0,
    worn = false;
  const count = (now: boolean) => {
    faces.worn += Number(now) - Number(worn);
    worn = now;
  };
  const put = () => {
    const mine = (turn += 1);
    faceFor(person, tone).then(
      (face) => {
        if (!live || mine !== turn) return;
        figure.face(face);
        count(!!face);
        faces.hair = !!face?.hair;
      },
      () => undefined, // a picture that cannot be opened: the figure keeps its own face
    );
  };
  if (usePictureStore.getState().picture) put();
  const stop = usePictureStore.subscribe((now, before) => {
    if (now.picture !== before.picture || now.faceOn !== before.faceOn) put();
  });
  return () => {
    live = false;
    count(false);
    stop();
  };
}
