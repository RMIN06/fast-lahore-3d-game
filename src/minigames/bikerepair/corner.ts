import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Steam } from '../board/puffs';
import { shades } from '../chairush/brew';
import type { Stands } from '../chairush/brew';
import { lathe, piece, rod, rot } from '../sports/props';
import type { Workshop } from '../sports/props';

// What lies around when a friend's motorbike is repaired on the ground: an open
// box of tools, an oil can, nuts in a dish, the used cloth, old oil on the
// stones, and two glasses of tea on a stool. All of it is own work.

type P3 = readonly [number, number, number];
const RED = 0xa8231d,
  STEEL = 0xa9aeb3,
  DARK = 0x1a1b1d;
const STOOL = [1.34, 0.74] as const,
  SEAT = 0.42;
/** The cloth lies here on the mat. */
const CLOTH = [0.205, -0.725] as const;

const slab = (
  s: P3,
  at: P3,
  color: number,
  rough = 0.6,
  metal = 0,
  turn?: THREE.Matrix4,
) =>
  piece(
    new RoundedBoxGeometry(...s, 1, Math.min(...s) * 0.2),
    color,
    rough,
    metal,
    at,
    turn,
  );

/** An open steel box, the lid leaning back, spanners and pliers inside. */
function toolbox(): THREE.BufferGeometry[] {
  const w = 0.38,
    d = 0.18,
    h = 0.13,
    t = 0.006;
  const out = [
    slab([w, t, d], [0, t / 2, 0], RED, 0.45, 0.3),
    slab([w, h, t], [0, h / 2, -d / 2], RED, 0.45, 0.3),
    slab([w, h, t], [0, h / 2, d / 2], RED, 0.45, 0.3),
    slab([t, h, d], [-w / 2, h / 2, 0], RED, 0.45, 0.3),
    slab([t, h, d], [w / 2, h / 2, 0], RED, 0.45, 0.3),
    // Lid, open to the back.
    slab([w, 0.17, t], [0, h + 0.08, d / 2 + 0.03], RED, 0.45, 0.3, rot(0.32)),
    slab([w - 0.02, 0.05, d - 0.02], [0, 0.05, 0], DARK, 0.9),
  ];
  for (const x of [-0.12, 0.12])
    out.push(
      slab(
        [0.03, 0.035, 0.008],
        [x, h - 0.02, -d / 2 - 0.004],
        STEEL,
        0.3,
        0.9,
      ),
    );
  const tools: readonly (readonly [P3, P3, number, number, number])[] = [
    [[-0.16, 0.085, -0.05], [0.05, 0.1, -0.03], 0.007, STEEL, 0.9],
    [[-0.12, 0.09, -0.02], [0.12, 0.155, 0.0], 0.0065, STEEL, 0.9],
    [[-0.17, 0.09, 0.02], [0.02, 0.15, 0.05], 0.006, STEEL, 0.9],
    [[0.03, 0.09, 0.03], [0.15, 0.12, 0.055], 0.011, 0xc78a12, 0],
    [[0.02, 0.1, -0.055], [0.16, 0.14, -0.04], 0.011, 0x1f5fa8, 0],
    [[-0.05, 0.1, 0.05], [0.1, 0.165, 0.02], 0.009, 0xb8231c, 0],
  ];
  for (const [a, b, r, color, metal] of tools) {
    out.push(piece(rod(a, b, r, 10), color, metal ? 0.25 : 0.45, metal));
    if (metal)
      for (const p of [a, b])
        out.push(
          piece(
            new THREE.TorusGeometry(0.013, 0.005, 6, 14),
            color,
            0.25,
            0.9,
            [p[0], p[1], p[2]],
            rot(1.2),
          ),
        );
  }
  return out;
}

/** A litre of engine oil, no name on it. */
function oilCan(): THREE.BufferGeometry[] {
  return [
    slab([0.1, 0.17, 0.06], [0, 0.085, 0], 0xc9a227, 0.4),
    slab([0.082, 0.085, 0.0615], [0, 0.075, 0], 0x23272c, 0.6),
    piece(
      lathe([
        [0.026, 0],
        [0.022, 0.012],
        [0.016, 0.02],
        [0.016, 0.034],
      ]),
      0xc9a227,
      0.4,
      0,
      [0.022, 0.166, 0],
    ),
    piece(
      new THREE.CylinderGeometry(0.018, 0.018, 0.022, 18),
      DARK,
      0.5,
      0,
      [0.022, 0.208, 0],
    ),
  ];
}

/** Bolts and nuts in a steel dish. */
function dish(): THREE.BufferGeometry[] {
  const out = [
    piece(
      lathe([
        [0, 0],
        [0.047, 0],
        [0.064, 0.02],
        [0.062, 0.02],
        [0.045, 0.002],
        [0, 0.002],
      ]),
      STEEL,
      0.28,
      0.9,
    ),
  ];
  for (let i = 0; i < 11; i += 1) {
    const a = i * 2.4,
      r = 0.011 * Math.sqrt(i);
    out.push(
      piece(
        new THREE.CylinderGeometry(0.0065, 0.0065, i % 3 ? 0.006 : 0.02, 6),
        i % 4 ? 0x8b9095 : 0xb08d45,
        0.35,
        0.9,
        [r * Math.cos(a), 0.0075, r * Math.sin(a)],
        rot(i % 3 ? 0.1 : Math.PI / 2, a),
      ),
    );
  }
  return out;
}

/** A crumpled cloth with black finger marks; its edge lies on the ground. */
export function cloth(w = 0.19, d = 0.14): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, d, 26, 20).rotateX(-Math.PI / 2);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i),
      z = p.getZ(i),
      u = (x / w) * 2,
      v = (z / d) * 2;
    const inside = Math.max(0, 1 - u * u) * Math.max(0, 1 - v * v);
    const fold =
      Math.sin(u * 4.2 + v * 2.1) * 0.5 +
      Math.sin(v * 6.3 - u * 2.7 + 1) * 0.35 +
      Math.sin((u + v) * 9) * 0.15;
    p.setXYZ(
      i,
      x * (1 - 0.1 * Math.sin(v * 5)) + 0.006 * Math.sin(v * 7),
      0.0018 + Math.sqrt(inside) * (0.014 + 0.012 * fold),
      z * (1 - 0.12 * Math.sin(u * 4 + 1)),
    );
  }
  g.computeVertexNormals();
  return g;
}

/** Low wooden stool; the glasses of tea on it. */
function stool(): THREE.BufferGeometry[] {
  const out = [slab([0.32, 0.03, 0.26], [0, SEAT - 0.015, 0], 0x8a5f38, 0.75)];
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      out.push(
        piece(
          rod(
            [x * 0.15, 0, z * 0.12],
            [x * 0.12, SEAT - 0.03, z * 0.09],
            0.016,
            8,
          ),
          0x74502f,
          0.8,
        ),
      );
  for (const z of [-0.09, 0.09])
    out.push(slab([0.25, 0.025, 0.016], [0, 0.17, z * 1.15], 0x74502f, 0.8));
  for (const [x, z] of TEA)
    out.push(
      piece(
        lathe([
          [0, 0.002],
          [0.0235, 0.002],
          [0.031, 0.072],
        ]),
        0xb9743c,
        0.12,
        0,
        [x, SEAT, z],
      ),
      piece(
        new THREE.CylinderGeometry(0.0308, 0.0308, 0.001, 24),
        0xc78850,
        0.2,
        0,
        [x, SEAT + 0.0715, z],
      ),
      piece(
        lathe([
          [0.0315, 0.071],
          [0.0325, 0.086],
          [0.0312, 0.086],
          [0.0305, 0.072],
        ]),
        0xdfe8e6,
        0.06,
        0,
        [x, SEAT, z],
      ),
    );
  return out;
}
const TEA: readonly (readonly [number, number])[] = [
  [-0.055, -0.03],
  [0.06, 0.035],
];

/** Old oil on the stones, the freshest right under the engine. */
const OIL: readonly Stands[] = [
  [-0.03, -0.02, 0.09, 0.065, 0.7],
  [0.05, 0.05, 0.035, 0.03, 0.66],
  [-0.13, 0.03, 0.022, 0.018, 0.66],
  [-0.62, -0.38, 0.1, 0.06, 0.32],
  [0.72, -0.5, 0.14, 0.1, 0.28],
  [0.86, -0.6, 0.03, 0.03, 0.4],
  [-1.05, 0.2, 0.12, 0.09, 0.3],
];
const BOX = [-0.76, -0.66] as const,
  CAN = [0.53, -0.62] as const,
  DISH = [0.42, -0.5] as const;
const SHADES: readonly Stands[] = [
  [...BOX, 0.2, 0.11],
  [...CAN, 0.055, 0.035],
  [...DISH, 0.045, 0.045],
  [...STOOL, 0.15, 0.12, 0.45],
];

export class Corner {
  readonly root = new THREE.Group();
  private readonly dark: THREE.Mesh;
  private readonly steam: Steam;
  private readonly rag: THREE.Mesh;

  constructor(shop: Workshop) {
    const put = (
      parts: THREE.BufferGeometry[],
      [x, z]: readonly [number, number],
      turn: number,
    ) =>
      parts.map((g) =>
        g.applyMatrix4(
          new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z),
        ),
      );
    this.root.add(
      shop.painted([
        ...put(toolbox(), BOX, 0.32),
        ...put(oilCan(), CAN, -0.4),
        ...put(dish(), DISH, 0),
        ...put(stool(), STOOL, 0.25),
      ]),
    );
    this.rag = shop.mesh(
      cloth().rotateY(0.5).translate(CLOTH[0], 0.007, CLOTH[1]),
      'rag',
      ragLook,
    );
    this.dark = shades([...OIL, ...SHADES], 0.003);
    this.root.add(this.rag, this.dark);
    const c = Math.cos(0.25),
      s = Math.sin(0.25);
    this.steam = new Steam(
      TEA.map(([x, z]) => [
        STOOL[0] + x * c + z * s,
        SEAT + 0.088,
        STOOL[1] - x * s + z * c,
        0.02,
      ]),
      0.5,
    );
    this.root.add(this.steam.puffs.points);
  }

  update(dt: number) {
    this.steam.update(dt);
  }

  dispose() {
    this.dark.geometry.dispose();
    (this.dark.material as THREE.Material).dispose();
    this.steam.puffs.dispose();
    this.root.removeFromParent();
  }
}

/** Old cotton with a check and the black of many repairs. */
function ragLook(): THREE.Material {
  const m = new THREE.MeshStandardMaterial({
    color: 0xc9c1ad,
    roughness: 0.97,
    side: THREE.DoubleSide,
  });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRag;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvRag = uv;',
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vRag;
        float rg1(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
        float rg2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(rg1(i), rg1(i + vec2(1, 0)), f.x), mix(rg1(i + vec2(0, 1)), rg1(i + 1.0), f.x), f.y); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 line = abs(fract(vRag * vec2(7.0, 5.0)) - 0.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.08, 0.07), 0.55 * max(step(0.4, line.x), step(0.4, line.y)));
        float grease = smoothstep(0.52, 0.78, rg2(vRag * 4.0 + 3.0) * 0.7 + rg2(vRag * 13.0) * 0.3);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.022, 0.019, 0.016), 0.88 * grease);`,
      );
  };
  m.customProgramCacheKey = () => 'repair-rag';
  return m;
}
