import { describe, expect, it } from 'vitest';
import { cssColor, skyPicture } from './sky-colors';

describe('clock window sky', () => {
  it('turns linear light into CSS colours', () => {
    expect(cssColor([0, 0.2158605, 1])).toBe('rgb(0 128 255)');
    expect(cssColor([2, -1, 0])).toBe('rgb(255 0 0)');
  });

  it('moves the sun from left to right through the day', () => {
    const [morning, noon, evening] = [480, 740, 1020].map(skyPicture);
    expect(morning!.disc.moon).toBe(false);
    expect(morning!.disc.x).toBeLessThan(noon!.disc.x);
    expect(noon!.disc.x).toBeLessThan(evening!.disc.x);
    expect(noon!.disc.y).toBeGreaterThan(morning!.disc.y);
  });

  it('shows a moon and lit lamps at night', () => {
    for (const minutes of [0, 200, 1300, 1439]) {
      const night = skyPicture(minutes);
      expect(night.disc.moon).toBe(true);
      expect(night.lamps).toBe(1);
      expect(night.disc.x).toBeGreaterThanOrEqual(0);
      expect(night.disc.x).toBeLessThanOrEqual(1);
    }
  });
});
