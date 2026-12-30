import { describe, expect, it } from 'vitest';
import { Arrivals, newsOf, QUIET_MS, STAYS_MS } from './news';
import type { NewsState } from './news';

const ali = { id: 'p2', name: 'Ali', away: false };
const base: NewsState = {
  you: 'p1',
  leader: 'p1',
  peers: [],
  match: undefined,
  mine: false,
  solos: {},
};
const titles = (g: string) => (g === 'chess' ? 'Chess' : undefined);
const news = (was: Partial<NewsState>, is: Partial<NewsState>) =>
  newsOf({ ...base, ...was }, { ...base, ...is }, titles);

describe('the news of friends', () => {
  it('tells who comes, loses the line, comes back and leaves', () => {
    const away = { ...ali, away: true };
    expect(news({}, { peers: [ali] })).toEqual(['Ali is here']);
    expect(news({ peers: [ali] }, { peers: [away] })).toEqual([
      'Ali lost the line',
    ]);
    expect(news({ peers: [away] }, { peers: [ali] })).toEqual(['Ali is back']);
    expect(news({ peers: [ali] }, {})).toEqual(['Ali has left']);
    expect(news({ peers: [ali] }, { peers: [ali] })).toEqual([]);
  });
  it('tells who leads now and who plays what', () => {
    const peers = [ali];
    expect(news({ peers, leader: 'p2' }, { peers })).toEqual([
      'You lead the room now',
    ]);
    expect(news({ peers }, { peers, solos: { p2: 'chess' } })).toEqual([
      'Ali plays Chess',
    ]);
    // A game that this page does not know has no name here.
    expect(news({ peers }, { peers, solos: { p2: 'newgame' } })).toEqual([]);
    const match = { id: 4, game: 'chess' };
    expect(news({ peers }, { peers, match })).toEqual([
      'Your friends play Chess',
    ]);
    expect(news({ peers }, { peers, match, mine: true })).toEqual([]);
  });
  it('tells a new place only when somebody stays, and not too often', () => {
    const a = new Arrivals();
    const at = (place: string, now: number) => a.look('p2', 'Ali', place, now);
    expect(at('Cafe', 0)).toBeUndefined();
    expect(at('Road', 1000)).toBeUndefined();
    expect(at('Library', 2000)).toBeUndefined();
    expect(at('Library', 2000 + STAYS_MS)).toBe('Ali: Library');
    expect(at('Cafe', 20_000)).toBeUndefined();
    expect(at('Cafe', 20_000 + STAYS_MS)).toBeUndefined();
    expect(at('Cafe', 2000 + STAYS_MS + QUIET_MS)).toBe('Ali: Cafe');
  });
});
