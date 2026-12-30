import { makeFace } from '../realism/own-face';
import type { OwnFace } from '../realism/own-face';
import type { PersonId } from '../realism/people';
import { usePictureStore } from '../state/picture-store';
import { pixelsOf } from '../systems/look-from-picture';
import type { Pixels } from '../systems/look-from-picture';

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

let looked: Promise<number[] | undefined> | undefined,
  inWhat: string | undefined;
/**
 * Where the face is in the kept picture. The finder is downloaded only for a picture it
 * has not seen; nothing: no face in it. It fails when the finder cannot be loaded, and
 * may then be asked again.
 */
export function facePoints(picture: string): Promise<number[] | undefined> {
  const { points } = usePictureStore.getState();
  if (points) return Promise.resolve(points);
  if (inWhat !== picture || !looked) {
    inWhat = picture;
    looked = (async () => {
      const image = new Image();
      image.src = picture;
      const [{ findPoints }] = await Promise.all([
        import('./face-finder'),
        image.decode(),
      ]);
      const found = await findPoints(image);
      const store = usePictureStore.getState();
      if (found && store.picture === picture) store.mark(found);
      return found;
    })();
    looked.catch(() => (inWhat = undefined));
  }
  return looked;
}

/** Sheets that are made, with what they were made from. The newest few are enough. */
const made: { key: string; face: OwnFace | undefined }[] = [];
const MOST = 4;

async function faceFor(person: PersonId, tone: string) {
  const { picture, faceOn } = usePictureStore.getState();
  if (!picture || !faceOn) return undefined;
  const points = await facePoints(picture);
  if (!points) return undefined;
  const [pixels, bodies] = await Promise.all([
    openPicture(picture),
    import('../realism/face-points.json'),
  ]);
  const key = [person, tone, picture.length, picture.slice(-60)].join();
  const there = made.find((m) => m.key === key);
  if (there) return there.face;
  const face = makeFace(person, bodies.default, pixels, points, tone);
  made.push({ key, face });
  while (made.length > MOST) made.shift()!.face?.sheet.dispose();
  return face;
}

/** How many figures wear it now, for the tests. */
export const faces = { worn: 0 };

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
