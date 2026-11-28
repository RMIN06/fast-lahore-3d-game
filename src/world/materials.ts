import {
  BufferGeometry,
  DataTexture,
  Float32BufferAttribute,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three';
import type { Texture } from 'three';

// M13 shared material sets (own work): every texture is generated from code
// at startup (no image files ship). Facades follow campus.json `features`
// (brick_facade, modern_facade); ground follows each area's `surface`.
// Colours are generic for the material, not measured from the real campus
// (photo-informed tuning is OPEN_QUESTIONS #52).

type RGB = [number, number, number];

/** Small seeded noise so textures are identical every load. */
function noise(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function texture(
  size: number,
  paint: (x: number, y: number) => RGB,
  repeat: [number, number],
): Texture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1)
    for (let x = 0; x < size; x += 1) {
      const [r, g, b] = paint(x, y);
      const i = (y * size + x) * 4;
      data[i] = Math.max(0, Math.min(255, r));
      data[i + 1] = Math.max(0, Math.min(255, g));
      data[i + 2] = Math.max(0, Math.min(255, b));
      data[i + 3] = 255;
    }
  const t = new DataTexture(data, size, size);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(...repeat);
  t.colorSpace = SRGBColorSpace;
  t.magFilter = 1006; // LinearFilter
  t.generateMipmaps = true;
  t.minFilter = 1008; // LinearMipmapLinearFilter
  t.needsUpdate = true;
  return t;
}

/** Running-bond brick with mortar joints (one tile = 4 courses × 2 bricks). */
export function brickTexture(): Texture {
  const r = noise(11);
  const size = 128;
  const tint: RGB[] = Array.from({ length: 16 }, () => {
    const k = 0.85 + r() * 0.3;
    return [168 * k, 86 * k, 62 * k];
  });
  return texture(
    size,
    (x, y) => {
      const course = Math.floor(y / 32);
      const offset = course % 2 ? 32 : 0;
      const col = Math.floor(((x + offset) % size) / 64);
      const mortar = y % 32 < 3 || (x + offset) % 64 < 3;
      if (mortar) return [196, 190, 178];
      const base = tint[(course * 2 + col) % tint.length]!;
      const grain = (r() - 0.5) * 18;
      return [base[0] + grain, base[1] + grain, base[2] + grain];
    },
    [1, 1],
  );
}

/** Modern facade: light composite panels with dark joints. */
export function panelTexture(): Texture {
  const r = noise(23);
  return texture(
    128,
    (x, y) => {
      if (x % 64 < 2 || y % 64 < 2) return [92, 98, 104];
      const g = 214 + (r() - 0.5) * 8;
      return [g, g - 2, g - 6];
    },
    [1, 1],
  );
}

/** Ground textures by surface (grass, turf, paving, concrete, asphalt, clay). */
export function surfaceTexture(surface: string): Texture {
  const r = noise(surface.length * 97 + surface.charCodeAt(0));
  const speckle = (base: RGB, amount: number) => (): RGB => {
    const k = (r() - 0.5) * amount;
    return [base[0] + k, base[1] + k, base[2] + k];
  };
  switch (surface) {
    case 'grass': {
      const s = speckle([86, 132, 70], 38);
      return texture(64, () => s(), [1, 1]);
    }
    case 'turf': {
      return texture(
        64,
        (x) => (Math.floor(x / 16) % 2 ? [66, 150, 86] : [60, 140, 80]),
        [1, 1],
      );
    }
    case 'paving': {
      const s = speckle([186, 170, 140], 16);
      return texture(
        64,
        (x, y) => (x % 32 < 2 || y % 16 < 2 ? [150, 138, 116] : s()),
        [1, 1],
      );
    }
    case 'asphalt': {
      const s = speckle([76, 80, 84], 22);
      return texture(64, () => s(), [1, 1]);
    }
    case 'clay': {
      const s = speckle([170, 108, 76], 20);
      return texture(64, () => s(), [1, 1]);
    }
    default: {
      const s = speckle([166, 164, 156], 14);
      return texture(
        64,
        (x, y) => (x % 64 < 1 || y % 64 < 1 ? [140, 138, 132] : s()),
        [1, 1],
      );
    }
  }
}

/** Metres per texture tile, per surface. */
export const SURFACE_SCALE: Record<string, number> = {
  grass: 3,
  turf: 4,
  paving: 1.2,
  asphalt: 4,
  clay: 3,
  concrete: 2,
};

/** The shared facade materials (one each, reused by every block). */
export function facadeMaterials() {
  const brick = brickTexture();
  const panel = panelTexture();
  return {
    brick_facade: new MeshStandardMaterial({ map: brick, roughness: 0.9 }),
    modern_facade: new MeshStandardMaterial({
      map: panel,
      roughness: 0.55,
      metalness: 0.05,
    }),
    plain: new MeshStandardMaterial({ color: '#c9c2b6', roughness: 0.95 }),
  };
}

/** Metres per facade tile: a brick tile is 4 courses (~0.3 m) by 2 bricks (~0.45 m). */
export const FACADE_TILE: Record<string, [number, number]> = {
  brick_facade: [0.45, 0.3],
  modern_facade: [2.4, 2.4],
};

/**
 * World-space box-projected UVs (metres / tile size): floors and roofs use
 * x/z, walls use their horizontal axis and height. Keeps bricks the same
 * size on every block, however the footprint was extruded.
 */
export function boxProjectUVs(
  geometry: BufferGeometry,
  tileU: number,
  tileV = tileU,
) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const pos = g.getAttribute('position'),
    nor = g.getAttribute('normal');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    const nx = Math.abs(nor.getX(i)),
      ny = Math.abs(nor.getY(i)),
      nz = Math.abs(nor.getZ(i));
    let u: number, v: number;
    if (ny > 0.6) [u, v] = [x / tileU, z / tileV];
    else if (nx > nz) [u, v] = [z / tileU, y / tileV];
    else [u, v] = [x / tileU, y / tileV];
    uv[i * 2] = u;
    uv[i * 2 + 1] = v;
  }
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  return g;
}
