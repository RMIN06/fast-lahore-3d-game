import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three';
import type { Camera } from 'three';
import type { ClassStage } from './stage';

// A computer gives up: sparks that fly, fall and jump on the desk, and smoke
// that rises. Everything is made once; a crash only starts it again.

const SPARKS = 90,
  PUFFS = 44;
const G = 9.81;

const hot = new Color('#fff3c4'),
  warm = new Color('#ff8a1f'),
  cold = new Color('#3a0b00'),
  now = new Color();
const spot = new Vector3(),
  size = new Vector3(),
  turn = new Quaternion(),
  place = new Matrix4(),
  room = new Quaternion(),
  view = new Vector3(),
  wide = new Vector3();
/** Half as thick as a spark looks (m). */
const THICK = 0.0021;

export class Crash {
  private readonly at = new Float32Array(SPARKS * 3);
  private readonly speed = new Float32Array(SPARKS * 3);
  private readonly life = new Float32Array(SPARKS);
  private readonly lines: Mesh | undefined;
  private readonly smoke: InstancedMesh | undefined;
  private readonly puffs = Array.from({ length: PUFFS }, () => ({
    x: 0,
    y: 0,
    z: 0,
    t: -1,
    long: 1,
    side: 0,
  }));
  /** Smoke still comes out of it (s). */
  private burns = 0;
  private wait = 0;
  private readonly from = new Vector3();

  constructor(
    stage: ClassStage,
    /** Height of the desk (m). */
    private readonly desk: number,
    private readonly random: () => number,
  ) {
    if (typeof document === 'undefined') return;
    const g = stage.own(new BufferGeometry());
    for (const name of ['position', 'color'])
      g.setAttribute(
        name,
        new BufferAttribute(new Float32Array(SPARKS * 9), 3).setUsage(
          DynamicDrawUsage,
        ),
      );
    this.lines = new Mesh(
      g,
      stage.own(
        new MeshBasicMaterial({
          vertexColors: true,
          side: DoubleSide,
          blending: AdditiveBlending,
          transparent: true,
          depthWrite: false,
          toneMapped: false,
        }),
      ),
    );
    this.lines.frustumCulled = false;
    this.lines.visible = false;
    this.lines.name = 'sparks';
    this.smoke = stage.own(
      new InstancedMesh(
        stage.own(new PlaneGeometry(1, 1)),
        stage.own(
          new MeshBasicMaterial({
            map: stage.own(puff()),
            transparent: true,
            depthWrite: false,
            color: '#8d8f96',
          }),
        ),
        PUFFS,
      ),
    );
    this.smoke.frustumCulled = false;
    this.smoke.count = 0;
    this.smoke.name = 'smoke';
    stage.frame.add(this.lines, this.smoke);
  }

  /** Sparks from here, smoke for a while. */
  start(x: number, y: number, z: number) {
    this.from.set(x, y, z);
    this.burns = 3.4;
    this.wait = 0.1;
    this.burst(SPARKS);
  }
  /** A few more, later. */
  burst(count: number) {
    const { at, speed, life, from, random: r } = this;
    let n = 0;
    for (let i = 0; i < SPARKS && n < count; i += 1) {
      if (life[i]! > 0) continue;
      n += 1;
      const a = r() * Math.PI * 2,
        fast = 0.7 + r() * r() * 2.6;
      at[i * 3] = from.x + (r() - 0.5) * 0.2;
      at[i * 3 + 1] = from.y + (r() - 0.5) * 0.05;
      at[i * 3 + 2] = from.z;
      speed[i * 3] = Math.cos(a) * fast * 0.8;
      speed[i * 3 + 1] = 0.5 + Math.abs(Math.sin(a)) * fast;
      // Mostly towards the player, but never as far as the eyes.
      speed[i * 3 + 2] = (r() - 0.25) * 1.15;
      life[i] = 0.35 + r() * 0.75;
    }
  }

  update(dt: number, camera: Camera, yaw: number) {
    // Always turned to the camera; the frame of the room is turned as well.
    turn
      .copy(camera.quaternion)
      .premultiply(room.setFromAxisAngle(spot.set(0, 1, 0), -yaw));
    view.set(0, 0, 1).applyQuaternion(turn);
    this.fly(dt);
    this.rise(dt);
  }

  private fly(dt: number) {
    const { lines, at, speed, life } = this;
    if (!lines) return;
    const p = lines.geometry.getAttribute('position') as BufferAttribute,
      c = lines.geometry.getAttribute('color') as BufferAttribute;
    let any = false;
    for (let i = 0; i < SPARKS; i += 1) {
      const k = i * 3;
      if (life[i]! <= 0) {
        // All corners in one place: nothing to see.
        for (let j = 0; j < 3; j += 1) p.setXYZ(i * 3 + j, 0, -9, 0);
        continue;
      }
      any = true;
      life[i]! -= dt;
      speed[k + 1]! -= G * dt;
      for (let j = 0; j < 3; j += 1) at[k + j]! += speed[k + j]! * dt;
      if (at[k + 1]! < this.desk + 0.003 && speed[k + 1]! < 0) {
        at[k + 1] = this.desk + 0.003;
        speed[k + 1]! *= -0.42;
        speed[k]! *= 0.7;
        speed[k + 2]! *= 0.7;
      }
      // A thin arrow that looks at the camera: bright in front, dark behind.
      const tail = 0.02;
      wide
        .set(speed[k]!, speed[k + 1]!, speed[k + 2]!)
        .cross(view)
        .setLength(THICK);
      p.setXYZ(
        i * 3,
        at[k]! + wide.x,
        at[k + 1]! + wide.y,
        at[k + 2]! + wide.z,
      );
      p.setXYZ(
        i * 3 + 1,
        at[k]! - wide.x,
        at[k + 1]! - wide.y,
        at[k + 2]! - wide.z,
      );
      p.setXYZ(
        i * 3 + 2,
        at[k]! - speed[k]! * tail,
        at[k + 1]! - speed[k + 1]! * tail,
        at[k + 2]! - speed[k + 2]! * tail,
      );
      const l = Math.max(0, life[i]!);
      if (l > 0.4) now.lerpColors(warm, hot, Math.min(1, (l - 0.4) / 0.4));
      else now.lerpColors(cold, warm, l / 0.4);
      c.setXYZ(i * 3, now.r, now.g, now.b);
      c.setXYZ(i * 3 + 1, now.r, now.g, now.b);
      c.setXYZ(i * 3 + 2, now.r * 0.25, now.g * 0.2, now.b * 0.1);
    }
    if (any || lines.visible) p.needsUpdate = c.needsUpdate = true;
    lines.visible = any;
  }

  private rise(dt: number) {
    const { smoke, puffs, from, random: r } = this;
    if (!smoke) return;
    if (this.burns > 0) {
      this.burns -= dt;
      this.wait -= dt;
      const free = this.wait <= 0 && puffs.find((p) => p.t < 0);
      if (free) {
        this.wait = this.burns > 2.6 ? 0.035 : 0.08 + r() * 0.05;
        free.x = from.x + (r() - 0.5) * 0.3;
        free.y = from.y + 0.02;
        free.z = from.z + 0.02 + r() * 0.05;
        free.t = 0;
        free.long = 2 + r() * 1.4;
        free.side = (r() - 0.5) * 0.16;
      }
    }
    let n = 0;
    for (const p of puffs) {
      if (p.t < 0) continue;
      p.t += dt;
      const k = p.t / p.long;
      if (k >= 1) {
        p.t = -1;
        continue;
      }
      // Thin at the start, thin at the end: the size does what alpha cannot.
      const s = (0.17 + 0.5 * k) * Math.min(1, k * 8, (1 - k) * 3);
      place.compose(
        spot.set(
          p.x + p.side * k * 2 + Math.sin(p.t * 2.3 + p.x * 40) * 0.02 * k,
          p.y + 0.62 * k ** 0.8,
          p.z + 0.05 * k,
        ),
        turn,
        size.setScalar(s),
      );
      smoke.setMatrixAt(n, place);
      n += 1;
    }
    if (n || smoke.count) smoke.instanceMatrix.needsUpdate = true;
    smoke.count = n;
  }
}

/** A soft grey ball with holes in it. */
function puff() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  let s = 7;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 46; i += 1) {
    const a = r() * Math.PI * 2,
      d = r() * 30,
      size2 = 14 + r() * 20;
    const x = 64 + Math.cos(a) * d,
      y = 64 + Math.sin(a) * d;
    const f = g.createRadialGradient(x, y, 0, x, y, size2);
    f.addColorStop(0, `rgba(255,255,255,${0.022 + r() * 0.022})`);
    f.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = f;
    g.fillRect(0, 0, 128, 128);
  }
  return new CanvasTexture(c);
}
