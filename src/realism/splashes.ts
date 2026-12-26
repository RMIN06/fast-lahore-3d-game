import * as THREE from 'three';
import { onRing, onSplash, waterAt } from '../fx/water';
import type { Splash, SplashKind } from '../fx/water';
import {
  FINISH_GLSL,
  look,
  LOOK_GLSL,
  square,
  veil,
  withLook,
} from './rain-look';
import type { Veil } from './rain-look';

// Water that a foot, a wheel or a falling body throws up (src/fx/water.ts asks
// for it). The graphics chip works out where every drop is; here they are only
// born, in a ring of fixed size.

const BEADS = 900,
  RINGS = 64;

interface Kind {
  beads: number;
  /** Big soft pieces of a sheet of water. */
  sheets: number;
  out: readonly [number, number];
  up: readonly [number, number];
  size: number;
  rings: number;
}
/** Speeds in m/s for strength 1. */
const KINDS: Record<SplashKind, Kind> = {
  foot: {
    beads: 22,
    sheets: 3,
    out: [0.5, 1.9],
    up: [0.7, 2.3],
    size: 0.008,
    rings: 2,
  },
  wheel: {
    beads: 54,
    sheets: 12,
    out: [1.6, 5.2],
    up: [1.2, 4],
    size: 0.013,
    rings: 1,
  },
  drop: {
    beads: 6,
    sheets: 0,
    out: [0.1, 0.5],
    up: [0.6, 1.3],
    size: 0.005,
    rings: 1,
  },
  boat: {
    beads: 5,
    sheets: 0,
    out: [0.2, 0.6],
    up: [0.3, 0.7],
    size: 0.005,
    rings: 1,
  },
  fall: {
    beads: 80,
    sheets: 14,
    out: [0.8, 3.4],
    up: [1.2, 4.2],
    size: 0.013,
    rings: 3,
  },
};

const BEAD_VERTEX = /* glsl */ `
attribute vec4 from; attribute vec4 go; attribute vec2 kind;
varying vec2 vAt; varying float vA; varying float vSheet; varying vec3 vC;
${LOOK_GLSL}
void main(){
  float t = uClock - from.w, lasts = go.w;
  vSheet = kind.y;
  float drag = vSheet > 0.5 ? 2.6 : 0.7, part = (1.0 - exp(-drag * t)) / drag;
  vec3 v = go.xyz * exp(-drag * t) + vec3(0.0, -9.8 * t, 0.0);
  vec3 p = from.xyz + go.xyz * part + vec3(0.0, -4.9 * t * t, 0.0);
  bool gone = t < 0.0 || t > lasts || p.y < from.y - 0.03;
  vec3 toEye = uEye - p; float far = length(toEye);
  float life = clamp(t / lasts, 0.0, 1.0);
  vAt = vec2(position.x, position.y * 2.0 - 1.0);
  vA = (vSheet > 0.5 ? 0.3 * (1.0 - life) * smoothstep(0.0, 0.12, life) : 0.8 * (1.0 - life * life)) * smoothstep(0.25, 0.7, far);
  vC = gone ? vec3(0.0) : dropLight(p) * (vSheet > 0.5 ? 0.92 : 1.05);
  vec3 way = normalize(v + 1e-4), side = normalize(cross(way, toEye));
  float size = vSheet > 0.5 ? kind.x * (1.0 + life * 3.4) : max(kind.x, far * uPixel * 0.9);
  if (vSheet <= 0.5) vA *= min(1.0, pow(kind.x / size, 0.7));
  float tall = vSheet > 0.5 ? size * 1.25 : size + length(v) * 0.009;
  p += side * vAt.x * size + way * vAt.y * tall;
  gl_Position = gone ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const BEAD_FRAGMENT = /* glsl */ `
varying vec2 vAt; varying float vA; varying float vSheet; varying vec3 vC;
void main(){
  float r = length(vAt), a = vSheet > 0.5 ? pow(max(0.0, 1.0 - r), 1.4) * (0.7 + 0.5 * sin(vAt.x * 9.0 + vAt.y * 4.0) * sin(vAt.y * 13.0)) : smoothstep(1.0, 0.45, r);
  gl_FragColor = vec4(vC, max(0.0, a) * vA);
${FINISH_GLSL}
}`;
const RING_VERTEX = /* glsl */ `
attribute vec4 from; attribute vec2 size; varying vec2 vAt; varying float vLife; varying vec3 vC;
${LOOK_GLSL}
void main(){
  float t = uClock - from.w; vLife = t / size.y;
  vAt = vec2(position.x, position.y * 2.0 - 1.0);
  vec3 p = from.xyz + vec3(vAt.x, 0.0, vAt.y) * size.x;
  vC = dropLight(p);
  gl_Position = vLife < 0.0 || vLife > 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const RING_FRAGMENT = /* glsl */ `
varying vec2 vAt; varying float vLife; varying vec3 vC;
void main(){
  // Bright on one side of each wave and dark on the other; never the same all round.
  float r = length(vAt), run = sqrt(vLife) * 0.92, off = r - run;
  float turn = atan(vAt.y, vAt.x);
  off += 0.012 * sin(turn * 3.0 + run * 5.0) + 0.007 * sin(turn * 7.0);
  float wave = sin(off * 46.0) * exp(-abs(off) * 8.0) * (1.0 - vLife) * (1.0 - vLife) * smoothstep(1.0, 0.8, r) * smoothstep(run + 0.14, run + 0.02, r);
  wave *= 0.55 + 0.45 * sin(turn + 0.8) * sin(turn * 2.0 + 0.3);
  float bright = step(0.0, wave);
  gl_FragColor = vec4(mix(vec3(0.01), vC, bright), abs(wave) * mix(0.3, 0.42, bright));
${FINISH_GLSL}
}`;

const list = (count: number, size: number) => {
  const a = new THREE.InstancedBufferAttribute(
    new Float32Array(count * size).fill(-1e4),
    size,
  );
  a.setUsage(THREE.DynamicDrawUsage);
  return a;
};
const between = ([a, b]: readonly [number, number]) =>
  a + (b - a) * Math.random();

export class Splashes {
  readonly group = new THREE.Group();
  private readonly beads: Veil;
  private readonly rings: Veil;
  private readonly from = list(BEADS, 4);
  private readonly go = list(BEADS, 4);
  private readonly kind = list(BEADS, 2);
  private readonly ringFrom = list(RINGS, 4);
  private readonly ringSize = list(RINGS, 2);
  private bead = 0;
  private ring = 0;
  /** Until when something still flies (clock of the rain). */
  private busy = -1;
  private readonly off: (() => void)[];

  constructor() {
    this.group.name = 'rain';
    const g = square(),
      r = square();
    g.setAttribute('from', this.from);
    g.setAttribute('go', this.go);
    g.setAttribute('kind', this.kind);
    g.instanceCount = BEADS;
    r.setAttribute('from', this.ringFrom);
    r.setAttribute('size', this.ringSize);
    r.instanceCount = RINGS;
    this.beads = veil(
      g,
      {
        uniforms: withLook(),
        vertexShader: BEAD_VERTEX,
        fragmentShader: BEAD_FRAGMENT,
      },
      34,
    );
    this.rings = veil(
      r,
      {
        uniforms: withLook(),
        vertexShader: RING_VERTEX,
        fragmentShader: RING_FRAGMENT,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      },
      29,
    );
    this.group.add(this.rings, this.beads);
    this.group.visible = false;
    this.off = [
      onSplash((s) => this.splash(s)),
      onRing((s) => this.oneRing(s, 0, s.strength, 1.4)),
    ];
  }

  private oneRing(s: Splash, wait: number, radius: number, long: number) {
    const i = this.ring;
    this.ring = (i + 1) % RINGS;
    const now = look.uClock.value;
    this.ringFrom.setXYZW(i, s.x, s.y + 0.012, s.z, now + wait);
    this.ringSize.setXY(i, radius, long);
    this.ringFrom.needsUpdate = this.ringSize.needsUpdate = true;
    this.busy = Math.max(this.busy, now + wait + long);
  }

  private splash(s: Splash) {
    const k = KINDS[s.kind],
      now = look.uClock.value,
      force = 0.45 + 0.6 * s.strength,
      aimed = Math.hypot(s.dx, s.dz) > 0.01,
      to = Math.atan2(s.dz, s.dx);
    const count = Math.round(
        (k.beads + k.sheets) * Math.min(1, 0.4 + s.strength * 0.6),
      ),
      sheets = Math.round((k.sheets * count) / (k.beads + k.sheets));
    for (let n = 0; n < count; n += 1) {
      const i = this.bead;
      this.bead = (i + 1) % BEADS;
      const sheet = n < sheets;
      // Aimed water flies as a fan to that side.
      const a = aimed
        ? to + (Math.random() - 0.5) * 1.5
        : (n / count) * Math.PI * 2 * 5 + Math.random();
      const out = between(k.out) * force,
        up = between(k.up) * force * (sheet ? 0.8 : 1);
      this.from.setXYZW(
        i,
        s.x + Math.cos(a) * 0.05,
        s.y + 0.01,
        s.z + Math.sin(a) * 0.05,
        now + Math.random() * 0.05,
      );
      this.go.setXYZW(
        i,
        Math.cos(a) * out,
        up,
        Math.sin(a) * out,
        sheet ? 0.55 : 0.25 + up * 0.24,
      );
      this.kind.setXY(
        i,
        sheet
          ? 0.045 + k.size * 7 * s.strength
          : k.size * (0.45 + Math.random()),
        sheet ? 1 : 0,
      );
    }
    this.from.needsUpdate = this.go.needsUpdate = this.kind.needsUpdate = true;
    // Rings run over water, not over stones that are only wet.
    const pool = waterAt(s.x, s.z, s.y).puddle;
    for (let n = 0; n < k.rings && pool > 0.25; n += 1)
      this.oneRing(
        s,
        n * 0.12,
        (0.28 + 0.5 * s.strength) * (1 + n * 0.25),
        0.9 + s.strength * 0.4,
      );
    this.busy = Math.max(this.busy, now + 1.6);
  }

  update(): void {
    this.group.visible = look.uClock.value < this.busy;
  }

  dispose(): void {
    for (const off of this.off) off();
    for (const m of [this.beads, this.rings]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
