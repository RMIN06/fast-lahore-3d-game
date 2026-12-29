import {
  DataTexture,
  FloatType,
  InstancedBufferGeometry,
  Float32BufferAttribute,
  Mesh,
  NearestFilter,
  RGBAFormat,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { Camera, Object3D } from 'three';
import type { VehicleKind } from './manifest';

// The soft dark where something stands on the ground. The sun's shadow says where the light
// comes from; this says that a shoe touches the floor, in the shade, at noon, at night and on
// the cheapest graphics, where nothing else does and people seem to float. One mesh, one draw
// call: a flat quad under every foot (dark and small on the ground, pale when lifted), an oval
// under every body (larger under somebody who sits or lies), one under every vehicle, and at
// night a long faint one away from the nearest lamp for the player. Nothing is kept per
// picture but a few numbers per person; nothing is allocated while it runs.

/** Height of the ground at a place (m), about as high as `y`; undefined: not known. */
type Ground = (x: number, z: number, y: number) => number | undefined;

/** Somebody who can be shaded: the realistic people and the players of the games. */
export interface ShadeBody {
  readonly group: Object3D;
  readonly ready?: boolean;
  /** Where each foot finds its ground; without it: as high as the group. */
  readonly ground?: Ground | undefined;
  /** World position of a joint; false while the body is not there. */
  joint(name: string, out: Vector3): boolean;
}

/** Everybody who was drawn or moved; whoever is not in a scene any more drops out. */
export const shadeBodies = new Set<ShadeBody>();

/** Length and width of the soft shade under each kind. */
export const VEHICLE_SHADE: Record<VehicleKind, [number, number]> = {
  hatch: [4.0, 2.0],
  sedan: [4.95, 2.1],
  van: [3.8, 1.85],
  suv: [4.75, 2.2],
  bike: [1.9, 0.6],
};

/** Vehicles that are no longer parked (parked ones have their own, src/realism/vehicles.ts). */
const vehicles = new Map<Object3D, readonly [number, number]>();
export function shadeVehicle(
  group: Object3D,
  length: number,
  width: number,
): void {
  vehicles.set(group, [length, width]);
}

/** The lamps the shaders light with: x, y, z, brightness (src/realism/atmosphere.ts). */
export interface Lamp {
  x: number;
  y: number;
  z: number;
  w: number;
}

const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** 0 below `from`, 1 above `to`, soft between. */
export const ramp = (from: number, to: number, v: number) => {
  const k = clamp((v - from) / (to - from));
  return k * k * (3 - 2 * k);
};

/** Height of the ankle and of the ball of the foot of somebody who stands (m). */
export const ANKLE = 0.085,
  BALL = 0.025;
/** The quad lies this far over the ground (m); paint and mats are thinner. */
const OVER = 0.012;
/** Beyond this no shade is seen (m), and from here it fades. */
export const FAR = 42,
  FADE = 30;

/** Under a foot that is `lift` above the ground: how dark, and how much larger. */
export function footShade(lift: number): { alpha: number; size: number } {
  const up = ramp(0.01, 0.2, lift);
  return {
    alpha: (0.62 - 0.46 * up) * (1 - ramp(0.2, 0.55, lift)),
    size: 1 + 0.7 * up,
  };
}

export interface BodyOval {
  /** Half length and half width (m). */
  a: number;
  b: number;
  alpha: number;
  /** How much somebody lies, 0..1: the oval then runs from the head to the feet. */
  lying: number;
}

/**
 * The oval under a body, from the heights of hips and head over the ground (m). Standing it is
 * small and faint, sitting larger and darker, lying it has the length of the body.
 */
export function bodyShade(
  hips: number,
  head: number,
  reach: number,
  out: BodyOval,
): BodyOval {
  const lying = 1 - ramp(0.45, 0.95, head);
  const sits = 1 - ramp(0.55, 0.85, hips);
  const a = 0.4 + 0.12 * sits;
  out.a = a + (Math.max(reach / 2 + 0.2, a) - a) * lying;
  out.b = a + (0.38 - a) * lying;
  const alpha = 0.27 + 0.17 * sits;
  // In the air (a jump, a throw) it goes.
  out.alpha = (alpha + (0.55 - alpha) * lying) * (1 - ramp(1.15, 1.65, hips));
  out.lying = lying;
  return out;
}

export interface Plane {
  /** Rise of the ground per metre to the east and to the south. */
  gx: number;
  gz: number;
  /** How far the ground is from a plane there (m): a step, a kerb, an edge. */
  rough: number;
}

/** A plane through the ground at a place and `a` to both sides along (dx, dz), `b` across. */
export function groundPlane(
  mid: number,
  ahead: number,
  back: number,
  left: number,
  right: number,
  dx: number,
  dz: number,
  a: number,
  b: number,
  out: Plane,
): Plane {
  const along = (ahead - back) / (2 * a),
    across = (right - left) / (2 * b);
  out.rough = Math.max(
    Math.abs(ahead + back - 2 * mid),
    Math.abs(left + right - 2 * mid),
  );
  // A step is not a slope: the quad then lies flat on the ground in its middle.
  const flat = out.rough > 0.03 ? 0 : 1;
  out.gx = (along * dx - across * dz) * flat;
  out.gz = (along * dz + across * dx) * flat;
  return out;
}

export interface LampCast {
  /** Away from the lamps, of length 1. */
  dx: number;
  dz: number;
  /** Length of the shadow on the ground (m). */
  length: number;
  alpha: number;
}

/** A person, for the length of the shadow (m). */
const TALL = 1.6;
/** Lamps farther than this over the ground throw nothing that is seen (m). */
const LAMP_REACH = 12;

/**
 * The soft second shadow of somebody at night. Lamps are weighed by the light they give there,
 * so that on the way from one to the next it turns and pales instead of jumping.
 */
export function lampCast(
  x: number,
  y: number,
  z: number,
  lamps: readonly Lamp[],
  out: LampCast,
): LampCast {
  let sum = 0,
    total = 0,
    vx = 0,
    vz = 0,
    long = 0;
  for (const lamp of lamps) {
    if (lamp.w <= 0) continue;
    const high = lamp.y - y;
    const ax = x - lamp.x,
      az = z - lamp.z,
      flat = Math.hypot(ax, az);
    if (high < 1.8 || flat > LAMP_REACH) continue;
    const light =
      (lamp.w * (1 - ramp(LAMP_REACH * 0.6, LAMP_REACH, flat))) /
      (flat * flat + high * high);
    const weight = light * light * light;
    sum += weight;
    total += light;
    if (flat > 0.01) {
      vx += (ax / flat) * weight;
      vz += (az / flat) * weight;
    }
    long += Math.min((TALL * flat) / Math.max(high - TALL, 0.6), 2.6) * weight;
  }
  const n = Math.hypot(vx, vz);
  if (!sum || !n) {
    out.dx = 1;
    out.dz = 0;
    out.length = out.alpha = 0;
    return out;
  }
  out.dx = vx / n;
  out.dz = vz / n;
  out.length = long / sum;
  // Two lamps from two sides wash each other out; far from all of them there is no light.
  const oneSided = n / sum;
  out.alpha = 0.36 * ramp(0.008, 0.09, total) * oneSided * oneSided;
  return out;
}

/** People, games and vehicles together; more are not drawn. */
export const CAPACITY = 384;
/** Three texels per quad: place and slope; size, darkness and softness; direction. */
const TEXELS = 3;
const FLOATS = TEXELS * 4;

const vertexShader = /* glsl */ `
uniform highp sampler2D uAt;
varying vec2 vAt; varying vec3 vLook;
void main() {
  vec4 place = texelFetch(uAt, ivec2(0, gl_InstanceID), 0);
  vec4 form = texelFetch(uAt, ivec2(1, gl_InstanceID), 0);
  vec4 turn = texelFetch(uAt, ivec2(2, gl_InstanceID), 0);
  vec2 along = turn.xy, across = vec2(-turn.y, turn.x);
  vec2 off = along * position.x * form.x + across * position.z * form.y;
  vec3 at = place.xyz + vec3(off.x, dot(turn.zw, off), off.y);
  vAt = position.xz;
  // Softness below 0: the shadow of a lamp, which pales towards its far end.
  vLook = vec3(form.z, abs(form.w), step(form.w, 0.0));
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
}`;

const fragmentShader = /* glsl */ `
varying vec2 vAt; varying vec3 vLook;
void main() {
  float r = length(vAt);
  float dark = vLook.x * (1.0 - smoothstep(vLook.y, 1.0, r));
  dark *= 1.0 - vLook.z * 0.75 * smoothstep(-0.7, 1.0, vAt.x);
  if (dark < 0.004) discard;
  gl_FragColor = vec4(0.0, 0.0, 0.0, dark);
}`;

interface Kept {
  /** Height and darkness of the body oval, smoothed: stairs must not make it flicker. */
  y: number;
  level: number;
}

const eye = new Vector3();
const pelvis = new Vector3(),
  head = new Vector3();
const ankles = [new Vector3(), new Vector3()],
  balls = [new Vector3(), new Vector3()];
const FEET = [
  ['foot_l', 'ball_l'],
  ['foot_r', 'ball_r'],
] as const;

/** A rig of somebody in a car or on a bike: the vehicle has the shade. */
const inVehicle = (name: string) =>
  name.startsWith('drive:') || name.startsWith('ride:');

/** In this scene and seen; undefined: it left every scene. */
function shown(object: Object3D, scene: Object3D): boolean | undefined {
  if (!object.parent) return undefined;
  let at: Object3D | null = object;
  while (at && at !== scene) {
    if (!at.visible || inVehicle(at.name)) return false;
    at = at.parent;
  }
  return at === scene;
}

export class ContactShade {
  readonly mesh: Mesh;
  /** Quads of the last picture. */
  count = 0;
  private readonly data = new Float32Array(CAPACITY * FLOATS);
  private readonly texture = new DataTexture(
    this.data,
    TEXELS,
    CAPACITY,
    RGBAFormat,
    FloatType,
  );
  private readonly kept = new WeakMap<ShadeBody, Kept>();
  private readonly oval: BodyOval = { a: 0, b: 0, alpha: 0, lying: 0 };
  private readonly plane: Plane = { gx: 0, gz: 0, rough: 0 };
  private readonly cast: LampCast = { dx: 1, dz: 0, length: 0, alpha: 0 };
  private before = 0;
  private dt = 0;

  constructor(
    private readonly lamps: readonly Lamp[] = [],
    private readonly now: () => number = () => performance.now() / 1000,
  ) {
    this.texture.minFilter = this.texture.magFilter = NearestFilter;
    this.texture.needsUpdate = true;
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute(
      'position',
      new Float32BufferAttribute(
        [-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1],
        3,
      ),
    );
    geometry.setIndex([0, 2, 1, 0, 3, 2]);
    geometry.instanceCount = 0;
    const material = new ShaderMaterial({
      name: 'contact-shade',
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      uniforms: { uAt: { value: this.texture } },
      vertexShader,
      fragmentShader,
    });
    this.mesh = new Mesh(geometry, material);
    this.mesh.name = 'contact-shade';
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    // After the ground sheets and the floors, before glass.
    this.mesh.renderOrder = 1.8;
    this.mesh.layers.set(1); // like the grass, left out of the water mirror
    // Everybody has moved and every matrix is new: the quads of this very picture.
    this.mesh.onBeforeRender = (_r, scene, camera, _g, used) => {
      if (used === material) this.update(scene, camera);
    };
  }

  /** Writes a quad under everything that stands in `scene`, seen from `camera`. */
  update(scene: Object3D, camera: Camera): void {
    const now = this.now();
    this.dt = Math.min(Math.max(now - this.before, 0), 0.1);
    this.before = now;
    this.count = 0;
    eye.setFromMatrixPosition(camera.matrixWorld);
    for (const body of shadeBodies) {
      const seen = shown(body.group, scene);
      // Thrown out of the world and not disposed: it comes back when it moves again.
      if (seen === undefined) shadeBodies.delete(body);
      else if (seen && body.ready !== false) this.person(body);
    }
    for (const [group, size] of vehicles) {
      const seen = group.parent ? this.visible(group, scene) : undefined;
      if (seen === undefined) vehicles.delete(group);
      else if (seen) this.vehicle(group, size);
    }
    (this.mesh.geometry as InstancedBufferGeometry).instanceCount = this.count;
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as ShaderMaterial).dispose();
    this.texture.dispose();
  }

  /** The quads for tests: place, half sizes and darkness. */
  quads(): { x: number; y: number; z: number; a: number; dark: number }[] {
    const d = this.data;
    return Array.from({ length: this.count }, (_, i) => ({
      x: d[i * FLOATS]!,
      y: d[i * FLOATS + 1]!,
      z: d[i * FLOATS + 2]!,
      a: d[i * FLOATS + 4]!,
      dark: d[i * FLOATS + 6]!,
    }));
  }

  private visible(object: Object3D, scene: Object3D): boolean {
    let at: Object3D | null = object;
    while (at && at !== scene) {
      if (!at.visible) return false;
      at = at.parent;
    }
    return at === scene;
  }

  private put(
    x: number,
    y: number,
    z: number,
    a: number,
    b: number,
    dark: number,
    soft: number,
    dx: number,
    dz: number,
    gx = 0,
    gz = 0,
  ): void {
    if (dark < 0.004 || this.count >= CAPACITY) return;
    const o = this.count * FLOATS,
      d = this.data;
    d[o] = x;
    d[o + 1] = y + OVER;
    d[o + 2] = z;
    d[o + 4] = a;
    d[o + 5] = b;
    d[o + 6] = dark;
    d[o + 7] = soft;
    d[o + 8] = dx;
    d[o + 9] = dz;
    d[o + 10] = gx;
    d[o + 11] = gz;
    this.count += 1;
  }

  private person(body: ShadeBody): void {
    if (!body.joint('pelvis', pelvis) || !body.joint('head', head)) return;
    const near = 1 - ramp(FADE, FAR, pelvis.distanceTo(eye));
    if (near <= 0) return;
    const e = body.group.matrixWorld.elements;
    const base = e[13]!;
    const ground = body.ground;
    const under = (x: number, z: number) => {
      const y = ground?.(x, z, base);
      return y === undefined || Math.abs(y - base) > 0.35 ? base : y;
    };
    // Which way the body looks (−Z of the group).
    const fx = -e[8]!,
      fz = -e[10]!;
    let lowest = Infinity,
      mx = 0,
      mz = 0;
    for (let i = 0; i < 2; i += 1) {
      const ankle = ankles[i]!,
        ball = balls[i]!;
      if (!body.joint(FEET[i]![0], ankle)) return;
      if (!body.joint(FEET[i]![1], ball)) ball.copy(ankle);
      mx += ankle.x / 2;
      mz += ankle.z / 2;
      let dx = ball.x - ankle.x,
        dz = ball.z - ankle.z,
        long = Math.hypot(dx, dz);
      // A foot that points down has no direction of its own: that of the body.
      if (long < 0.04) {
        dx = fx;
        dz = fz;
        long = Math.hypot(dx, dz) || 1;
      }
      dx /= long;
      dz /= long;
      const x = ankle.x + (ball.x - ankle.x) * 0.6,
        z = ankle.z + (ball.z - ankle.z) * 0.6;
      const y = under(x, z);
      const lift = Math.max(0, Math.min(ankle.y - y - ANKLE, ball.y - y - BALL));
      lowest = Math.min(lowest, lift);
      const f = footShade(lift);
      this.put(
        x,
        y,
        z,
        0.19 * f.size,
        0.115 * f.size,
        f.alpha * near,
        0.3,
        dx,
        dz,
      );
    }
    // Carried, thrown high or on somebody's shoulders: nothing below.
    if (lowest > 0.8) return;

    let ax = head.x - mx,
      az = head.z - mz;
    const reach = Math.hypot(ax, az);
    const mid = under((pelvis.x + mx) / 2, (pelvis.z + mz) / 2);
    const o = bodyShade(pelvis.y - mid, head.y - mid, reach, this.oval);
    if (reach > 0.05) {
      ax /= reach;
      az /= reach;
    } else {
      ax = fx;
      az = fz;
    }
    const x = ((pelvis.x + mx) / 2) * (1 - o.lying) + ((head.x + mx) / 2) * o.lying,
      z = ((pelvis.z + mz) / 2) * (1 - o.lying) + ((head.z + mz) / 2) * o.lying;
    const y = under(x, z);
    const p = groundPlane(
      y,
      under(x + ax * o.a * 0.7, z + az * o.a * 0.7),
      under(x - ax * o.a * 0.7, z - az * o.a * 0.7),
      under(x + az * o.b * 0.7, z - ax * o.b * 0.7),
      under(x - az * o.b * 0.7, z + ax * o.b * 0.7),
      ax,
      az,
      o.a * 0.7,
      o.b * 0.7,
      this.plane,
    );
    // Over an edge it shrinks and pales: no shade in the air.
    const edge = ramp(0.03, 0.14, p.rough);
    let kept = this.kept.get(body);
    if (!kept) this.kept.set(body, (kept = { y, level: 1 - edge }));
    const follow = 1 - Math.exp(-this.dt * 18);
    kept.level += (1 - edge - kept.level) * follow;
    kept.y =
      Math.abs(y - kept.y) > 0.4 ? y : kept.y + (y - kept.y) * follow;
    const small = 0.55 + 0.45 * kept.level;
    this.put(
      x,
      Math.max(kept.y, y),
      z,
      o.a * small,
      o.b * small,
      o.alpha * (0.45 + 0.55 * kept.level) * near,
      0,
      ax,
      az,
      p.gx,
      p.gz,
    );

    if (body.group.name !== 'player-body') return;
    const c = lampCast(mx, mid, mz, this.lamps, this.cast);
    this.put(
      mx + c.dx * (c.length / 2),
      mid,
      mz + c.dz * (c.length / 2),
      c.length / 2 + 0.25,
      0.27,
      c.alpha * ramp(0.15, 0.6, c.length) * near,
      -0.25,
      c.dx,
      c.dz,
    );
  }

  private vehicle(group: Object3D, [length, width]: readonly [number, number]) {
    const e = group.matrixWorld.elements;
    const x = e[12]!,
      y = e[13]!,
      z = e[14]!;
    const near = 1 - ramp(FAR, FAR * 2, Math.hypot(x - eye.x, z - eye.z));
    // Forward of a vehicle is its +X; its up says how the ground lies.
    const long = Math.hypot(e[0]!, e[2]!) || 1;
    const up = Math.max(e[5]!, 0.5);
    this.put(
      x,
      y,
      z,
      length / 2,
      width / 2,
      0.66 * near,
      0.45,
      e[0]! / long,
      e[2]! / long,
      -e[4]! / up,
      -e[6]! / up,
    );
  }
}
