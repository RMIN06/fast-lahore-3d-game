import { describe, expect, it } from 'vitest';
import { MINIGAME_IDS } from '../minigames/schema';
import { GAME_THEMES } from './game-themes';

const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [
    number,
    number,
    number,
  ];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [light(a), light(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

describe('themes of the small games', () => {
  it.each(MINIGAME_IDS)('%s can be read', (id) => {
    const t = GAME_THEMES[id];
    expect(contrast(t.ink, t.ground), 'words').toBeGreaterThan(4.5);
    expect(contrast(t.letter, t.cap), 'keycap').toBeGreaterThan(4.5);
    expect(contrast(t.pressed, t.accent), 'pressed key').toBeGreaterThan(4.5);
    // "hold" is written in the bright colour.
    expect(contrast(t.accent, t.ground), 'accent').toBeGreaterThan(4.5);
  });
});
