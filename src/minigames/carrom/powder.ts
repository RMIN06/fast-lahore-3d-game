import { DataTexture, LinearFilter, RedFormat } from 'three';
import { BOARD } from './physics';

// Fine powder on the board: it lies in clouds, and whatever slides over it
// leaves a clean trail. A small picture that the shader of the wood reads.

export const GRID = 256;
const SIZE = BOARD.half * 2;

export class Powder {
  /** 0 clean … 255 white, row by row from −z. */
  readonly grid = new Uint8Array(GRID * GRID);
  readonly texture = new DataTexture(this.grid, GRID, GRID, RedFormat);

  constructor() {
    this.texture.minFilter = this.texture.magFilter = LinearFilter;
    this.texture.unpackAlignment = 1;
    this.texture.needsUpdate = true;
  }

  /** Fresh powder from the tin, spread with the flat of the hand. */
  dust(random: () => number) {
    const spots = Array.from({ length: 16 }, () => ({
      x: random() * GRID,
      z: random() * GRID,
      r: (0.1 + 0.17 * random()) * GRID,
      a: random() * Math.PI,
      much: 70 + 130 * random(),
    }));
    for (let j = 0; j < GRID; j += 1)
      for (let i = 0; i < GRID; i += 1) {
        let v = 62;
        for (const s of spots) {
          // Longer one way than the other: the way the hand went.
          const dx = i - s.x,
            dz = j - s.z,
            u = dx * Math.cos(s.a) + dz * Math.sin(s.a),
            w = dz * Math.cos(s.a) - dx * Math.sin(s.a),
            d = Math.hypot(u / 1.7, w * 1.25) / s.r;
          if (d < 1) v += s.much * (1 - d) * (1 - d);
        }
        this.grid[j * GRID + i] = Math.min(235, v);
      }
    this.texture.needsUpdate = true;
  }

  at(x: number, z: number): number {
    const i = Math.floor((x / SIZE + 0.5) * GRID),
      j = Math.floor((z / SIZE + 0.5) * GRID);
    return this.grid[j * GRID + i] ?? 0;
  }

  /** Something of radius `r` slid from one place to the other (m): `keep` of the powder stays. */
  wipe(
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    r: number,
    keep: number,
  ) {
    const k = GRID / SIZE,
      ax = (x0 + BOARD.half) * k,
      az = (z0 + BOARD.half) * k,
      dx = (x1 - x0) * k,
      dz = (z1 - z0) * k,
      wide = r * k,
      long = dx * dx + dz * dz;
    if (long < 1e-4) return;
    const i0 = Math.max(0, Math.floor(Math.min(ax, ax + dx) - wide)),
      i1 = Math.min(GRID - 1, Math.ceil(Math.max(ax, ax + dx) + wide)),
      j0 = Math.max(0, Math.floor(Math.min(az, az + dz) - wide)),
      j1 = Math.min(GRID - 1, Math.ceil(Math.max(az, az + dz) + wide));
    // Many small steps make one way: each takes only its share.
    const share = keep ** Math.min(1, Math.sqrt(long) / wide);
    for (let j = j0; j <= j1; j += 1)
      for (let i = i0; i <= i1; i += 1) {
        const px = i + 0.5 - ax,
          pz = j + 0.5 - az,
          t = Math.max(0, Math.min(1, (px * dx + pz * dz) / long)),
          d = Math.hypot(px - dx * t, pz - dz * t) / wide;
        if (d >= 1) continue;
        const n = j * GRID + i;
        this.grid[n] = Math.floor(
          this.grid[n]! * (d > 0.8 ? 1 - (1 - share) * (1 - d) * 5 : share),
        );
      }
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
  }
}
