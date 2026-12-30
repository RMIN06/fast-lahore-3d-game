import type { SaveStorage } from './save';

// A picture of one's own for the student card and the phone. It is cut to the
// frame, made small and kept in this browser alone: it is in no
// message to the room server or to friends. The own figure wears it (own-face.ts).

export const PICTURE_KEY = 'fast-lahore.own-picture.v1';
/** The kinds of files that are taken. */
export const PICTURE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** The kept picture (px): the frame of the card, 172 to 214, fine enough for a face in the game. */
export const PICTURE = { width: 618, height: 768 } as const;
const MOST_BYTES = 25 * 1024 * 1024;
/** A kept picture is far smaller; anything longer was not made here. */
const MOST_TEXT = 600_000;
const KEPT = /^data:image\/(?:jpeg|webp|png);base64,[A-Za-z0-9+/]+=*$/;

export const isPicture = (text: unknown): text is string =>
  typeof text === 'string' && text.length <= MOST_TEXT && KEPT.test(text);

/** Why this file cannot be used, in words for the player. */
export function pictureProblem(file: {
  type: string;
  size: number;
}): string | undefined {
  if (!(PICTURE_TYPES as readonly string[]).includes(file.type))
    return 'Please choose a JPG, PNG or WebP picture.';
  if (file.size > MOST_BYTES) return 'This picture is too large.';
  return undefined;
}

/** The part of a picture that fills the frame; a tall one is cut below, where no face is. */
export function cutFor(
  width: number,
  height: number,
  frame: { width: number; height: number } = PICTURE,
) {
  const w = Math.min(width, (height * frame.width) / frame.height);
  const h = Math.min(height, (width * frame.height) / frame.width);
  return { x: (width - w) / 2, y: (height - h) * 0.25, w, h };
}

/** Reads, cuts and shrinks a file. What was in it besides the picture (place, camera) is gone. */
export async function shrinkPicture(file: Blob): Promise<string> {
  const picture = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = PICTURE.width;
    canvas.height = PICTURE.height;
    const pen = canvas.getContext('2d');
    if (!pen) throw new Error('No canvas');
    const { x, y, w, h } = cutFor(picture.width, picture.height);
    pen.fillStyle = '#cfe6e3';
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(picture, x, y, w, h, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.86);
  } finally {
    picture.close();
  }
}

export function readPicture(storage: SaveStorage): string | undefined {
  try {
    const text = storage.getItem(PICTURE_KEY);
    return isPicture(text) ? text : undefined;
  } catch {
    return undefined;
  }
}
/** False: the browser keeps nothing (private window, full). */
export function keepPicture(storage: SaveStorage, text: string): boolean {
  if (!isPicture(text)) return false;
  try {
    storage.setItem(PICTURE_KEY, text);
    return true;
  } catch {
    return false;
  }
}
export function removePicture(storage: SaveStorage): void {
  try {
    storage.removeItem(PICTURE_KEY);
  } catch {
    // Nothing was kept there either.
  }
}
