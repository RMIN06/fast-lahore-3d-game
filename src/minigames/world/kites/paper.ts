import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  MeshStandardMaterial,
  SRGBColorSpace,
} from 'three';

// Paper kites: one square of thin paper on two bamboo sticks, with a small tail
// fin. Shape and pictures are made here (own designs, no picture files).

/** Half the diagonal of the paper (m). Larger than life, to be seen from afar. */
export const HALF = 1.05;
const N = 8;

/**
 * The square stands on its corner: nose at +y, front towards +z. The bow bends
 * the sides back; the fin hangs below. The picture lies in the square with its
 * upper left corner at the nose.
 */
export function kiteShape(): BufferGeometry {
  const position: number[] = [],
    uv: number[] = [],
    index: number[] = [];
  for (let j = 0; j <= N; j += 1)
    for (let i = 0; i <= N; i += 1) {
      const u = i / N,
        v = j / N;
      const x = (u - v) * HALF,
        y = (1 - u - v) * HALF;
      position.push(x, y, -0.28 * x * x - 0.03 * y * y);
      uv.push(u, 1 - v);
      if (i < N && j < N) {
        const a = j * (N + 1) + i;
        index.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2);
      }
    }
  const n = position.length / 3;
  // The fin takes its colour from the corner of the picture next to it.
  position.push(
    0,
    -HALF * 0.86,
    0.01,
    -0.26,
    -HALF * 1.32,
    0.02,
    0.26,
    -HALF * 1.32,
    0.02,
  );
  uv.push(0.93, 0.07, 0.99, 0.04, 0.96, 0.01);
  index.push(n, n + 1, n + 2);
  const g = new BufferGeometry();
  g.setAttribute(
    'position',
    new BufferAttribute(new Float32Array(position), 3),
  );
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

type Draw = (g: CanvasRenderingContext2D, s: number) => void;
/** All of them are drawn with the nose up; `s` is half the diagonal in pixels. */
const DESIGNS: Record<string, { ground: string; draw: Draw }> = {
  // A big eye that looks for the next victim.
  eye: {
    ground: '#e0352f',
    draw: (g, s) => {
      disc(g, 0, 0, s * 0.36, '#fff6e2');
      disc(g, 0, 0, s * 0.22, '#1b2a6b');
      disc(g, 0, 0, s * 0.1, '#0c0f22');
      disc(g, s * 0.06, -s * 0.08, s * 0.05, '#ffffff');
      band(g, s, -0.72, 0.16, '#ffc93c');
    },
  },
  sun: {
    ground: '#ff9b21',
    draw: (g, s) => {
      g.fillStyle = '#fff1b8';
      for (let i = 0; i < 12; i += 1) {
        g.save();
        g.rotate((i * Math.PI) / 6);
        g.beginPath();
        g.moveTo(-s * 0.05, -s * 0.22);
        g.lineTo(0, -s * 0.5);
        g.lineTo(s * 0.05, -s * 0.22);
        g.fill();
        g.restore();
      }
      disc(g, 0, 0, s * 0.2, '#e0352f');
    },
  },
  stripes: {
    ground: '#1aa6b4',
    draw: (g, s) => {
      band(g, s, -0.5, 0.17, '#fff6e2');
      band(g, s, -0.12, 0.17, '#e8437b');
      band(g, s, 0.26, 0.17, '#fff6e2');
    },
  },
  halves: {
    ground: '#7b2ff2',
    draw: (g, s) => {
      g.fillStyle = '#c7f464';
      g.fillRect(0, -s, s, s * 2);
      disc(g, 0, -s * 0.05, s * 0.2, '#fff6e2');
      disc(g, 0, -s * 0.05, s * 0.11, '#e0352f');
    },
  },
  // Four small squares, as tailors make them from left-over paper.
  patch: {
    ground: '#0f8b4c',
    draw: (g, s) => {
      g.save();
      g.rotate(Math.PI / 4);
      const q = s * Math.SQRT1_2;
      g.fillStyle = '#ffc93c';
      g.fillRect(-q, -q, q, q);
      g.fillRect(0, 0, q, q);
      g.restore();
      disc(g, 0, 0, s * 0.14, '#e0352f');
    },
  },
  bird: {
    ground: '#fff1d6',
    draw: (g, s) => {
      g.strokeStyle = '#1b2a6b';
      g.lineCap = 'round';
      g.lineWidth = s * 0.09;
      g.beginPath();
      g.moveTo(-s * 0.5, -s * 0.12);
      g.quadraticCurveTo(-s * 0.22, -s * 0.42, 0, s * 0.02);
      g.quadraticCurveTo(s * 0.22, -s * 0.42, s * 0.5, -s * 0.12);
      g.stroke();
      band(g, s, 0.36, 0.13, '#e8437b');
      band(g, s, -0.76, 0.13, '#1aa6b4');
    },
  },
  night: {
    ground: '#16184a',
    draw: (g, s) => {
      disc(g, -s * 0.05, -s * 0.08, s * 0.29, '#ffe9a8');
      disc(g, s * 0.07, -s * 0.15, s * 0.24, '#16184a');
      for (const [x, y] of [
        [0.3, 0.16],
        [-0.3, 0.26],
        [0.02, 0.42],
        [0.16, -0.5],
      ] as const)
        disc(g, s * x, s * y, s * 0.035, '#ffffff');
    },
  },
};
export type Design = keyof typeof DESIGNS;
export const DESIGN_NAMES = Object.keys(DESIGNS);

function disc(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  c: string,
) {
  g.fillStyle = c;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}
/** A band across the kite: middle and width as shares of the half diagonal. */
function band(
  g: CanvasRenderingContext2D,
  s: number,
  at: number,
  wide: number,
  c: string,
) {
  g.fillStyle = c;
  g.fillRect(-s, s * (at - wide / 2), s * 2, s * wide);
}

const SIZE = 256;
function picture(name: string): CanvasTexture | undefined {
  const canvas = globalThis.document?.createElement('canvas');
  const g = canvas?.getContext('2d');
  if (!canvas || !g) return undefined;
  canvas.width = canvas.height = SIZE;
  const { ground, draw } = DESIGNS[name] ?? DESIGNS.eye!;
  g.fillStyle = ground;
  g.fillRect(0, 0, SIZE, SIZE);
  g.save();
  // The nose is the upper left corner of the square.
  g.translate(SIZE / 2, SIZE / 2);
  g.rotate(-Math.PI / 4);
  const s = (SIZE / 2) * Math.SQRT2;
  draw(g, s);
  // Bamboo: the spine, and the bow from wing to wing.
  g.strokeStyle = '#6b4a2499';
  g.lineWidth = 3.5;
  g.beginPath();
  g.moveTo(0, -s);
  g.lineTo(0, s);
  g.moveTo(-s, 0);
  g.quadraticCurveTo(0, -s * 0.62, s, 0);
  g.stroke();
  g.restore();
  // Folded edge.
  g.strokeStyle = '#00000026';
  g.lineWidth = 7;
  g.strokeRect(0, 0, SIZE, SIZE);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Thin paper: the light of the sky shines through from behind. */
export function paper(name: string): MeshStandardMaterial {
  const map = picture(name);
  const m = new MeshStandardMaterial({
    side: DoubleSide,
    roughness: 0.75,
    ...(map
      ? { map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.32 }
      : { color: 0xff8844 }),
  });
  if (map) m.addEventListener('dispose', () => map.dispose());
  return m;
}
