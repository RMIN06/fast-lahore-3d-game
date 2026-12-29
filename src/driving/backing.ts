import * as THREE from 'three';
import { fxPlay } from '../fx/sound';
import type { Motion } from './motion';
import type { VehicleSpec } from './specs';

// Going backwards: lines on the ground behind the car show where it will go with
// the wheels as they are now, red near, then yellow, then green, and a sensor in
// the bumper beeps faster the nearer something is. One mesh; nothing is written
// into buffers while driving, the bend is made while drawing.

/** The lines begin and end so far behind the bumper (m). */
const FROM = 0.25,
  TO = 4.4;
/** Half the width of a line (m). */
const THICK = 0.035;
/** Red ends and yellow ends here (m). */
export const NEAR = 0.8,
  MIDDLE = 1.9;
/** Nothing is told about what is farther away (m). */
export const HEARS = 2.4;

/** Seconds between two beeps for a gap (m); undefined: silence. */
export function beepEvery(gap: number): number | undefined {
  if (gap >= HEARS) return undefined;
  return gap < 0.4 ? 0.12 : 0.18 + 0.27 * (gap - 0.4);
}

/** 1/radius of the way of the back axle, left is positive (1/m). */
export const bendOf = (spec: VehicleSpec, steer: number): number =>
  Math.tan(steer) / (spec.front - spec.rear);

/**
 * Where the car will be `far` metres on its way back: a point beside the middle
 * of its back axle, in the frame it has now. The same as in the shader.
 */
export function wayBack(
  spec: VehicleSpec,
  bend: number,
  far: number,
  beside: number,
): [number, number] {
  const turn = far * bend;
  const along = Math.abs(turn) < 1e-3 ? far : Math.sin(turn) / bend,
    aside =
      Math.abs(turn) < 1e-3 ? (far * turn) / 2 : (1 - Math.cos(turn)) / bend;
  return [
    spec.rear - along - beside * Math.sin(turn),
    -aside + beside * Math.cos(turn),
  ];
}

/** Two long lines and three across: (metres behind the bumper, side −1..1, across the line). */
function lines(): THREE.BufferGeometry {
  const at: number[] = [],
    index: number[] = [];
  const quad = (points: readonly (readonly [number, number, number])[]) => {
    const n = at.length / 3;
    points.forEach((p) => at.push(...p));
    index.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
  };
  const PIECES = 14;
  for (const side of [-1, 1])
    for (let i = 0; i < PIECES; i += 1) {
      const a = FROM + ((TO - FROM) * i) / PIECES,
        b = FROM + ((TO - FROM) * (i + 1)) / PIECES;
      quad([
        [a, side, -1],
        [a, side, 1],
        [b, side, -1],
        [b, side, 1],
      ]);
    }
  for (const [far, wide] of [
    [NEAR, 1],
    [MIDDLE, 0.34],
    [TO - THICK, 0.34],
  ] as const)
    for (const side of wide === 1 ? [0] : [-1, 1])
      // Short ticks inwards, and a whole line where it gets tight.
      quad(
        [
          [far - THICK, side || -1, 0],
          [far + THICK, side || -1, 0],
          [far - THICK, side ? side * (1 - wide) : 1, 0],
          [far + THICK, side ? side * (1 - wide) : 1, 0],
        ].map(([a, b, c]) => [a!, b!, c!] as const),
      );
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  return g;
}

export class Backing {
  private shows = 0;
  private wait = 0;
  private look = 0;
  /** Free way behind the bumper (m). */
  gap = HEARS;
  private readonly bend = { value: 0 };
  private readonly size = { value: new THREE.Vector4() };
  private readonly ink = { value: 0 };
  readonly mesh = new THREE.Mesh(
    lines(),
    new THREE.ShaderMaterial({
      name: 'backing-lines',
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      uniforms: { uBend: this.bend, uSize: this.size, uInk: this.ink },
      vertexShader: `uniform float uBend; uniform vec4 uSize; varying vec2 vAt;
        void main() {
          // uSize: back axle, bumper behind it, half the width, half a line.
          float far = position.x + uSize.y, beside = position.y * uSize.z + position.z * uSize.w;
          float turn = far * uBend;
          float along = abs(turn) < 1e-3 ? far : sin(turn) / uBend;
          float aside = abs(turn) < 1e-3 ? far * turn * 0.5 : (1.0 - cos(turn)) / uBend;
          vAt = position.xz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(uSize.x - along - beside * sin(turn), 0.045, -aside + beside * cos(turn), 1.0);
        }`,
      fragmentShader: `uniform float uInk; varying vec2 vAt;
        void main() {
          vec3 ink = vAt.x < ${NEAR + THICK} ? vec3(0.95, 0.12, 0.08) : vAt.x < ${MIDDLE + THICK} ? vec3(1.0, 0.66, 0.1) : vec3(0.2, 0.85, 0.42);
          gl_FragColor = vec4(ink, uInk * smoothstep(${TO.toFixed(1)} + 0.2, ${(TO - 1.4).toFixed(1)}, vAt.x) * (1.0 - 0.5 * abs(vAt.y)));
          #include <colorspace_fragment>
        }`,
    }),
  );

  constructor() {
    this.mesh.name = 'backing-lines';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.rotation.order = 'YXZ';
    this.mesh.renderOrder = 3;
  }

  /**
   * @param on it goes backwards with somebody at the wheel.
   * @param free the way behind the bumper, asked a few times a second.
   */
  update(m: Motion, on: boolean, dt: number, free: () => number): void {
    const { spec } = m;
    const car = spec.kind !== 'bike';
    this.shows += (Number(on && car) - this.shows) * (1 - Math.exp(-7 * dt));
    this.mesh.visible = this.shows > 0.02;
    if (!on || !car) {
      this.wait = this.look = 0;
      this.gap = HEARS;
    }
    if (!this.mesh.visible) return;
    this.ink.value = 0.85 * this.shows;
    this.bend.value = bendOf(spec, m.steer);
    this.size.value.set(
      spec.rear,
      spec.half[0] + spec.mid + spec.rear,
      spec.half[1],
      THICK,
    );
    this.mesh.position.set(m.x, m.y, m.z);
    this.mesh.rotation.set(m.bank, m.yaw, m.slope);
    if (!on || !car) return;
    this.look -= dt;
    if (this.look <= 0) {
      this.look = 0.08;
      this.gap = free();
    }
    this.wait -= dt;
    const every = beepEvery(this.gap);
    if (every === undefined || this.wait > 0) return;
    this.wait = every;
    fxPlay('fx-drive-park', {
      at: [m.worldX(-spec.half[0], 0), m.y + 0.8, m.worldZ(-spec.half[0], 0)],
      gain: 0.7,
    });
  }

  hide(): void {
    this.shows = this.wait = this.look = 0;
    this.mesh.visible = false;
  }
  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
