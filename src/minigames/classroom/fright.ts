import { heartbeat, lookTo } from '../../fx/screen';
import { fxLoop, fxPlay, fxWant } from '../../fx/sound';
import type { FxLoop } from '../../fx/sound';
import type { PlayOptions } from '../../world/audio-engine';
import { Cloak } from './cloak';
import { Doorway } from './doorway';
import { PROWL } from './fright-poses';
import { Gloom } from './gloom';
import type { Scene } from './script';
import type { ClassStage } from './stage';
import { clamp } from './stage';
import type { TeacherActor } from './teacher';

// Tools of the dark scenes of a classroom: light, door, sounds with a place,
// a view that a scene moves, and a teacher who comes nearer step by step.

/** Where the eyes are in a scene; angles as in `ClassStage.film`. */
export interface Shot {
  on: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  fov: number;
}

export class Fright {
  readonly gloom: Gloom;
  readonly door: Doorway;
  readonly cloak: Cloak;
  readonly shot: Shot = {
    on: false,
    x: 0,
    y: 1.17,
    z: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    fov: 55,
  };
  /** The clock on the wall is heard. */
  ticking = true;
  private second = 0;
  private tock = false;
  private readonly hush: FxLoop;
  private readonly dark: FxLoop;

  constructor(readonly stage: ClassStage) {
    fxWant('caught', 'heart', 'laugh');
    this.gloom = new Gloom(stage);
    this.door = new Doorway(stage);
    this.cloak = new Cloak(stage);
    this.hush = fxLoop('fx-caught-hush', { gain: 1 });
    this.dark = fxLoop('fx-caught-dark', { gain: 0 });
    stage.onEnd(() => {
      this.hush.stop(0.2);
      this.dark.stop(0.3);
      heartbeat(0);
      lookTo({ black: 0, red: 0, grey: 0, edges: 0, white: 0, blur: 0 }, 0.2);
    });
    this.gloom.onBlink = () => this.play('flicker', { gain: 0.9 });
  }

  /** A sound of the topic "caught", in the room or at the ear. */
  play(
    name: string,
    more: Omit<PlayOptions, 'at'> = {},
    x?: number,
    y = 1.2,
    z = 0,
  ) {
    fxPlay(name.startsWith('fx-') ? name : `fx-caught-${name}`, {
      ...more,
      ...(x === undefined ? {} : { at: this.stage.world(x, y, z) }),
    });
  }
  /** How quiet the class and how loud the dark is (0..1). */
  air(hush: number, dark: number) {
    this.hush.set({ gain: hush });
    this.dark.set({ gain: dark });
  }

  update(dt: number, louder = 1) {
    this.gloom.update(dt);
    this.door.update();
    this.cloak.update();
    if (!this.ticking) return;
    this.second += dt;
    if (this.second < 1) return;
    this.second %= 1;
    this.tock = !this.tock;
    // A little quicker and slower, like every cheap clock.
    this.play(
      'tick',
      { gain: louder, rate: this.tock ? 1 : 0.9 },
      0.8,
      2.5,
      this.stage.room.depth - 0.2,
    );
  }

  // ---- the view

  /** The view belongs to the scene now and starts where the eyes are. */
  take(from: Omit<Shot, 'on'>) {
    Object.assign(this.shot, from, { on: true });
  }
  /** Angles from the eyes to a place. */
  toward(x: number, y: number, z: number) {
    const s = this.shot;
    const dx = x - s.x,
      dz = z - s.z;
    return {
      yaw: Math.atan2(dx, -dz),
      pitch: clamp(Math.atan2(y - s.y, Math.hypot(dx, dz)), -1.4, 1.4),
    };
  }
  film(dt: number) {
    const s = this.shot;
    this.stage.film(dt, s.x, s.y, s.z, s.yaw, s.pitch, s.fov, 1e3, s.roll);
  }

  // ---- the teacher, without a lesson

  /** One heavy step at this place. */
  step(x: number, z: number, gain = 1) {
    this.play('step', { gain, vital: true }, x, 0.05, z);
  }
  /** Moves the body of a teacher who only stands and looks. */
  hold(
    t: TeacherActor,
    dt: number,
    lookX: number,
    lookY: number,
    lookZ: number,
  ) {
    const { body } = t;
    if (body.vx || body.vz) body.push(dt, 0, 0, 7);
    body.look.set(lookX, lookY, lookZ);
  }
  /** Walks along these points; every foot is heard. */
  *walk(
    t: TeacherActor,
    way: readonly (readonly [x: number, z: number])[],
    speed: number,
    each?: (dt: number) => void,
    gain = 1,
  ): Scene {
    const { body } = t;
    body.stand(PROWL);
    for (let i = 0; i < way.length; i += 1) {
      const [x, z] = way[i]!;
      const last = i === way.length - 1;
      for (;;) {
        const dt = yield;
        const left = body.go(dt, x, z, speed, 4);
        if (left > 0.15)
          body.face(dt, Math.atan2(-(x - body.at.x), -(z - body.at.z)), 3.2);
        body.look.set(
          body.at.x - Math.sin(body.yaw) * 3,
          1.35,
          body.at.z - Math.cos(body.yaw) * 3,
        );
        if (body.footfall) this.step(body.at.x, body.at.z, gain);
        each?.(dt);
        if (left < (last ? 0.05 : 0.25)) break;
      }
    }
    body.vx = body.vz = 0;
  }
}
