import { expect, it } from 'vitest';
import { grainData } from './grain';

it('changes neither colour nor slope of a surface on the whole', () => {
  const data = grainData();
  for (const channel of [0, 1, 2]) {
    let sum = 0;
    for (let i = channel; i < data.length; i += 4) sum += data[i]!;
    expect(Math.abs(sum / (data.length / 4) - 128)).toBeLessThan(2);
  }
});

it('has no seam where it repeats', () => {
  const data = grainData(),
    step = (a: number, b: number) => Math.abs(data[a + 2]! - data[b + 2]!);
  let seam = 0,
    usual = 0;
  for (let y = 0; y < 256; y += 1) {
    seam += step(y * 1024, y * 1024 + 255 * 4);
    usual += step(y * 1024 + 400, y * 1024 + 404);
  }
  expect(seam).toBeLessThan(usual * 1.6);
});
