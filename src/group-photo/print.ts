import { fileName } from '../systems/photos';
import type { Photo } from '../systems/photos';
import { cleanLine } from '../systems/photo-choices';
import type { Frame, PhotoChoices } from '../systems/photo-choices';
import { develop } from './develop';

// The picture as a print on card, with the place, the date and a line of the
// player's own under it.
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

const CARD: Record<
  Exclude<Frame, 'none'>,
  { card: string; ink: string; pale: string; edge: string }
> = {
  plain: {
    card: '#fcfaf4',
    ink: '#1d2446',
    pale: '#4c5472',
    edge: 'rgba(30,36,70,.16)',
  },
  // The blue of the campus signs with the turquoise of the tiles.
  blue: { card: '#1b2a6b', ink: '#ffffff', pale: '#c9d6f5', edge: '#5cc9cf' },
};

export type PrintChoices = Pick<
  PhotoChoices,
  'look' | 'frame' | 'line' | 'date'
>;

export async function printOf(
  photo: Photo,
  { look, frame, line: words, date }: PrintChoices,
): Promise<Blob> {
  const picture = await createImageBitmap(photo.picture);
  const { width: w, height: h } = picture;
  const line = cleanLine(words).trim();
  const bare = frame === 'none';
  const edge = bare ? 0 : Math.round(w * EDGE),
    foot = bare ? 0 : Math.round(w * (line ? FOOT * 1.25 : FOOT));
  const card = document.createElement('canvas');
  card.width = w + edge * 2;
  card.height = h + edge + foot;
  const pen = card.getContext('2d', { willReadFrequently: true });
  if (!pen) return photo.picture;
  const { card: paper, ink, pale, edge: rim } = CARD[bare ? 'plain' : frame];
  pen.fillStyle = paper;
  pen.fillRect(0, 0, card.width, card.height);
  pen.drawImage(picture, edge, edge);
  picture.close();
  if (look !== 'natural') {
    const image = pen.getImageData(edge, edge, w, h);
    develop(image.data, w, h, look);
    pen.putImageData(image, edge, edge);
  }
  pen.textBaseline = 'middle';
  const write = (
    text: string,
    size: number,
    weight: number,
    color: string,
    side: 'left' | 'right',
    y: number,
    room: number,
  ) => {
    pen.font = `${weight} ${Math.round(w * size)}px ${LETTERS}`;
    pen.fillStyle = color;
    pen.textAlign = side;
    const gap = bare ? w * 0.025 : 0;
    pen.fillText(
      text,
      side === 'left' ? edge + gap : edge + w - gap,
      y,
      w * room,
    );
  };
  if (bare) {
    // Without a card only what was asked for, on a soft shadow at the bottom.
    if (line || date) {
      const shade = pen.createLinearGradient(0, h * 0.86, 0, h);
      shade.addColorStop(0, 'rgba(8,12,34,0)');
      shade.addColorStop(1, 'rgba(8,12,34,.72)');
      pen.fillStyle = shade;
      pen.fillRect(0, h * 0.86, w, h * 0.14);
    }
    const y = h * 0.955;
    if (line) write(line, 0.032, 600, '#ffffff', 'left', y, 0.55);
    if (date)
      write(dateLine(photo.at), 0.022, 400, '#e8ecf8', 'right', y, 0.38);
  } else {
    pen.strokeStyle = rim;
    pen.lineWidth = Math.max(1, w / (frame === 'blue' ? 300 : 900));
    pen.strokeRect(edge, edge, w, h);
    const place = `${photo.place}, FAST Lahore`;
    const top = edge + h;
    if (line) {
      write(line, 0.036, 600, ink, 'left', top + foot * 0.36, 1);
      write(place, 0.024, 400, pale, 'left', top + foot * 0.73, 0.55);
      if (date)
        write(
          dateLine(photo.at),
          0.024,
          400,
          pale,
          'right',
          top + foot * 0.73,
          0.42,
        );
    } else {
      const y = top + foot * 0.52;
      write(place, 0.034, 600, ink, 'left', y, 0.55);
      if (date) write(dateLine(photo.at), 0.024, 400, pale, 'right', y, 0.42);
    }
  }
  // Not `toBlob`: it waits for idle moments, and the game has none.
  const [, code = ''] = card.toDataURL('image/jpeg', 0.92).split(',');
  const bytes = Uint8Array.from(atob(code), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: 'image/jpeg' });
}
