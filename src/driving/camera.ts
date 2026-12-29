import { Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';
import { smear } from '../fx/lens';
import { clearTo } from '../realism/clear-view';
import { fx } from '../fx/screen';
import { useAppStore } from '../state/app-store';
import { FOV } from '../state/camera-store';
import { physicsRef, useMiniGameStore } from '../state/minigame-store';
import { usePlayerStore } from '../state/player-store';
import { zoomStep } from '../state/zoom';
import { cameraArmLength } from '../systems/player-controller';
import type { Vec3 } from '../systems/player-controller';
import type { Phase } from './drive';
import { into, through } from './approach';
import type { Cabin } from './api';
import { driver } from './hook';
import type { Rider } from './rider';
import { Sway } from './sway';

// The eyes of a ride: behind the vehicle on an arm, or from the seat.

/** From the saddle: a little behind the own eyes, wide and lower, so that bars and hands show. */
export const ON_BIKE = { back: 0.12, up: 0.03, down: -0.52, wide: 8 };

/** Eyes of somebody who stands (m). */
const EYES = 1.62;
/** Over the roof, while the vehicle is between the camera and who walks round it (m). */
const OVER = 1.25;
/** Going backwards: the camera goes up and away, so that one sees what is behind (m, rad). */
const BACK = { arm: 1.5, high: 0.75, down: -0.2 };
/** And the head turns over the shoulder to the back window (rad), a little to the middle (m). */
const SHOULDER = { car: 2.72, bike: 2.35, aside: 0.17 };

export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const blend = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** What the camera has to know of the ride. */
export interface RideNow {
  phase: Phase;
  /** Where the player is: on the way to the door, or the vehicle. */
  feet: Readonly<Vec3>;
  rider: Rider | undefined;
  /** You sit at the wheel: going backwards you look back. Not for who is taken along. */
  drives?: boolean;
}

export class RideCamera {
  private lastYaw = 0;
  private idle = 9;
  private seenYaw = 0;
  private seenPitch = 0;
  private arm = 0;
  private readonly eye = new Vector3();
  private readonly pivot: Vec3 = [0, 0, 0];
  private pivotY = 0;
  private wide = 0;
  /** How far the camera is up over the roof (0–1). */
  private over = 0;
  private wasInside = false;
  private readonly sway = new Sway();
  /** 0..1: the mouse rests, so the camera may look where the car goes. */
  private free = 1;

  constructor(private readonly camera: PerspectiveCamera) {}

  /** A ride begins: from the view of the walk. */
  begin(yaw: number, ground: number): void {
    const look = driver.rig!.look();
    this.lastYaw = yaw;
    this.seenYaw = look.yaw;
    this.seenPitch = look.pitch;
    this.idle = 9;
    this.arm = 0;
    this.pivotY = ground + 1.5;
    this.wide = 0;
    this.over = 0;
    this.free = 1;
    this.fresh = true;
  }
  private fresh = true;
  /** The vehicle stands somewhere else at once. */
  jump(yaw: number, ground: number): void {
    this.fresh = true;
    const look = driver.rig!.look();
    look.yaw = yaw - Math.PI / 2;
    look.pitch = -0.17;
    this.lastYaw = yaw;
    this.arm = 0;
    this.pivotY = ground + 1.5;
  }

  fov(extra: number): void {
    const mode = usePlayerStore.getState().mode;
    if (mode === 'free') return;
    const want = FOV[mode] + extra;
    if (Math.abs(this.camera.fov - want) < 0.02) return;
    this.camera.fov = want;
    this.camera.updateProjectionMatrix();
  }

  /** A wheel went over something hard (m/s upwards). */
  kick(power: number): void {
    this.sway.kick(power);
  }

  /** Once per picture, after everything has moved. */
  update(v: Cabin, dt: number, now: RideNow): void {
    if (!this.follow(v, dt, now)) return;
    // This runs after CameraFx has shaken the camera of the walk: once more here.
    const s = fx.shake;
    if (s.left <= 0) return;
    const { camera } = this;
    const k = s.left / s.long,
      power = s.strength * k * k,
      t = (performance.now() / 1000) * s.speed;
    camera.translateX(
      power * (Math.sin(t * 1.31) + 0.6 * Math.sin(t * 2.77 + 1)),
    );
    camera.position.y +=
      power * (Math.sin(t * 1.73 + 2) + 0.5 * Math.sin(t * 3.19));
    camera.rotation.z += power * 0.12 * Math.sin(t * 1.11 + 0.5);
  }

  /** False: somebody else holds the camera. */
  private follow(v: Cabin, dt: number, now: RideNow): boolean {
    const { phase } = now;
    const mode = usePlayerStore.getState().mode;
    const game = useMiniGameStore.getState().active;
    if (mode === 'free' || game?.ownsCamera) return false;
    const ref = physicsRef.current;
    if (!ref || !driver.rig) return false;
    const { spec, motion: m } = v;
    const bike = spec.kind === 'bike';
    const look = driver.rig.look();
    // The mouse looks round; a moment after it rests the view comes back behind.
    if (
      Math.abs(wrap(look.yaw - this.seenYaw)) > 1e-4 ||
      Math.abs(look.pitch - this.seenPitch) > 1e-4
    )
      this.idle = 0;
    else this.idle += dt;
    look.yaw += wrap(m.yaw - this.lastYaw);
    this.lastYaw = m.yaw;
    const sitting = phase === 'drive' || phase === 'stop';
    const { sway } = this;
    if (this.fresh || !sitting) {
      this.fresh = false;
      sway.begin(m);
    } else sway.step(m, dt, useAppStore.getState().settings.shake === false);
    this.free += (Number(this.idle > 0.5) - this.free) * blend(3, dt);
    // Look over the shoulder only when nobody looks elsewhere with the mouse.
    const back = now.drives ? sway.back * this.free : 0;
    const onFoot = phase === 'walk' || phase === 'away';
    const inside = mode === 'first' && !onFoot;
    const drift =
      m.speed > 3 && !inside ? wrap(Math.atan2(-m.vz, m.vx) - m.yaw) : 0;
    const behind =
      m.yaw -
      Math.PI / 2 +
      (m.ahead > 1 ? Math.max(-0.5, Math.min(0.5, drift)) * 0.55 : 0);
    // On a motorbike one sees the handlebar and the own hands.
    const down = inside ? (bike ? ON_BIKE.down : -0.08) : -0.17;
    if (inside !== this.wasInside) {
      this.wasInside = inside;
      this.wide = inside && bike ? ON_BIKE.wide : 0;
      if (phase !== 'out' && phase !== 'away') {
        look.yaw = behind;
        look.pitch = down;
      }
    }
    if (
      phase !== 'out' &&
      phase !== 'away' &&
      this.idle > (inside ? 1.6 : 1.2)
    ) {
      const k = blend(sitting && m.speed > 0.6 ? 3 : 1.6, dt);
      look.yaw += wrap(behind - look.yaw) * k;
      look.pitch += (down - look.pitch) * k;
    }
    this.seenYaw = look.yaw;
    this.seenPitch = look.pitch;
    const { camera } = this;
    const fast = Math.min(1, m.speed / spec.top);
    const wide =
      fast * fast * (inside ? 8 : 13) +
      Math.max(-2, Math.min(3, sway.push * 0.5)) * fast +
      (inside && bike ? ON_BIKE.wide : 0);
    this.wide += (wide - this.wide) * blend(3, dt);
    this.fov(this.wide);
    // From about 30 km/h the road smears a little (only on high quality, src/fx/lens.ts).
    if (sitting && m.speed > 8) smear((m.speed - 8) / 14, inside ? 2.5 : 8);

    camera.rotation.order = 'YXZ';
    if (inside && v.model) {
      if (!now.rider?.eyes(m.yaw, this.eye)) return false;
      camera.position.copy(this.eye);
      if (bike) {
        camera.position.x -= Math.cos(m.yaw) * ON_BIKE.back;
        camera.position.z += Math.sin(m.yaw) * ON_BIKE.back;
        camera.position.y += ON_BIKE.up;
      }
      if (!now.drives && !bike) v.model.shine?.();
      // The head is heavy: it stays behind when the car goes, and falls into the belt.
      const long = Math.max(-0.05, Math.min(0.085, -sway.push * 0.0085)),
        aside = bike
          ? 0
          : Math.max(-0.05, Math.min(0.05, sway.pull * 0.006)) -
            back * SHOULDER.aside;
      camera.position.x += Math.cos(m.yaw) * long + Math.sin(m.yaw) * aside;
      camera.position.z += -Math.sin(m.yaw) * long + Math.cos(m.yaw) * aside;
      camera.position.y += sway.bob * 0.55 + m.heave * 0.35;
      const turn =
        back * back * (3 - 2 * back) * (bike ? SHOULDER.bike : SHOULDER.car);
      camera.rotation.set(
        // Slope and nod are those of the nose: looking back they are the other way round.
        look.pitch +
          (m.slope + m.nod) * 0.7 * Math.cos(turn) +
          sway.nod +
          (bike ? 0 : back * 0.02),
        look.yaw + sway.into * this.free * 0.9 + turn,
        ((bike ? -m.lean * 0.55 : m.lean * 0.6) + sway.pull * 0.0022) *
          Math.cos(turn),
        'YXZ',
      );
      return true;
    }
    if (phase === 'away' && mode === 'first') {
      // Already with the own eyes, on the few steps away from the door.
      const [x, y, z] = now.feet;
      camera.position.set(x, y + EYES, z);
      camera.rotation.set(look.pitch, look.yaw, 0, 'YXZ');
      return true;
    }
    const far = bike ? 3.3 : spec.kind === 'suv' ? 5.9 : 5.4;
    const high =
      (onFoot ? 1.45 : bike ? 1.4 : spec.height + 0.12) +
      BACK.high * back -
      0.14 * fast * Number(sitting);
    const [fx, , fz] = now.feet;
    // From the walk to the vehicle and back it glides.
    const k = onFoot ? blend(9, dt) : blend(sitting ? 30 : 7, dt);
    if (this.arm === 0) {
      this.pivot[0] = fx;
      this.pivot[2] = fz;
      this.arm = 3.3;
    }
    this.pivot[0] += (fx - this.pivot[0]) * k;
    this.pivot[2] += (fz - this.pivot[2]) * k;
    if (sitting && dt > 0) {
      // Quick enough that it never lags in a straight line.
      this.pivot[0] += (fx - this.pivot[0]) * 0.5;
      this.pivot[2] += (fz - this.pivot[2]) * 0.5;
    }
    this.pivotY += (now.feet[1] + high - this.pivotY) * blend(8, dt);
    this.pivot[1] = this.pivotY;
    const yaw = look.yaw + (sitting ? sway.into * this.free : 0),
      pitch = look.pitch + BACK.down * back;
    const cp = Math.cos(pitch);
    const dir: Vec3 = [
      Math.sin(yaw) * cp,
      -Math.sin(pitch),
      Math.cos(yaw) * cp,
    ];
    // It falls back when the car pulls away and comes near when it brakes.
    const want = onFoot
      ? 3.5 * zoomStep('walk', dt)
      : (far +
          1.3 * fast +
          Math.max(-0.75, Math.min(0.6, sway.push * 0.1)) +
          BACK.arm * back) *
        zoomStep('drive', dt);
    const free = cameraArmLength(
      ref.R,
      ref.world,
      this.pivot,
      dir,
      want,
      ref.player.collider,
      0.3,
    );
    this.arm =
      free < this.arm
        ? this.arm + (free - this.arm) * blend(24, dt)
        : this.arm + (free - this.arm) * blend(3.2, dt);
    const arm = Math.min(this.arm, free);
    const [px, , pz] = this.pivot;
    const hidden =
      onFoot &&
      !bike &&
      through(
        spec,
        into(m, px, pz),
        into(m, px + dir[0] * arm, pz + dir[2] * arm),
        0.35,
      );
    this.over += (Number(hidden) - this.over) * blend(7, dt);
    const up = this.over * OVER * Math.min(1, arm / 3.5);
    camera.position.set(
      px + dir[0] * arm,
      this.pivot[1] + dir[1] * arm + up + sway.bob * 0.7,
      pz + dir[2] * arm,
    );
    if (sitting) clearTo(arm, now.feet[1] + 1.2);
    camera.rotation.set(
      pitch - Math.atan2(up, Math.max(1, arm)) + sway.nod * 0.5,
      yaw,
      sitting ? sway.pull * 0.0026 : 0,
      'YXZ',
    );
    return true;
  }
}
