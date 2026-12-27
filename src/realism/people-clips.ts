// Animation clips for all people: one small GLB (art/people_clips.py) unpacked
// into flat arrays. Every person shares one skeleton whose bones have identity
// rest rotations, so a clip fits all of them. No three.js objects per bone and
// no allocation while sampling. Pure maths, unit tested.

export const CLIP_NAMES = [
  'Idle',
  'IdleShift',
  'IdleLook',
  'Walk',
  'Jog',
  'Run',
  'Sprint',
  'Talk',
  'Phone',
  'SitIdle',
  'SitTalk',
  'SitDown',
  'StandUp',
  'JumpAir',
  'JumpLand',
  'Turn',
  'Kick',
  'Swing',
] as const;
export type ClipName = (typeof CLIP_NAMES)[number];

export interface Clip {
  /**
   * 'Pray' is built per body (people-prayer.ts), acts come from their packs
   * (src/realism/acts), the others from clips.glb.
   */
  readonly name: ClipName | 'Pray' | `act:${string}`;
  readonly duration: number;
  readonly loop: boolean;
  /** Ground speed (m/s) at which the planted foot does not slide; 0 when not a gait. */
  readonly speed: number;
  /** Evenly spaced frames; the last one repeats the first in a loop. */
  readonly frames: number;
  /** frames x bones x 4 (x, y, z, w), signs aligned from frame to frame. */
  readonly rotations: Float32Array;
  /** frames x 3: pelvis position. */
  readonly pelvis: Float32Array;
}

export interface Skeleton59 {
  readonly names: readonly string[];
  readonly parents: Int8Array;
  /** Joint positions of the reference body, game axes (y up, facing -z). */
  readonly joints: Float32Array;
}

export interface ClipSet {
  readonly skeleton: Skeleton59;
  readonly clips: Readonly<Record<ClipName, Clip>>;
}

interface Gltf {
  nodes: { name: string; translation?: number[]; children?: number[] }[];
  animations: {
    name: string;
    extras?: { loop?: boolean; speed?: number };
    channels: { sampler: number; target: { node: number; path: string } }[];
    samplers: { input: number; output: number }[];
  }[];
  accessors: {
    bufferView: number;
    count: number;
    componentType: number;
    type: string;
    normalized?: boolean;
  }[];
  bufferViews: { byteOffset: number; byteLength: number }[];
}

const WIDTH: Record<string, number> = { SCALAR: 1, VEC3: 3, VEC4: 4 };

/** Split a GLB into its JSON and binary chunk. */
export function readGlb(file: ArrayBuffer): { json: unknown; bin: number } {
  const view = new DataView(file);
  if (view.getUint32(0, true) !== 0x46546c67) throw new Error('not a GLB file');
  const length = view.getUint32(12, true);
  const json: unknown = JSON.parse(
    new TextDecoder().decode(new Uint8Array(file, 20, length)),
  );
  return { json, bin: 20 + length + 8 };
}

/** Unpack a file of art/clip_kit.py, whatever clips it holds. */
export function parseMotions(file: ArrayBuffer): {
  skeleton: Skeleton59;
  clips: Record<string, Clip>;
} {
  const { json, bin } = readGlb(file);
  const gltf = json as Gltf;
  const read = (index: number): Float32Array => {
    const a = gltf.accessors[index]!;
    const start = bin + gltf.bufferViews[a.bufferView]!.byteOffset;
    const n = a.count * WIDTH[a.type]!;
    if (a.componentType === 5126)
      return new Float32Array(file.slice(start, start + n * 4));
    const raw = new Int16Array(file.slice(start, start + n * 2));
    return Float32Array.from(raw, (v) => Math.max(v / 32767, -1));
  };

  const bones = gltf.nodes.length;
  const parents = new Int8Array(bones).fill(-1);
  gltf.nodes.forEach((node, i) => {
    for (const child of node.children ?? []) parents[child] = i;
  });
  const joints = new Float32Array(bones * 3);
  for (let i = 0; i < bones; i += 1)
    for (let k = 0; k < 3; k += 1)
      joints[i * 3 + k] =
        (gltf.nodes[i]!.translation?.[k] ?? 0) +
        (parents[i]! >= 0 ? joints[parents[i]! * 3 + k]! : 0);

  const clips: Record<string, Clip> = {};
  for (const animation of gltf.animations) {
    let frames = 1;
    let duration = 0;
    for (const s of animation.samplers) {
      const times = read(s.input);
      frames = Math.max(frames, times.length);
      duration = Math.max(duration, times[times.length - 1]!);
    }
    const rotations = new Float32Array(frames * bones * 4);
    for (let i = 3; i < rotations.length; i += 4) rotations[i] = 1;
    const pelvis = new Float32Array(frames * 3);
    for (const channel of animation.channels) {
      const { node, path } = channel.target;
      const values = read(animation.samplers[channel.sampler]!.output);
      const width = path === 'rotation' ? 4 : 3;
      const still = values.length === width;
      for (let f = 0; f < frames; f += 1)
        for (let k = 0; k < width; k += 1) {
          const v = values[(still ? 0 : f * width) + k]!;
          if (path === 'rotation') rotations[(f * bones + node) * 4 + k] = v;
          else pelvis[f * 3 + k] = v;
        }
    }
    // Neighbouring frames on the same side of the sphere: plain lerp is safe.
    for (let f = 1; f < frames; f += 1)
      for (let b = 0; b < bones; b += 1) {
        const i = (f * bones + b) * 4;
        const j = i - bones * 4;
        let dot = 0;
        for (let k = 0; k < 4; k += 1)
          dot += rotations[i + k]! * rotations[j + k]!;
        if (dot < 0)
          for (let k = 0; k < 4; k += 1) rotations[i + k] = -rotations[i + k]!;
      }
    clips[animation.name] = {
      name: animation.name as ClipName,
      duration,
      loop: animation.extras?.loop ?? false,
      speed: animation.extras?.speed ?? 0,
      frames,
      rotations,
      pelvis,
    };
  }
  return {
    skeleton: { names: gltf.nodes.map((n) => n.name), parents, joints },
    clips,
  };
}

/** Unpack public/world/people/clips.glb. */
export function parseClips(file: ArrayBuffer): ClipSet {
  const { skeleton, clips } = parseMotions(file);
  for (const name of CLIP_NAMES)
    if (!clips[name]) throw new Error(`clip ${name} is missing`);
  return { skeleton, clips: clips as Record<ClipName, Clip> };
}

/** Do two files move the same bones? A clip of another skeleton would twist people. */
export const sameSkeleton = (a: Skeleton59, b: Skeleton59): boolean =>
  a.names.length === b.names.length &&
  a.names.every((name, i) => name === b.names[i]) &&
  a.joints.every((v, i) => Math.abs(v - b.joints[i]!) < 0.001);

/** A pose being built: local rotations (x, y, z, w per bone) and the pelvis position. */
export interface PoseBuffer {
  rotations: Float32Array;
  pelvis: Float32Array;
}

export const createPose = (bones: number): PoseBuffer => ({
  rotations: new Float32Array(bones * 4),
  pelvis: new Float32Array(3),
});

/** Blend `clip` at `seconds` over what is already in `out`; weight 1 replaces it. */
export function mixClip(
  out: PoseBuffer,
  clip: Clip,
  seconds: number,
  weight: number,
): void {
  if (weight <= 0) return;
  const last = clip.frames - 1;
  let at = 0;
  if (last > 0) {
    let t = seconds / clip.duration;
    t = clip.loop ? t - Math.floor(t) : Math.min(Math.max(t, 0), 1);
    at = t * last;
  }
  const f0 = Math.min(Math.floor(at), Math.max(last - 1, 0));
  const f1 = Math.min(f0 + 1, last);
  const k = at - f0;
  const src = clip.rotations;
  const dst = out.rotations;
  const stride = dst.length;
  const a = f0 * stride;
  const b = f1 * stride;
  const keep = 1 - weight;
  for (let i = 0; i < stride; i += 4) {
    let x = src[a + i]! + (src[b + i]! - src[a + i]!) * k;
    let y = src[a + i + 1]! + (src[b + i + 1]! - src[a + i + 1]!) * k;
    let z = src[a + i + 2]! + (src[b + i + 2]! - src[a + i + 2]!) * k;
    let w = src[a + i + 3]! + (src[b + i + 3]! - src[a + i + 3]!) * k;
    if (keep > 0) {
      const ox = dst[i]!;
      const oy = dst[i + 1]!;
      const oz = dst[i + 2]!;
      const ow = dst[i + 3]!;
      const s = ox * x + oy * y + oz * z + ow * w < 0 ? -weight : weight;
      x = ox * keep + x * s;
      y = oy * keep + y * s;
      z = oz * keep + z * s;
      w = ow * keep + w * s;
    }
    const n = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
    dst[i] = x * n;
    dst[i + 1] = y * n;
    dst[i + 2] = z * n;
    dst[i + 3] = w * n;
  }
  for (let i = 0; i < 3; i += 1) {
    const v =
      clip.pelvis[f0 * 3 + i]! +
      (clip.pelvis[f1 * 3 + i]! - clip.pelvis[f0 * 3 + i]!) * k;
    out.pelvis[i] = out.pelvis[i]! * keep + v * weight;
  }
}
