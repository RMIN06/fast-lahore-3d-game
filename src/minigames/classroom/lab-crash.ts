import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
} from 'three';
import type { Camera } from 'three';
import { Smoke } from './lab-smoke';
import type { ClassStage } from './stage';

// A computer gives up: sparks that fly, fall and jump on the desk, and smoke
// that rises. Everything is made once; a crash only starts it again.

const SPARKS = 90;
/** It smokes so long (s), and the upper edge of the screen is so far above the sparks (m). */
const LONG = 3.8,
  HIGH = 0.33;
const G = 9.81;

const hot = new Color('#fff3c4'),
  warm = new Color('#ff8a1f'),
  cold = new Color('#3a0b00'),
  now = new Color();
const spot = new Vector3(),
  turn = new Quaternion(),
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
  private readonly smoke: Smoke;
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
    this.smoke = new Smoke(stage, random);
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
    stage.frame.add(this.lines);
  }

  /** Sparks from here, smoke for a while. */
  start(x: number, y: number, z: number) {
    this.from.set(x, y, z);
    this.burns = LONG;
    this.wait = 0.05;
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
    const { smoke, from, random: r } = this;
    if (this.burns > 0) {
      this.burns -= dt;
      this.wait -= dt;
      if (this.wait <= 0) {
        const first = this.burns > LONG - 0.9;
        this.wait = first ? 0.03 : 0.05;
        // Out of the slits behind the upper edge, so that the screen can be
        // read; only in the first moment through the front as well.
        const front = first && r() < 0.4;
        smoke.puff(
          from.x + (r() - 0.5) * (first ? 0.3 : 0.17),
          from.y + (front ? 0.02 + r() * 0.12 : HIGH),
          from.z + (front ? 0.03 : -0.05),
          front ? 0.38 : 0.5 + 0.45 * Math.min(1, this.burns / 2),
          front ? 0.44 : 0.46,
        );
      }
    }
    smoke.update(dt);
  }
}
