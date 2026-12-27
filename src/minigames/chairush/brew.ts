import { Mesh, MeshBasicMaterial, MeshStandardMaterial } from 'three';
import {
  BufferGeometry,
  CircleGeometry,
  Float32BufferAttribute,
  Vector4,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Tea that boils and oil that sizzles: bubbles come up, grow and burst. And the
// soft dark places under everything that stands on the counter.

export interface Brew {
  material: MeshStandardMaterial;
  /** 0 still … 1 boiling hard. */
  boil: { value: number };
  /** Round these two places (x, z, x, z) it bubbles in any case; far away: nowhere. */
  round: { value: Vector4 };
  /** Leaves that lie in the cold milk: 0 none … 1 one spoon … 2; they stain it. */
  leaf: { value: number };
}

/** `clock` is shared by all. `size`: bubbles across a metre. */
export function brew(
  clock: { value: number },
  size: number,
  rim: number,
  color: number,
): Brew {
  const material = new MeshStandardMaterial({ color, roughness: 0.14 });
  const boil = { value: 0 },
    round = { value: new Vector4(9, 9, 9, 9) },
    leaf = { value: 0 };
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      uClock: clock,
      uBoil: boil,
      uRound: round,
      uLeaf: leaf,
    });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vAt;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvAt = position.xz;',
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vAt; uniform float uClock, uBoil, uLeaf; uniform vec4 uRound;
        float brRough = 0.0;
        vec2 brHash(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.55); }
        // x: skin of a bubble, y: its bright spot, z: inside of one.
        vec3 brBubbles(vec2 p, float much, float speed) {
          vec2 cell = floor(p); vec3 r = vec3(0.0);
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
            vec2 c = cell + vec2(i, j), h = brHash(c);
            float turn = uClock * speed * (0.6 + 0.8 * h.y) + h.x * 7.0, life = fract(turn);
            vec2 w = brHash(c + floor(turn) * 3.7);
            if (w.x > much) continue;
            float size = (0.16 + 0.36 * w.y) * sqrt(life) * smoothstep(1.0, 0.94, life);
            vec2 q = p - c - 0.5 - (w - 0.5) * 0.7;
            float d = length(q);
            r.x = max(r.x, smoothstep(0.075, 0.0, abs(d - size)) * step(0.05, size));
            r.z = max(r.z, smoothstep(size, size - 0.05, d));
            r.y = max(r.y, smoothstep(0.10, 0.02, length(q - vec2(-0.35, -0.4) * size)) * step(0.1, size));
          }
          return r;
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (uLeaf > 0.0) {
          // Brown runs out of the leaves and turns slowly with the milk.
          float far = length(vAt) / ${rim.toFixed(4)};
          float a = atan(vAt.y, vAt.x) + far * 3.6 - uClock * 0.22;
          float arm = 0.5 + 0.5 * sin(a * 3.0 + 1.6 * sin(far * 9.0 + uClock * 0.5));
          float stain = smoothstep(0.62 - 0.22 * uLeaf, 0.95, arm + 0.5 * (1.0 - far)) * smoothstep(1.0, 0.8, far);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.254, 0.084, 0.019), stain * min(0.85, 0.75 * uLeaf));
        }
        {
          // A skin that never lies quite still, and a clear edge at the wall.
          float skin = length(vAt) / ${rim.toFixed(4)} + 0.012 * sin(atan(vAt.y, vAt.x) * 5.0 + uClock * 1.7);
          diffuseColor.rgb *= 1.0 - 0.16 * smoothstep(0.035, 0.0, abs(skin - 0.86)) * (1.0 - uBoil) * ${rim < 0.12 ? '1.0' : '0.0'};
        }
        {
          float edge = smoothstep(${(rim * 0.72).toFixed(4)}, ${rim.toFixed(4)}, length(vAt));
          float near = max(smoothstep(0.075, 0.03, distance(vAt, uRound.xy)), smoothstep(0.075, 0.03, distance(vAt, uRound.zw)));
          float hot = clamp(max(uBoil * (0.55 + 0.6 * edge), near), 0.0, 1.0);
          vec3 a = brBubbles(vAt * ${size.toFixed(1)}, hot * 0.9, 1.7);
          vec3 b = brBubbles(vAt * ${(size * 2.1).toFixed(1)} + 5.3, hot, 2.4);
          vec3 pale = mix(diffuseColor.rgb, vec3(1.0, 0.90, 0.72), 0.36);
          // Froth gathers at the wall of the pan.
          diffuseColor.rgb = mix(diffuseColor.rgb, pale, edge * uBoil * 0.7);
          diffuseColor.rgb = mix(diffuseColor.rgb, pale, clamp(a.x * 0.75 + b.x * 0.55, 0.0, 0.85));
          diffuseColor.rgb *= 1.0 - 0.16 * a.z * (1.0 - a.x);
          diffuseColor.rgb += vec3(0.5) * a.y;
          brRough = 0.3 * edge * uBoil + 0.2 * b.x;
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + brRough, 0.04, 1.0);',
      );
  };
  material.customProgramCacheKey = () => `brew-${size}-${rim}`;
  return { material, boil, round, leaf };
}

/** Half sizes of what stands at (x, z); `dark` 0..1. */
export type Stands = readonly [
  x: number,
  z: number,
  rx: number,
  rz: number,
  dark?: number,
];

/** One mesh with the soft shade under everything, a hair above `y`. */
export function shades(list: readonly Stands[], y: number): Mesh {
  const parts = list.map(([x, z, rx, rz, dark = 0.62]) => {
    const g = new CircleGeometry(1, 28).toNonIndexed() as BufferGeometry;
    const p = g.getAttribute('position'),
      out: number[] = [],
      ink: number[] = [];
    // Dark up to the edge of the thing, then it fades: rings of a fan.
    const rings = [
      [0, dark],
      [0.6, dark],
      [0.78, dark * 0.45],
      [1, 0],
    ] as const;
    for (let i = 0; i < p.count; i += 3) {
      const ax = p.getX(i + 1),
        az = p.getY(i + 1),
        bx = p.getX(i + 2),
        bz = p.getY(i + 2);
      for (let k = 0; k < rings.length - 1; k += 1) {
        const [r0, d0] = rings[k]!,
          [r1, d1] = rings[k + 1]!;
        const at = (cx: number, cz: number, r: number, d: number) => {
          out.push(x + cx * r * rx * 1.6, y, z - cz * r * rz * 1.6);
          ink.push(0.02, 0.018, 0.015, d);
        };
        at(ax, az, r0, d0);
        at(ax, az, r1, d1);
        at(bx, bz, r1, d1);
        at(ax, az, r0, d0);
        at(bx, bz, r1, d1);
        at(bx, bz, r0, d0);
      }
    }
    g.dispose();
    const shape = new BufferGeometry();
    shape.setAttribute('position', new Float32BufferAttribute(out, 3));
    shape.setAttribute('color', new Float32BufferAttribute(ink, 4));
    return shape;
  });
  const whole = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  const mesh = new Mesh(
    whole,
    new MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  mesh.name = 'counter-shades';
  mesh.renderOrder = 1;
  return mesh;
}
