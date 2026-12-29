import { useAppStore } from '../../state/app-store';
import type { TileId } from './tiles';

// Three tiles of the pause menu show pictures that ship for the start cards anyway.

const CARDS: Partial<Record<TileId, string>> = {
  games: 'attendance',
  friends: 'farewell',
  photos: 'mystery',
};

export const cardFor = (id: TileId, woman: boolean): string | undefined => {
  const name = id === 'friends' && woman ? 'farewell-women' : CARDS[id];
  return name && `/games/cards/${name}.webp`;
};

const kept: HTMLImageElement[] = [];
/** They are fetched while one walks, so that the menu opens with them. */
export function warmTiles() {
  if (kept.length) return;
  const woman = useAppStore.getState().profile?.avatar.body === 'female';
  for (const id of Object.keys(CARDS) as TileId[]) {
    const picture = new Image();
    picture.src = cardFor(id, woman)!;
    kept.push(picture);
  }
}
