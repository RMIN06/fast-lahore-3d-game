import {
  BufferGeometry,
  Float32BufferAttribute,
  Matrix4,
  MeshStandardMaterial,
  SkinnedMesh,
} from 'three';
import type { Skeleton } from 'three';
import type { Cut } from './outfit';

// Track pants over what the students wear: nobody plays a match in jeans. They
// are the legs of the person's own trousers, a little larger, so they bend with
// the body; two stripes in the colour of the team run down the outside.

export interface PantsLook {
  color: string;
  stripe: string;
}

/** From the ankles to the waist (m, standing), and how far beside the middle. */
const LOW = 0.07,
  HIGH = 1.06,
  WIDE = 0.34;
/** How far the cloth stands off the trousers below it (m). */
const OFF = 0.011;

const shapes = new WeakMap<BufferGeometry, BufferGeometry>();

/** The cloth for one body; `stripe` 1 on the outside of the legs. */
export function pantsShape({ geometry, ranges }: Cut): BufferGeometry {
  const known = shapes.get(geometry);
  if (known) return known;
  const pos = geometry.getAttribute('position'),
    normal = geometry.getAttribute('normal'),
    mask = geometry.getAttribute('mask'),
    joints = geometry.getAttribute('skinIndex'),
    weights = geometry.getAttribute('skinWeight'),
    index = geometry.index!;
  const position: number[] = [],
    normals: number[] = [],
    stripe: number[] = [],
    skinIndex: number[] = [],
    skinWeight: number[] = [];
  const cloth = (v: number) =>
    mask.getY(v) < 0.5 &&
    mask.getZ(v) < 0.5 &&
    pos.getY(v) < HIGH &&
    Math.abs(pos.getX(v)) < WIDE;
  const high = (v: number) => pos.getY(v) > LOW;
  // The finest level: close to the camera the jeans would come through a coarser one.
  const { start, count } = ranges[0]!;
  for (let i = start; i < start + count; i += 3) {
    const tri = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (!tri.every(cloth) || !tri.some(high)) continue;
    for (const v of tri) {
      const n = [normal.getX(v), normal.getY(v), normal.getZ(v)] as const;
      position.push(
        pos.getX(v) + n[0] * OFF,
        pos.getY(v) + n[1] * OFF,
        pos.getZ(v) + n[2] * OFF,
      );
      normals.push(...n);
      stripe.push(n[0] * Math.sign(pos.getX(v)));
      for (let k = 0; k < 4; k += 1) {
        skinIndex.push(joints.getComponent(v, k));
        skinWeight.push(weights.getComponent(v, k));
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  g.setAttribute('stripe', new Float32BufferAttribute(stripe, 1));
  g.setAttribute('skinIndex', new Float32BufferAttribute(skinIndex, 4));
  g.setAttribute('skinWeight', new Float32BufferAttribute(skinWeight, 4));
  shapes.set(geometry, g);
  return g;
}

export class TrackPants {
  readonly mesh: SkinnedMesh;
  private readonly look: MeshStandardMaterial;

  constructor(body: Cut, { color, stripe }: PantsLook, skeleton: Skeleton) {
    const look = (this.look = new MeshStandardMaterial({
      color,
      roughness: 0.78,
    }));
    const line = { value: new MeshStandardMaterial({ color: stripe }).color };
    look.onBeforeCompile = (shader) => {
      shader.uniforms.lineColor = line;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute float stripe;\nvarying float vStripe;',
        )
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvStripe = stripe;',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform vec3 lineColor;\nvarying float vStripe;',
        )
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\nfloat onLine = smoothstep(0.90, 0.92, vStripe) * (1.0 - smoothstep(0.955, 0.965, vStripe) * (1.0 - smoothstep(0.985, 0.99, vStripe)));\ndiffuseColor.rgb = mix(diffuseColor.rgb, lineColor, onLine);',
        );
    };
    look.customProgramCacheKey = () => 'trackpants';
    this.mesh = new SkinnedMesh(pantsShape(body), look);
    this.mesh.name = 'pants';
    this.mesh.bind(skeleton, new Matrix4());
    this.mesh.receiveShadow = true;
  }

  dispose() {
    this.look.dispose();
    this.mesh.geometry.dispose();
  }
}
