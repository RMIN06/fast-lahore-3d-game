import type { BufferGeometry } from 'three';
import { LEGS, SHADES } from './people-wear';
import { headCloth, shoesOf } from './people-socks';

// Clothes that move a little: the hem of a kameez trails behind the legs, swings on
// when somebody stops, opens a little in a turn and stirs in the wind.
//
// The rule that keeps everybody covered: cloth only ever moves away from the body and
// level with the ground, never towards it and never up. How far is told by the place on
// the body at rest, so that all layers of one place go together and nothing that is worn
// underneath can come through. The scarf stays as it lies. The shader does the moving;
// here are the shares of every vertex, made once, and the few numbers of one person.

/** Hanging free for so long below the waist, cloth has all of its swing (m). */
const FREE = 0.5;
/** Waistbands end this far below the top of the trousers (m). */
const BAND = 0.08;
/** Loose legs of a shalwar move this much of what a hem does. */
const LEG_SHARE = 0.4;
/** A leg narrower than this at the shin is no loose one (radius, m). */
const LOOSE = 0.072;
/** Sleeves begin this far from the middle (m). */
const SLEEVE = [0.34, 0.4] as const;
/** No hem goes further out than this (m). */
export const MOST = 0.06;

/** The first of the four texels behind the bones that nobody else uses. */
export const CLOTH_AT = 59 * 16;
const X = (CLOTH_AT / 4) % 16,
  Y = Math.floor(CLOTH_AT / 64);

const share = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t ** 1.4);

/**
 * Writes into `wear` how much a vertex may move (z, of 255) and which way is out
 * (w, of a full turn). Skin, shoes, scarf and everything above the waist stay at zero.
 */
export function markCloth(geometry: BufferGeometry): void {
  const at = geometry.getAttribute('position').array;
  const mask = geometry.getAttribute('mask').array;
  const wear = geometry.getAttribute('wear').array as Uint8Array;
  const isShoe = shoesOf(geometry);
  const isScarf = headCloth(geometry);
  const n = at.length / 3;
  let top = 0,
    hem = 9,
    x = 0,
    z = 0,
    many = 0;
  const still = (v: number) =>
    mask[v * 4 + 1]! > 127 ||
    wear[v * 4 + 1] === SHADES ||
    isShoe(v) ||
    isScarf(v);
  const isLeg = (v: number) => wear[v * 4 + 1] === LEGS;
  const isShin = (v: number) => at[v * 3 + 1]! > 0.14 && at[v * 3 + 1]! < 0.3;
  for (let v = 0; v < n; v += 1) {
    if (still(v)) continue;
    const y = at[v * 3 + 1]!;
    if (!isLeg(v)) hem = Math.min(hem, y);
    else {
      top = Math.max(top, y);
      if (isShin(v)) {
        x += Math.abs(at[v * 3]!);
        z += at[v * 3 + 2]!;
        many += 1;
      }
    }
  }
  if (!many) return;
  x /= many;
  z /= many;
  let wide = 0;
  for (let v = 0; v < n; v += 1)
    if (!still(v) && isLeg(v) && isShin(v))
      wide += Math.hypot(Math.abs(at[v * 3]!) - x, at[v * 3 + 2]! - z) / many;
  const waist = top - BAND;
  for (let v = 0; v < n; v += 1) {
    if (still(v)) continue;
    const px = at[v * 3]!,
      y = at[v * 3 + 1]!,
      pz = at[v * 3 + 2]!;
    let much: number, way: number;
    if (isLeg(v)) {
      // Under the shirt nothing moves; below its hem it begins slowly.
      if (wide < LOOSE) continue;
      much = LEG_SHARE * share((hem - y) / 0.3);
      way = Math.atan2(pz - z, px - Math.sign(px) * x);
    } else {
      const sleeve = (Math.abs(px) - SLEEVE[0]) / (SLEEVE[1] - SLEEVE[0]);
      much = share((waist - y) / FREE) * (1 - Math.min(Math.max(sleeve, 0), 1));
      way = Math.atan2(pz, px);
    }
    wear[v * 4 + 2] = Math.round(much * 255);
    wear[v * 4 + 3] = Math.round(((way / Math.PI / 2 + 1) % 1) * 255);
  }
}

/** After `skinning_vertex`: out of the body, level with the ground. */
export const CLOTH_VERTEX = /* glsl */ `
  #ifdef USE_SKINNING
    if (wear.z > 0.5) {
      vec4 trail = texelFetch(boneTexture, ivec2(${X}, ${Y}), 0); // behind left and right leg, aside, all round
      float turn = wear.w * ${((Math.PI * 2) / 255).toFixed(6)};
      vec2 outward = vec2(cos(turn), sin(turn));
      float far = max(dot(outward, vec2(trail.z, mix(trail.x, trail.y, smoothstep(-0.08, 0.08, position.x)))), 0.0) + trail.w;
      if (far > 0.0) {
        far *= 1.0 + 0.3 * sin(3.0 * turn + 11.0 * position.y + texelFetch(boneTexture, ivec2(${X + 1}, ${Y}), 0).x);
        vec3 there = mat3(skinMatrix) * vec3(outward.x, 0.0, outward.y);
        transformed.xz += there.xz * min(far, ${MOST.toFixed(3)}) * wear.z / 255.0;
      }
    }
  #endif`;

/** The same for tests and tools: how far a point goes, from the shares, the way out as the bones turn it, and the numbers of the person. */
export function clothStep(
  numbers: ArrayLike<number>,
  much: number,
  way: number,
  x: number,
  y: number,
): number {
  if (!much) return 0;
  const turn = (way / 255) * Math.PI * 2;
  const t = Math.min(Math.max((x + 0.08) / 0.16, 0), 1);
  const right = t * t * (3 - 2 * t);
  const back = numbers[0]! * (1 - right) + numbers[1]! * right;
  const far =
    (Math.max(Math.cos(turn) * numbers[2]! + Math.sin(turn) * back, 0) +
      numbers[3]!) *
    (1 + 0.3 * Math.sin(3 * turn + 11 * y + numbers[4]!));
  return (Math.min(far, MOST) * much) / 255;
}

// ---------------------------------------------------------------- one person

/** Wind over the ground (m/s, x and z); zero while the player is indoors. */
export const breeze = { x: 0, z: 0 };
/** For pictures and measuring: with `still` nothing swings. */
export const drapes = { still: false };

/** How stiffly cloth comes back (1/s), and how soon it stops swinging. */
const RATE = 10,
  DAMP = 0.38;
/** A leg that moves at 1 m/s leaves the cloth so far behind (m). */
const LEG = 0.016;
/** Air at 1 m/s takes it along so far, and never further than `BLOWN` (m). */
const DRAG = 0.011,
  BLOWN = 0.034;
/** A turn of 1 rad/s opens a hem so far (m). */
const OPENS = 0.004;
const STEP = 1 / 90;

/** Never more than `most`, and nearly itself while small. */
const soft = (x: number, most: number): number => x / (1 + Math.abs(x) / most);
const within = (x: number, most: number): number =>
  x > most ? most : x < -most ? -most : x;

export class Drape {
  /** Left, right and aside: place and speed of three swings. */
  private readonly at = new Float32Array(3);
  private readonly speed = new Float32Array(3);
  private readonly goal = new Float32Array(3);
  private readonly knees = new Float32Array(2);
  private flare = 0;
  private phase: number;
  private seen = false;
  private on = 0;

  constructor(seed = 0) {
    this.phase = seed * 6.28;
  }

  /** Somebody was put elsewhere: nothing swings from before. */
  forget(): void {
    this.seen = false;
  }

  /**
   * `left` and `right`: knees in front of or behind the hips, in the axes of the body
   * (z, m). `aside` and `back`: the air that meets the body there (m/s). `spin` in rad/s,
   * `wanted` 0 (still) to 1.
   */
  update(
    dt: number,
    left: number,
    right: number,
    aside: number,
    back: number,
    spin: number,
    wanted: number,
  ): void {
    if (dt <= 0) return;
    if (drapes.still) wanted = 0;
    const { at, speed, goal, knees } = this;
    this.on += (wanted - this.on) * (1 - Math.exp(-dt / 0.12));
    const pace = Math.hypot(aside, back);
    for (let i = 0; i < 2; i += 1) {
      const z = i ? right : left;
      const v = this.seen ? within((z - knees[i]!) / dt, 5) : 0;
      knees[i] = z;
      goal[i] = soft(back * DRAG, BLOWN) - v * LEG;
    }
    goal[2] = soft(aside * DRAG, BLOWN);
    this.seen = true;
    for (let left_ = Math.min(dt, 0.1); left_ > 1e-6; left_ -= STEP) {
      const h = Math.min(left_, STEP);
      for (let i = 0; i < 3; i += 1) {
        speed[i]! +=
          ((goal[i]! - at[i]!) * RATE * RATE - 2 * DAMP * RATE * speed[i]!) * h;
        at[i]! += speed[i]! * h;
      }
    }
    this.flare +=
      (Math.min(Math.abs(spin) * OPENS, 0.02) - this.flare) *
      (1 - Math.exp(-dt / 0.15));
    this.phase = (this.phase - dt * (1.6 + 1.3 * Math.min(pace, 7))) % 6.283185;
  }

  /** Behind left and right leg, aside, all round (m), and where the folds are. */
  write(out: Float32Array, at: number): void {
    const { on } = this;
    for (let i = 0; i < 3; i += 1)
      out[at + i] = on < 0.004 ? 0 : soft(this.at[i]!, MOST) * on;
    // Aside there are the hands.
    out[at + 2]! *= 0.6;
    out[at + 3] = on < 0.004 ? 0 : this.flare * on;
    out[at + 4] = this.phase;
  }
}
