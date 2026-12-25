import { DataTexture, LinearFilter } from 'three';

/** Bright in the middle, nothing at the edge: alpha of soft shades and stains. */
export function softEdge(): DataTexture {
  const n = 32,
    data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i += 1) {
    const x = ((i % n) + 0.5) / (n / 2) - 1,
      y = (Math.floor(i / n) + 0.5) / (n / 2) - 1;
    const k = Math.max(0, 1 - x * x) * Math.max(0, 1 - y * y);
    data.set([k * 255, k * 255, k * 255, 255], i * 4);
  }
  const t = new DataTexture(data, n, n);
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}
