import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Vector2 } from 'three';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { describe, expect, it } from 'vitest';
import { onlyValidColours } from './glow';

describe('glow without black boxes', () => {
  it('drops what is no valid colour before it is blurred', () => {
    const glow = new UnrealBloomPass(new Vector2(8, 8), 0.2, 0.5, 1);
    onlyValidColours(glow);
    expect(glow.materialHighPassFilter.fragmentShader).toContain(
      'texel.r >= 0.0 ?',
    );
  });

  // At the smoothed edge of a shape a value from 0 to 1 can come out just above 1.
  it('no shader takes the power of "1 - something" that may be negative', () => {
    const bad = readdirSync('src', { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.tsx?$/.test(f) && !f.includes('.test.'))
      .flatMap((f) =>
        [
          ...readFileSync(join('src', f), 'utf8').matchAll(
            /[^.\w]pow\(\s*1\.0 - (?!clamp|saturate|abs|min)[^;]{0,40}/g,
          ),
        ].map((m) => `${f}: ${m[0]}`),
      );
    expect(bad).toEqual([]);
  });
});
