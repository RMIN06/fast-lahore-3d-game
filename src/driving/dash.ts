import * as THREE from 'three';
import type { Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { air } from '../realism/atmosphere';
import { BUILD } from './cut';
import type { VehicleSpec } from './specs';

// Inside a car at night: the dials shine and leave a little light on dashboard,
// wheel, hands and knees; the lamps of the road shine in through the windows, and
// their patches wander over seats and roof as one drives past. All of it lives in
// the materials of these things; the scene gets no new light.

/** Where the light comes from (world) and how strong it is. */
const uDash = { value: new THREE.Vector4(0, -1000, 0, 0) };
/** From the world into the frame of the car one sits in. */
const uInCar = { value: new THREE.Matrix4() };
/** Its windows: lower and upper edge, half its width, and how dark it is outside. */
const uShell = { value: new THREE.Vector4(0, 0, 0, 0) };
/** Front window, back window and the post between the doors, along the car. */
const uPosts = { value: new THREE.Vector3() };
/** The two lamps of the road that give most, in the frame of the car. */
const uStreet = {
  value: [new THREE.Vector4(), new THREE.Vector4()] as [
    THREE.Vector4,
    THREE.Vector4,
  ],
};

let asked = false;
export const dashOff = (): void => {
  uDash.value.w = uShell.value.w = 0;
};
/** Once per picture: nobody has sat in a car since the last time. */
export function dashRests(): void {
  if (!asked) dashOff();
  asked = false;
}

/** The night, 0..1: outside by the sun, in a basement nearly always. */
export const darkness = (y: number): number =>
  Math.max(1 - air.uDay.value, y < -1 ? 0.75 : 0);

const spot = new THREE.Vector4();
/** Puts the two strongest lamps of `lamps` (world, w: strength) into `out`. */
export function pickStreet(
  lamps: readonly THREE.Vector4[],
  toCar: THREE.Matrix4,
  out: readonly [THREE.Vector4, THREE.Vector4],
): void {
  out[0].w = out[1].w = 0;
  let first = 0,
    second = 0;
  for (const l of lamps) {
    if (l.w <= 0) continue;
    const { w } = l;
    spot.copy(l);
    spot.w = 1;
    spot.applyMatrix4(toCar);
    const d = spot.x ** 2 + spot.y ** 2 + spot.z ** 2;
    // Under the car, or its light ends before it gets here.
    if (spot.y < 1.2 || d > 196) continue;
    const gives = (w * (1 - d / 196) ** 2) / (d + 1.2);
    if (gives > first) {
      out[1].copy(out[0]);
      second = first;
      first = gives;
      out[0].set(spot.x, spot.y, spot.z, w);
    } else if (gives > second) {
      second = gives;
      out[1].set(spot.x, spot.y, spot.z, w);
    }
  }
}

/**
 * Lets a material catch the light of the dials and of the street.
 * @param roofed it is always inside: lamps reach it only through the windows.
 * @param share GLSL: how much of it; for what has an outside as well.
 */
export function catchesDash<M extends THREE.MeshStandardMaterial>(
  m: M,
  roofed = false,
  share = '1.0',
): M {
  if (roofed) m.defines = { ...m.defines, LAMP_SHARE: '0.15' };
  const before = m.onBeforeCompile,
    key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    Object.assign(s.uniforms, { uDash, uInCar, uShell, uPosts, uStreet });
    s.fragmentShader = s.fragmentShader
      .replace(
        'void main() {',
        'uniform vec4 uDash, uShell, uStreet[2]; uniform mat4 uInCar; uniform vec3 uPosts;\nvoid main() {',
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        #ifdef USE_FOG
        if (uDash.w > 0.0) {
          vec3 dashTo = uDash.xyz - vFogWorld;
          float dashD = dot(dashTo, dashTo);
          float dashOn = max(0.0, 0.35 + 0.65 * dot(inverseTransformDirection(normal, viewMatrix), dashTo * inversesqrt(dashD + 1e-5)));
          reflectedLight.directDiffuse += (${share}) * (diffuseColor.rgb + 0.012) * vec3(0.72, 0.9, 1.0) * uDash.w * dashOn / (0.07 + 1.5 * dashD);
        }
        if (uShell.w > 0.0) {
          vec3 inP = (uInCar * vec4(vFogWorld, 1.0)).xyz;
          if (abs(inP.z) < uShell.z + 0.02 && inP.y > 0.05 && inP.y < uShell.y + 0.1 && inP.x < uPosts.x + 0.9 && inP.x > uPosts.y - 0.3) {
            vec3 inN = mat3(uInCar) * inverseTransformDirection(normal, viewMatrix);
            // What the sky and the pale roof give back: enough to see where things are.
            vec3 inside = vec3(0.5, 0.62, 0.8) * (0.05 + 0.03 * inN.y);
            for (int i = 0; i < 2; i++) {
              if (uStreet[i].w <= 0.0) break;
              vec3 to = uStreet[i].xyz - inP;
              float d2 = dot(to, to);
              // Through which window does it come in?
              float across = (sign(to.z) * uShell.z - inP.z) / (abs(to.z) < 1e-3 ? 1e-3 : to.z);
              float along = ((to.x > 0.0 ? uPosts.x : uPosts.y) - inP.x) / (abs(to.x) < 1e-3 ? 1e-3 : to.x);
              if (along < 0.0) along = 0.0;
              vec3 hole = inP + to * min(across, along);
              float pane = smoothstep(uShell.x - 0.03, uShell.x + 0.05, hole.y) * smoothstep(uShell.y + 0.02, uShell.y - 0.07, hole.y);
              if (across < along) pane *= smoothstep(0.04, 0.09, abs(hole.x - uPosts.z));
              float fade = 1.0 - min(1.0, d2 / 196.0);
              inside += vec3(1.0, 0.72, 0.43) * (0.12 + 0.88 * pane) * uStreet[i].w * fade * fade * 15.0 / (d2 + 1.2) * max(0.0, dot(inN, to) * inversesqrt(d2) * 0.75 + 0.25);
            }
            reflectedLight.directDiffuse += (${share}) * (diffuseColor.rgb + 0.03) * inside * uShell.w;
          }
        }
        #endif`,
      );
  };
  m.customProgramCacheKey = () => `${key}|inside`;
  return m;
}

const PX = 512,
  /** Under the dials on the same sheet: the middle of the dashboard. */
  DEEP = 640;
/** Highest number on the dial (km/h). */
const MOST = 140;
/** Needle at 0 and at the end, from straight up (rad). */
const FROM = -2.2,
  TO = 2.2;

function face(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = PX;
  canvas.height = DEEP;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#050607';
  c.fillRect(0, 0, PX, DEEP);
  const r = PX / 4;
  [0, 1].forEach((n) => {
    const x = r + n * r * 2,
      steps = n ? 8 : 7;
    const glow = c.createRadialGradient(x, r, r * 0.2, x, r, r * 0.96);
    glow.addColorStop(0, '#0b1a22');
    glow.addColorStop(0.85, '#12303c');
    glow.addColorStop(1, '#050607');
    c.fillStyle = glow;
    c.beginPath();
    c.arc(x, r, r * 0.96, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#dff6ff';
    c.fillStyle = '#e8faff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `600 ${n ? 26 : 23}px sans-serif`;
    for (let i = 0; i <= steps * 2; i += 1) {
      const a = FROM + ((TO - FROM) * i) / (steps * 2),
        big = i % 2 === 0,
        s = Math.sin(a),
        k = -Math.cos(a);
      c.lineWidth = big ? 5 : 2.5;
      c.beginPath();
      c.moveTo(x + s * r * 0.9, r + k * r * 0.9);
      c.lineTo(
        x + s * r * (big ? 0.78 : 0.83),
        r + k * r * (big ? 0.78 : 0.83),
      );
      c.stroke();
      if (big)
        c.fillText(
          String(n ? i / 2 : (i / 2) * (MOST / steps)),
          x + s * r * 0.6,
          r + k * r * 0.6,
        );
    }
  });
  middle(c, PX / 2, DEEP - PX / 2);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** The middle: a clock without hands would lie, so only keys and scales glow here. */
function middle(c: CanvasRenderingContext2D, top: number, high: number): void {
  const amber = '#ffb45e',
    pale = '#bfeaf5';
  c.lineCap = 'round';
  // A radio with its scale, and a row of keys.
  c.fillStyle = '#08181f';
  c.fillRect(26, top + 18, PX - 52, 118);
  c.strokeStyle = c.fillStyle = pale;
  c.font = '600 26px sans-serif';
  c.textAlign = 'center';
  c.lineWidth = 3;
  for (let i = 0; i <= 20; i += 1) {
    const x = 60 + i * 19.6,
      big = i % 5 === 0;
    c.beginPath();
    c.moveTo(x, top + 84);
    c.lineTo(x, top + (big ? 62 : 72));
    c.stroke();
    if (big) c.fillText(String(88 + i), x, top + 42);
  }
  c.fillStyle = amber;
  c.fillRect(60 + 7 * 19.6 - 3, top + 56, 6, 38);
  for (let i = 0; i < 6; i += 1) {
    c.fillStyle = '#16333d';
    c.fillRect(48 + i * 72, top + 102, 56, 22);
    c.fillStyle = pale;
    c.fillRect(66 + i * 72, top + 111, 20, 4);
  }
  // Two knobs: cold to warm, and how much air.
  for (const [n, x] of [
    [0, PX * 0.24],
    [1, PX * 0.76],
  ] as const) {
    const y = top + high * 0.66,
      r = 58;
    for (let i = 0; i <= 8; i += 1) {
      const a = Math.PI * (0.8 + (i / 8) * 1.4);
      c.lineWidth = 4 + (n ? i * 0.9 : 3);
      c.strokeStyle = n ? pale : i < 4 ? '#6fb8ff' : i > 4 ? '#ff7a4a' : pale;
      c.beginPath();
      c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      c.lineTo(x + Math.cos(a) * (r + 13), y + Math.sin(a) * (r + 13));
      c.stroke();
    }
    c.strokeStyle = '#27424b';
    c.lineWidth = 5;
    c.beginPath();
    c.arc(x, y, 40, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = amber;
    c.lineWidth = 6;
    const a = Math.PI * (n ? 1.15 : 1.5);
    c.beginPath();
    c.moveTo(x + Math.cos(a) * 18, y + Math.sin(a) * 18);
    c.lineTo(x + Math.cos(a) * 36, y + Math.sin(a) * 36);
    c.stroke();
  }
  // The hazard lamps between them.
  c.strokeStyle = '#ff5a4a';
  c.lineWidth = 6;
  c.lineJoin = 'round';
  c.beginPath();
  const y = top + high * 0.64;
  c.moveTo(PX / 2, y - 26);
  c.lineTo(PX / 2 + 28, y + 22);
  c.lineTo(PX / 2 - 28, y + 22);
  c.closePath();
  c.stroke();
}

/** A sheet of the picture `face`: its part from `v0` to `v1`. */
function sheet(w: number, h: number, v0: number, v1: number) {
  const g = new THREE.PlaneGeometry(w, h),
    uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i += 1) uv.setY(i, v0 + (v1 - v0) * uv.getY(i));
  return g;
}

/** The two dials of one car, with needles that tell the truth. */
export class Dials {
  readonly group = new THREE.Group();
  private readonly face = new THREE.MeshBasicMaterial({ map: face() });
  private readonly red = new THREE.MeshBasicMaterial({ color: 0xff5a1f });
  private readonly plate: THREE.BufferGeometry;
  private readonly hand = new THREE.PlaneGeometry(0.0032, 0.048).translate(
    0,
    0.018,
    0,
  );
  private readonly needles: THREE.Mesh[] = [];
  private readonly from = new THREE.Vector3();

  constructor(
    private readonly spec: VehicleSpec,
    private readonly to: Object3D,
  ) {
    const [sx, , sz] = spec.seat;
    this.group.position.set(
      sx + 0.53 - 0.047,
      BUILD[spec.kind]!.belt - 0.03,
      sz,
    );
    // Its face to the driver and a little up.
    this.group.rotation.order = 'YXZ';
    this.group.rotation.set(-0.3, -Math.PI / 2, 0);
    this.group.updateMatrix();
    // The middle of the dashboard is one mesh with them: upright, before its panel (cabin.ts).
    const dials = sheet(0.24, 0.12, 1 - PX / 2 / DEEP, 1),
      panel = sheet(0.235, 0.176, 0, 1 - PX / 2 / DEEP);
    panel.rotateY(-Math.PI / 2);
    panel.translate(sx + 0.53 - 0.048, BUILD[spec.kind]!.belt - 0.205, 0);
    panel.applyMatrix4(this.group.matrix.clone().invert());
    this.plate = mergeGeometries([dials, panel]);
    dials.dispose();
    panel.dispose();
    this.group.add(new THREE.Mesh(this.plate, this.face));
    for (const x of [-0.06, 0.06]) {
      const needle = new THREE.Mesh(this.hand, this.red);
      needle.position.set(x, 0, 0.002);
      this.needles.push(needle);
      this.group.add(needle);
    }
    to.add(this.group);
  }

  /** @param turns 0..1 of the engine. @param lit the lamps of the car are on. */
  set(speed: number, turns: number, lit: boolean): void {
    const night = lit ? darkness(this.to.matrixWorld.elements[13]!) : 0;
    const at = (k: number) =>
      -(FROM + (TO - FROM) * Math.min(1, Math.max(0, k)));
    this.needles[0]!.rotation.z = at((speed * 3.6) / MOST);
    this.needles[1]!.rotation.z = at(turns);
    this.face.color.setScalar(0.3 + 1.15 * night);
    this.red.color.setHex(0xff5a1f).multiplyScalar(0.4 + 0.9 * night);
  }

  /**
   * Their light on everything round them, and that of the street through the
   * windows; only in the car one sits in. @param lit the dials are on.
   */
  shine(lit = true): void {
    asked = true;
    this.from.set(0, 0.03, 0.09);
    this.group.updateWorldMatrix(true, false);
    this.group.localToWorld(this.from);
    const night = darkness(this.from.y);
    uDash.value.set(
      this.from.x,
      this.from.y,
      this.from.z,
      lit ? 0.24 * night : 0,
    );
    const { half } = this.spec,
      b = BUILD[this.spec.kind]!;
    uInCar.value.copy(this.to.matrixWorld).invert();
    uShell.value.set(b.belt, b.roof, half[1] - 0.06, night);
    uPosts.value.set(
      (b.base[0] + b.top[0]) / 2,
      (b.base[2] + b.top[2]) / 2,
      b.door[1],
    );
    pickStreet(air.uLamps.value, uInCar.value, uStreet.value);
  }

  dispose(): void {
    dashOff();
    this.group.removeFromParent();
    this.face.map?.dispose();
    this.face.dispose();
    this.red.dispose();
    this.plate.dispose();
    this.hand.dispose();
  }
}
