import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  Color,
  ConeGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  FogExp2,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshBasicMaterial,
  Scene,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { Camera, Object3D } from 'three';
import { air, FAST_NOISE_GLSL } from '../../../realism/atmosphere';
import { lampLight, mergeLamps } from '../../../realism/lamps';
import type { LampPoint } from '../../../realism/lamps';
import { season, sunAt } from '../../../systems/time';
import type { Vec3 } from '../../types';

// The evening of "Lost in the fog": some minutes after sunset, all lamps on.
// The fog is deep blue between the lamps and glows round each of them, as real
// fog does. No new light: the lamps and the torch are the ones of the campus;
// what shines in the air is drawn here with two draw calls.

/** How far under the horizon the sun stands in each round (degrees). */
export const SUN_DOWN = [4, 4.5, 5] as const;
/** Noon and the last minute of the day. */
const NOON = 12.5 * 60,
  LATE = 24 * 60 - 1;

/** The minute of this evening when the sun stands so many degrees under the horizon. */
export function eveningMinute(down: number, day = season.day): number {
  let a = NOON,
    b = LATE;
  while (b - a > 0.05) {
    const m = (a + b) / 2;
    if (sunAt(m, day).elevationDeg > -down) a = m;
    else b = m;
  }
  return (a + b) / 2;
}

/** All lamp posts outdoors, read from the glow that the campus draws round them. */
export function lampsOf(from: Object3D): LampPoint[] {
  let top = from;
  while (top.parent) top = top.parent;
  const glow = top.getObjectByName('lamp-glow') as Mesh | undefined;
  const spot = glow?.geometry.getAttribute('spot');
  if (!spot) return [];
  const out: LampPoint[] = [];
  // The fourth number is 0 for a globe; the pools on the ground come after them.
  for (let i = 0; i < spot.count; i += 1)
    if (spot.getW(i) === 0)
      out.push([spot.getX(i), spot.getY(i), spot.getZ(i)]);
  return mergeLamps(out);
}

/** Direction (yaw) with the most lamps to look at, for the first picture. */
export function bestView(lamps: readonly LampPoint[], from: Vec3): number {
  let best = 0,
    most = -1;
  for (let i = 0; i < 24; i += 1) {
    const yaw = (i / 24) * Math.PI * 2;
    let sum = 0;
    for (const [x, , z] of lamps) {
      const dx = x - from[0],
        dz = z - from[2],
        d = Math.hypot(dx, dz);
      if (d < 5 || d > 48) continue;
      const ahead = (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / d;
      // Those in the middle of the picture count most.
      if (ahead > 0.8) sum += (ahead - 0.8) / (1 + d * 0.04);
    }
    if (sum > most) {
      most = sum;
      best = yaw;
    }
  }
  return best;
}

/** Colour of the fog where no lamp stands: the last blue of the day. */
const DUSK = [
  [0.052, 0.074, 0.122],
  [0.043, 0.062, 0.106],
  [0.034, 0.051, 0.09],
] as const;
/** Share of the sky's light that is left on ground and people. */
const DIM = [0.5, 0.45, 0.4] as const;
/** One sees until this share of the light is scattered away (systems/weather.ts). */
const EXTINCTION = 3.9;
/** Zain's torch and the glints of his things come after the lamps. */
const EXTRA = 4;
const BEAM = 9,
  BEAM_EDGE = 0.86,
  TORCH = 1.9;

const HALO_VERTEX = /* glsl */ `
attribute vec4 spot; // place; 0 lamp, 1 torch, 2 glint
uniform vec4 uLampLight; uniform vec4 uPower[4]; uniform float uThick;
varying vec2 vAt; varying float vKind; varying float vLight; varying vec3 vPlace;
void main() {
  vKind = spot.w;
  float d = distance(cameraPosition, spot.xyz);
  float wide = vKind < 0.5 ? 6.5 : vKind < 1.5 ? 2.4 : 0.55;
  vAt = position.xy * wide;
  // Much of the light that fog scatters goes on ahead: a lamp is seen farther than a wall.
  vLight = exp(-uThick * 0.4 * d);
  if (vKind < 0.5) {
    vLight *= uLampLight.x * smoothstep(0.5, 6.0, d);
    float pNear = 1e12, pOn = 1.0;
    for (int i = 0; i < 4; i++) {
      vec2 pTo = uPower[i].xy - spot.xz; float pD = dot(pTo, pTo);
      if (uPower[i].w > 0.5 && pD < pNear) { pNear = pD; pOn = uPower[i].z; }
    }
    vLight *= pOn;
  }
  vec4 p = viewMatrix * vec4(spot.xyz, 1.0);
  p.xy += vAt;
  // From close by one sees the thing itself.
  if (vKind > 1.5) vLight *= smoothstep(2.0, 11.0, d);
  else if (vKind > 0.5) vLight *= 0.3 + 0.7 * smoothstep(2.0, 12.0, d);
  vPlace = (vec4(p.xyz, 0.0) * viewMatrix).xyz + cameraPosition;
  gl_Position = spot.y < -500.0 || vLight < 0.006 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * p;
}`;
const HALO_FRAGMENT = /* glsl */ `
uniform float uClock, uGround;
varying vec2 vAt; varying float vKind; varying float vLight; varying vec3 vPlace;
${FAST_NOISE_GLSL}
void main() {
  float r = length(vAt);
  vec3 light;
  if (vKind < 0.5) {
    float rim = max(1.0 - r / 6.5, 0.0);
    rim *= rim;
    // Under the hood of the lantern hangs a cone of lit fog.
    float below = smoothstep(0.42, 0.95, -vAt.y / max(r, 0.05)) * exp(-r * 0.28);
    float wisp = 0.62 + 0.76 * nValue(vec2(vPlace.x + vPlace.z, vPlace.y * 1.6) * 0.55 + vec2(uClock * 0.11, -uClock * 0.05));
    light = vec3(1.0, 0.55, 0.21) * (0.27 / (1.0 + r * r * 0.9) + 0.13 * below) * rim * wisp
      + vec3(1.0, 0.76, 0.45) * exp(-r * r * 9.0) * 0.8;
  } else if (vKind < 1.5) {
    float rim = max(1.0 - r / 2.4, 0.0);
    float ray = exp(-abs(vAt.y) * 26.0) * exp(-abs(vAt.x) * 2.2);
    light = vec3(0.82, 0.93, 1.0) * rim * rim * (0.42 / (1.0 + r * r * 14.0) + 1.6 * exp(-r * r * 190.0) + 0.16 * ray);
  } else {
    float rim = max(1.0 - r / 0.55, 0.0);
    light = vec3(1.0, 0.82, 0.5) * rim * rim * rim * (0.22 + 0.12 * sin(uClock * 2.2));
  }
  // It fades out over the ground and is not cut by it.
  if (vKind < 0.5) light *= smoothstep(-0.3, 1.9, vPlace.y - uGround);
  gl_FragColor = vec4(light * vLight, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const BEAM_VERTEX = /* glsl */ `
varying vec3 vPoint;
void main() {
  vec4 at = modelMatrix * vec4(position, 1.0);
  vPoint = at.xyz;
  gl_Position = projectionMatrix * viewMatrix * at;
}`;
/** Eight looks along the ray: how much torch light the fog sends back from there. */
const BEAM_FRAGMENT = /* glsl */ `
uniform vec4 uTorch; uniform vec4 uTorchDir; uniform float uThick, uGround, uClock;
varying vec3 vPoint;
${FAST_NOISE_GLSL}
void main() {
  vec3 ray = normalize(vPoint - cameraPosition);
  float reach = ${BEAM.toFixed(1)} + distance(cameraPosition, uTorch.xyz);
  if (ray.y < -0.001) reach = min(reach, (uGround - cameraPosition.y) / ray.y);
  float start = max(0.0, dot(uTorch.xyz - cameraPosition, ray) - 0.4), sum = 0.0, leap = max(reach - start, 0.0) / 8.0;
  for (int i = 0; i < 8; i++) {
    vec3 p = cameraPosition + ray * (start + leap * (float(i) + 0.5));
    vec3 to = p - uTorch.xyz;
    float d = length(to), aim = dot(to / max(d, 0.01), uTorchDir.xyz);
    float wisp = 0.55 + 0.9 * nValue(p.xz * 0.9 + vec2(uClock * 0.2, p.y * 1.7));
    sum += smoothstep(uTorchDir.w, 0.985, aim) * wisp * exp(-uThick * d) / (1.0 + d * d * 0.16);
  }
  gl_FragColor = vec4(vec3(0.8, 0.9, 1.0) * sum * leap * uThick * 0.42 * step(0.01, uTorch.w), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const FAR = -1000;

/** Sky, fog, halos and torch while the game runs; `dispose` gives everything back. */
export class Evening {
  readonly lamps: readonly LampPoint[];
  /** How far one sees now and soon (m). */
  private sight: number;
  private goal: number;
  private pace = 1;
  private round = 0;
  private readonly scene: Scene | undefined;
  private readonly halos: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly beam: Mesh<ConeGeometry, ShaderMaterial>;
  private readonly hook: Mesh;
  private readonly spot: InstancedBufferAttribute;
  private readonly thick = { value: 0.1 };
  private readonly clock = { value: 0 };
  private readonly low = { value: 0 };
  private readonly colour = new Color(...DUSK[0]);
  private readonly next = new Color();
  private dim: number = DIM[0];
  private readonly kept: { env: number; fog: Color; thick: number } | undefined;
  private readonly at = new Vector3(0, FAR, 0);
  private readonly dir = new Vector3(0, 0, -1);
  private readonly down = new Vector3(0, -1, 0);
  /** Whoever stands close is not blinded: share of the torch. */
  soft = 1;
  /** The torch in the hand is on. */
  torch = true;

  constructor(parent: Group, sight: number) {
    this.sight = this.goal = sight;
    let top: Object3D = parent;
    while (top.parent) top = top.parent;
    this.scene = top instanceof Scene ? top : undefined;
    this.lamps = lampsOf(parent);
    const n = this.lamps.length,
      spot = new Float32Array((n + EXTRA) * 4);
    this.lamps.forEach(([x, y, z], i) => spot.set([x, y, z, 0], i * 4));
    for (let i = 0; i < EXTRA; i += 1)
      spot.set([0, FAR, 0, i ? 2 : 1], (n + i) * 4);
    this.spot = new InstancedBufferAttribute(spot, 4).setUsage(
      DynamicDrawUsage,
    );
    const g = new InstancedBufferGeometry();
    g.setAttribute(
      'position',
      new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
    );
    g.setAttribute('spot', this.spot);
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.instanceCount = n + EXTRA;
    const shine = {
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    } as const;
    this.halos = new Mesh(
      g,
      new ShaderMaterial({
        ...shine,
        name: 'fog-halos',
        uniforms: {
          uNoise: air.uNoise,
          uLampLight: lampLight,
          uPower: air.uPower,
          uThick: this.thick,
          uClock: this.clock,
          uGround: this.low,
        },
        vertexShader: HALO_VERTEX,
        fragmentShader: HALO_FRAGMENT,
      }),
    );
    this.halos.name = 'fog-halos';
    this.halos.renderOrder = 12;
    const wide = Math.tan(Math.acos(BEAM_EDGE)) * BEAM;
    this.beam = new Mesh(
      new ConeGeometry(wide, BEAM, 24)
        // Its point lies in the hand, it opens downwards.
        .translate(0, -BEAM / 2, 0),
      new ShaderMaterial({
        ...shine,
        name: 'fog-beam',
        // Seen from inside as well; what stands in it is lit by the torch itself.
        side: BackSide,
        depthTest: false,
        uniforms: {
          uNoise: air.uNoise,
          uTorch: air.uTorch,
          uTorchDir: air.uTorchDir,
          uThick: this.thick,
          uClock: this.clock,
          uGround: this.low,
        },
        vertexShader: BEAM_VERTEX,
        fragmentShader: BEAM_FRAGMENT,
      }),
    );
    this.beam.name = 'fog-beam';
    this.beam.renderOrder = 13;
    // The sky is written by the campus whenever the weather moves. This empty
    // triangle is drawn first of all and puts the evening of the game over it.
    const nothing = new BufferGeometry();
    nothing.setAttribute(
      'position',
      new Float32BufferAttribute(new Float32Array(9), 3),
    );
    this.hook = new Mesh(
      nothing,
      new MeshBasicMaterial({ colorWrite: false, depthWrite: false }),
    );
    this.hook.name = 'fog-evening';
    this.hook.renderOrder = -1e6;
    this.hook.onBeforeRender = () => this.paint();
    for (const m of [this.halos, this.beam, this.hook]) {
      m.frustumCulled = false;
      parent.add(m);
    }
    const fog = this.fog;
    if (this.scene && fog)
      this.kept = {
        env: this.scene.environmentIntensity,
        fog: fog.color.clone(),
        thick: fog.density,
      };
  }
  private get fog() {
    const fog = this.scene?.fog;
    return fog instanceof FogExp2 ? fog : undefined;
  }

  /** A new round: darker and thicker. */
  setRound(round: number, sight: number) {
    this.round = Math.min(2, Math.max(0, round));
    this.see(sight, 1.6);
  }
  /** The fog opens or closes in about so many seconds. */
  see(sight: number, seconds: number) {
    this.goal = sight;
    this.pace = 3 / Math.max(0.05, seconds);
  }
  /** At once, for the first picture. */
  seeNow(sight: number) {
    this.sight = this.goal = sight;
  }
  get seen() {
    return this.sight;
  }

  /** The torch of the player: at the right hand, where the eye looks. */
  hold(feet: Vec3, camera: Camera, yaw: number) {
    const { at, dir } = this;
    this.low.value = feet[1];
    if (!this.torch) {
      air.uTorch.value.set(0, FAR, 0, 0);
      this.beam.visible = false;
      return;
    }
    camera.getWorldDirection(dir);
    // A hand does not point at the sky, nor at one's own feet.
    dir.y = Math.max(-0.5, Math.min(0.35, dir.y)) - 0.04;
    dir.normalize();
    at.set(
      feet[0] + Math.cos(yaw) * 0.26 - Math.sin(yaw) * 0.3,
      feet[1] + 1.22,
      feet[2] - Math.sin(yaw) * 0.26 - Math.cos(yaw) * 0.3,
    );
    this.shine();
  }
  private shine() {
    const { at, dir, beam } = this;
    air.uTorch.value.set(at.x, at.y, at.z, TORCH * this.soft);
    air.uTorchDir.value.set(dir.x, dir.y, dir.z, BEAM_EDGE);
    beam.visible = true;
    beam.position.copy(at);
    beam.quaternion.setFromUnitVectors(this.down, dir);
  }
  /** Zain's torch: a white star in the fog. */
  friend(x: number, y: number, z: number, on = true) {
    this.put(0, x, on ? y : FAR, z);
  }
  /** A thing of his glints; `on` false: it has been found. */
  glint(i: number, x: number, y: number, z: number, on: boolean) {
    this.put(1 + i, x, on ? y : FAR, z);
  }
  private put(i: number, x: number, y: number, z: number) {
    this.spot.setXYZ(this.lamps.length + i, x, y, z);
    this.spot.needsUpdate = true;
  }

  update(dt: number) {
    this.clock.value += dt;
    const k = 1 - Math.exp(-dt * this.pace);
    // Fog opens by its thickness, which is one over the sight.
    this.sight = 1 / (1 / this.sight + (1 / this.goal - 1 / this.sight) * k);
    const slow = 1 - Math.exp(-dt * 1.2);
    this.colour.lerp(this.next.fromArray(DUSK[this.round]!), slow);
    this.dim += (DIM[this.round]! - this.dim) * slow;
    this.thick.value = EXTINCTION / this.sight;
  }

  private paint() {
    const { fog, scene, colour } = this;
    if (!fog || !scene) return;
    fog.color.copy(colour);
    fog.density = this.thick.value;
    air.uWeather.value.x = this.thick.value;
    air.uHorizon.value.copy(colour);
    air.uMiddle.value.copy(colour).multiplyScalar(0.86);
    air.uZenith.value.copy(colour).multiplyScalar(0.68);
    scene.environmentIntensity = this.dim;
  }

  dispose() {
    for (const m of [this.halos, this.beam, this.hook]) {
      m.removeFromParent();
      m.geometry.dispose();
      (m.material as ShaderMaterial).dispose();
    }
    const { kept, scene, fog } = this;
    // The campus paints its own sky again with its next change; until then this one.
    if (!kept || !scene || !fog) return;
    scene.environmentIntensity = kept.env;
    fog.color.copy(kept.fog);
    fog.density = kept.thick;
  }
}
