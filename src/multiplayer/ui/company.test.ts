import { describe, expect, it } from 'vitest';
import { colourOf } from './colours';
import { doingOf } from './company';

describe('a friend in the list', () => {
  it('has a colour of his own in a room of eight', () => {
    const all = Array.from({ length: 8 }, (_, i) => colourOf(`p${i + 1}`));
    expect(new Set(all).size).toBe(8);
    expect(colourOf('p9')).toBe(colourOf('p1'));
  });
  it('says what he does', () => {
    expect(doingOf({ state: undefined })).toBe('arrives');
    expect(doingOf({ state: 'walk' })).toBe('walks');
    expect(doingOf({ state: 'sedan' })).toBe('drives');
    expect(doingOf({ state: 'sit' })).toBe('sits');
    expect(doingOf({ state: 'sit', along: true })).toBe('rides along');
    expect(doingOf({ state: 'idle', game: 'Chess' })).toBe('plays Chess');
    expect(doingOf({ state: 'walk', game: 'Chess', away: true })).toBe(
      'line lost',
    );
  });
});
