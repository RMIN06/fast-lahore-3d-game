import { describe, expect, it } from 'vitest';
import type { MiniGameId } from '../../minigames/schema';
import { ground, placeBeside } from './beside';

const GAMES: MiniGameId[] = [
  'futsal',
  'cricket',
  'basketball',
  'badminton',
  'tabletennis',
  'chess',
  'carrom',
  'armwrestling',
  'streetcricket',
  'kites',
];

describe.each(GAMES)('%s', (id) => {
  const g = ground(id)!;
  it('the middle is the ground, and every place is beside it', () => {
    expect(g.on(g.middle)).toBe(true);
    // A room has eight friends at most, two of them play.
    expect(g.places.length).toBeGreaterThanOrEqual(6);
    for (const { position } of g.places) expect(g.on(position)).toBe(false);
  });
  it('nobody stands in another', () => {
    for (const a of g.places)
      for (const b of g.places)
        if (a !== b)
          expect(
            Math.hypot(
              a.position[0] - b.position[0],
              a.position[2] - b.position[2],
            ),
          ).toBeGreaterThan(0.6);
    const first = placeBeside(g, 0)!;
    expect(placeBeside(g, 1)).not.toBe(first);
    // Somebody is there already.
    expect(placeBeside(g, 0, [first.position])).not.toBe(first);
  });
});

it('games without a ground of their own keep nobody away', () => {
  expect(ground('photohunt')).toBeUndefined();
  expect(ground('quiz')).toBeUndefined();
});
