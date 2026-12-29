// Where the talk stands during a game: it asks what is free, in every game and at
// every size of the window. Without the page, so that it can be tested.

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface Size {
  width: number;
  height: number;
}
export interface Spot {
  left: number;
  top: number;
  width: number;
}

/** Air round the talk (px). */
export const AIR = 7;
/** To the edge of the window (px). */
export const EDGE = 10;
/** The middle of the picture, as shares of the window: there one looks at the game. */
const PLAY = { left: 0.24, top: 0.14, right: 0.76, bottom: 0.82 };
/** What it costs to stand wholly in there; the whole diagonal of the window away costs 1. */
const IN_PLAY = 2;

const shared = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
const boxOf = (x: number, y: number, size: Size): Box => ({
  left: x,
  top: y,
  right: x + size.width,
  bottom: y + size.height,
});
const within = (box: Box, screen: Size): boolean =>
  box.left >= 0 &&
  box.top >= 0 &&
  box.right <= screen.width &&
  box.bottom <= screen.height;

/** Nothing lies there and it is whole on the screen. */
export const isFreePlace = (
  spot: Pick<Spot, 'left' | 'top'>,
  size: Size,
  taken: readonly Box[],
  screen: Size,
): boolean => {
  const box = boxOf(spot.left, spot.top, size);
  return within(box, screen) && taken.every((t) => shared(box, t) === 0);
};

/**
 * The best place for the talk: its own (`home`, under the row of the friends) when
 * that is free, otherwise the nearest one beside something else, rather at the edge
 * than in the middle. `sizes`: the same words in a narrow and in a wide form.
 */
export function freePlace(
  home: Pick<Spot, 'left' | 'top'>,
  sizes: readonly Size[],
  taken: readonly Box[],
  screen: Size,
): Spot {
  const first = sizes[0]!;
  if (isFreePlace(home, first, taken, screen))
    return { ...home, width: first.width };
  const play: Box = {
    left: PLAY.left * screen.width,
    top: PLAY.top * screen.height,
    right: PLAY.right * screen.width,
    bottom: PLAY.bottom * screen.height,
  };
  const far = Math.hypot(screen.width, screen.height);
  let best: Spot = { ...home, width: first.width },
    least = Infinity;
  for (const size of sizes) {
    const lastX = Math.max(0, screen.width - EDGE - size.width),
      lastY = Math.max(0, screen.height - EDGE - size.height);
    const xs = [home.left, EDGE, lastX],
      ys = [home.top, EDGE, lastY];
    for (const t of taken) {
      xs.push(t.right + AIR, t.left - AIR - size.width);
      ys.push(t.bottom + AIR, t.top - AIR - size.height);
    }
    const area = size.width * size.height;
    for (const x of xs)
      for (const y of ys) {
        const box = boxOf(x, y, size);
        if (!within(box, screen)) continue;
        const on = taken.reduce((sum, t) => sum + shared(box, t), 0);
        const cost =
          // Never on something while any place is free; else on as little as possible.
          (on > 0 ? 1000 + on : 0) +
          (IN_PLAY * shared(box, play)) / area +
          Math.hypot(x - home.left, y - home.top) / far;
        if (cost < least) {
          least = cost;
          best = { left: x, top: y, width: size.width };
        }
      }
  }
  return best;
}
