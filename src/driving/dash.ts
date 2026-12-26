import * as THREE from 'three';
import type { Object3D } from 'three';
import { air } from '../realism/atmosphere';
import { BUILD } from './cut';
import type { VehicleSpec } from './specs';

// At night the dials of a car shine: two round ones behind the wheel, and a
// little of their light on dashboard, wheel, hands and knees. It lives only in
// the materials of these things; the scene gets no new light.

/** Where the light comes from (world) and how strong it is. */
const uDash = { value: new THREE.Vector4(0, -1000, 0, 0) };

export const dashOff = (): void => void (uDash.value.w = 0);

/** Lets a material catch the light of the dials. */
export function catchesDash<M extends THREE.MeshStandardMaterial>(m: M): M {
  const before = m.onBeforeCompile,
    key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    s.uniforms.uDash = uDash;
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', 'uniform vec4 uDash;\nvoid main() {')
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        #ifdef USE_FOG
        if (uDash.w > 0.0) {
          vec3 dashTo = uDash.xyz - vFogWorld;
          float dashD = dot(dashTo, dashTo);
          float dashOn = max(0.0, 0.35 + 0.65 * dot(inverseTransformDirection(normal, viewMatrix), dashTo * inversesqrt(dashD + 1e-5)));
          reflectedLight.directDiffuse += (diffuseColor.rgb + 0.012) * vec3(0.72, 0.9, 1.0) * uDash.w * dashOn / (0.07 + 1.5 * dashD);
        }
        #endif`,
      );
  };
  m.customProgramCacheKey = () => `${key}|dash`;
  return m;
}

const PX = 512;
/** Highest number on the dial (km/h). */
const MOST = 140;
/** Needle at 0 and at the end, from straight up (rad). */
const FROM = -2.2,
  TO = 2.2;

function face(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = PX;
  canvas.height = PX / 2;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#050607';
  c.fillRect(0, 0, PX, PX / 2);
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
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** The two dials of one car, with needles that tell the truth. */
export class Dials {
  readonly group = new THREE.Group();
  private readonly face = new THREE.MeshBasicMaterial({ map: face() });
  private readonly red = new THREE.MeshBasicMaterial({ color: 0xff5a1f });
  private readonly plate = new THREE.PlaneGeometry(0.24, 0.12);
  private readonly hand = new THREE.PlaneGeometry(0.0032, 0.048).translate(
    0,
    0.018,
    0,
  );
  private readonly needles: THREE.Mesh[] = [];
  private readonly from = new THREE.Vector3();

  constructor(spec: VehicleSpec, to: Object3D) {
    const [sx, , sz] = spec.seat;
    this.group.position.set(
      sx + 0.53 - 0.047,
      BUILD[spec.kind]!.belt - 0.03,
      sz,
    );
    // Its face to the driver and a little up.
    this.group.rotation.order = 'YXZ';
    this.group.rotation.set(-0.3, -Math.PI / 2, 0);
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
    const night = lit ? 1 - air.uDay.value : 0;
    const at = (k: number) =>
      -(FROM + (TO - FROM) * Math.min(1, Math.max(0, k)));
    this.needles[0]!.rotation.z = at((speed * 3.6) / MOST);
    this.needles[1]!.rotation.z = at(turns);
    this.face.color.setScalar(0.3 + 0.9 * night);
    this.red.color.setHex(0xff5a1f).multiplyScalar(0.4 + 0.9 * night);
  }

  /** Their light on everything round them; only in the car one sits in. */
  shine(): void {
    this.from.set(0, 0.03, 0.09);
    this.group.updateWorldMatrix(true, false);
    this.group.localToWorld(this.from);
    uDash.value.set(
      this.from.x,
      this.from.y,
      this.from.z,
      0.15 * (1 - air.uDay.value),
    );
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
