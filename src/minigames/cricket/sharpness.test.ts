import { describe, expect, it } from 'vitest';
import { matchScale } from './sharpness';

describe('pixels of a cricket match', () => {
  it('draws a little less on a full 1080p screen, never under 0.85', () => {
    expect(matchScale(1, 1920, 1080)).toBeCloseTo(0.85, 2);
    expect(matchScale(1, 2560, 1440)).toBe(0.85);
  });
  it('leaves smaller windows and lower levels as they are', () => {
    expect(matchScale(1, 1536, 864)).toBe(1);
    expect(matchScale(0.75, 1920, 1080)).toBe(0.75);
  });
});
