import { fileUrl } from '../world/packed';
import sheet from './cards.json';
import type { Cut } from './kit';

// The cut-outs of the film as pictures (public/intro, made by src/dev/opening).

type Part = {
  file: string;
  at: readonly [number, number];
  size: readonly [number, number];
};
const SHEET = sheet as unknown as Readonly<
  Record<CardId, Part & { mouth?: Part }>
>;
export type CardId = keyof typeof sheet;
export const CARD_IDS = Object.keys(sheet) as CardId[];

const picture = async (file: string): Promise<ImageBitmap> => {
  const answer = await fetch(fileUrl(file));
  if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
  return createImageBitmap(await answer.blob());
};
/** One card; the caller closes its pictures. */
export async function loadCut(id: CardId): Promise<Cut> {
  const { file, at, size, mouth } = SHEET[id];
  const [image, open] = await Promise.all([
    picture(file),
    mouth && picture(mouth.file),
  ]);
  return {
    image,
    at,
    size,
    ...(mouth && open
      ? { mouth: { image: open, at: mouth.at, size: mouth.size } }
      : {}),
  };
}
export function closeCut(c: Cut): void {
  for (const i of [c.image, c.mouth?.image]) if (i && 'close' in i) i.close();
}
