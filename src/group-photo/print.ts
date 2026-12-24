import { fileName } from '../systems/photos';
import type { Photo } from '../systems/photos';

// The picture as a print on white card, with the place and the date under it.
// It is made here in the browser; nothing is sent anywhere.

const EDGE = 0.035,
  FOOT = 0.13;
const LETTERS = 'Bahnschrift, "Arial Narrow", "Segoe UI", sans-serif';

/** "Thursday, 24 December 2026": the real day the picture was taken. */
export const dateLine = (at: number): string =>
  new Date(at).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

export const printName = (photo: Pick<Photo, 'place' | 'clock'>): string =>
  fileName(photo).replace(/^campus-/, 'group-photo-');

export async function printOf(photo: Photo): Promise<Blob> {
  const picture = await createImageBitmap(photo.picture);
  const { width: w, height: h } = picture;
  const edge = Math.round(w * EDGE),
    foot = Math.round(w * FOOT);
  const card = document.createElement('canvas');
  card.width = w + edge * 2;
  card.height = h + edge + foot;
  const pen = card.getContext('2d');
  if (!pen) return photo.picture;
  pen.fillStyle = '#fcfaf4';
  pen.fillRect(0, 0, card.width, card.height);
  pen.drawImage(picture, edge, edge);
  picture.close();
  pen.strokeStyle = 'rgba(30,36,70,.16)';
  pen.lineWidth = Math.max(1, w / 900);
  pen.strokeRect(edge, edge, w, h);
  pen.textBaseline = 'middle';
  pen.fillStyle = '#1d2446';
  const line = edge + h + foot * 0.52;
  pen.font = `600 ${Math.round(w * 0.034)}px ${LETTERS}`;
  pen.textAlign = 'left';
  pen.fillText(`${photo.place}, FAST Lahore`, edge, line, w * 0.55);
  pen.font = `400 ${Math.round(w * 0.024)}px ${LETTERS}`;
  pen.fillStyle = '#4c5472';
  pen.textAlign = 'right';
  pen.fillText(dateLine(photo.at), edge + w, line, w * 0.42);
  return new Promise((done) =>
    card.toBlob((b) => done(b ?? photo.picture), 'image/jpeg', 0.92),
  );
}
