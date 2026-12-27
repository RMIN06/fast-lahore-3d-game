import type {
  Light,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Scene,
  Texture,
} from 'three';
import { DataTexture, Matrix4 } from 'three';
import { air, TORCH_NEAR } from '../../realism/atmosphere';
import { roomUniforms } from '../../realism/rooms-materials';
import { ease } from './stage';
import type { ClassStage } from './stage';

// Darkness in one classroom. Nothing of the campus is changed: right before a
// picture is drawn all lights are turned down, one lamp and one beam are put
// where the scene needs them, and right after it everything is as it was. No
// light is added, so no shader has to be built in the middle of a scene.

/** Metres of the shadow test for one metre across the plane. */
const STEEP = 0.05;

interface Beam {
  /** Room frame: where it stands and what it looks at. */
  x: number;
  y: number;
  z: number;
  toX: number;
  toY: number;
  toZ: number;
  power: number;
  /** Cosine of its edge: 0.9 a torch, −1.2 shines to all sides. */
  edge: number;
  /** Behind this plane there is no light of it (room frame); see `cut`. */
  plane: { x: number; y: number; z: number; d: number } | undefined;
}

export class Gloom {
  /** 1 = the room as it is … 0 = no light at all. */
  room = 1;
  /** The same for people and furniture. */
  people = 1;
  /** Where `room` and `people` go, and how fast (1/s). */
  private goal = 1;
  private goalPeople = 1;
  private rate = 3;
  /** Warm lamps that hang in the room; a lesson needs only the first. */
  readonly lamps = Array.from({ length: 4 }, () => ({
    x: 0,
    y: 2.6,
    z: 0,
    power: 0,
  }));
  readonly lamp = this.lamps[0]!;
  readonly beam: Beam = {
    x: 0,
    y: 1,
    z: 0,
    toX: 0,
    toY: 1,
    toZ: -1,
    power: 0,
    edge: 0.8,
    plane: undefined,
  };
  /** The light goes on and off by itself, less than three times a second. */
  private blink = 0;
  private blinkLeft = 0;
  private dark = false;
  /** Heard at every change of a lamp that dies. */
  onBlink: ((on: boolean) => void) | undefined;

  private readonly lights: Light[] = [];
  private readonly power: number[] = [];
  /** Furniture has a sky of its own, which the scene does not turn down. */
  private readonly shiny: MeshStandardMaterial[] = [];
  private readonly shine0: number[] = [];
  private readonly scene: Scene | undefined;
  private readonly kept = {
    env: 1,
    day: 1,
    emit: 1,
    outside: 1,
    panel: [0, 0, 0],
    dayL: [0, 0, 0],
    sun: [0, 0, 0],
    lamps: Array.from({ length: 8 }, () => [0, 0, 0, 0]),
    torch: [0, 0, 0, 0],
    aim: [0, 0, 0, 0],
    map: null as Texture | null,
    shade: 0,
    at: new Matrix4(),
  };
  /** An empty depth picture: whatever is behind the plane is in the shade. */
  private readonly shade: Texture;
  private changed = false;
  /** Lamps and beam were moved for this picture, too. */
  private moved = false;

  constructor(private readonly stage: ClassStage) {
    this.shade = stage.own(new DataTexture(new Uint8Array(4), 1, 1));
    this.shade.needsUpdate = true;
    let top: Object3D = stage.ctx.scene;
    while (top.parent) top = top.parent;
    if (!(top as Scene).isScene || typeof document === 'undefined') return;
    const scene = (this.scene = top as Scene);
    scene.traverse((o) => {
      if ((o as Light).isLight) this.lights.push(o as Light);
      const m = (o as Mesh).material as MeshStandardMaterial | undefined;
      if (m?.envMap && m.name === 'furniture' && !this.shiny.includes(m))
        this.shiny.push(m);
    });
    const before = scene.onBeforeRender,
      after = scene.onAfterRender;
    scene.onBeforeRender = () => this.put();
    scene.onAfterRender = () => this.back();
    stage.own({
      dispose: () => {
        this.back();
        scene.onBeforeRender = before;
        scene.onAfterRender = after;
      },
    });
  }

  /** Light of the room and of the people in it, in so many seconds. */
  to(room: number, people = room, seconds = 0.4) {
    this.goal = room;
    this.goalPeople = people;
    this.rate = seconds > 0 ? 3 / seconds : 0;
    this.blinkLeft = 0;
    this.dark = false;
    if (seconds <= 0) {
      this.room = room;
      this.people = people;
    }
  }
  /** A tube that dies: so many times off and on, then it stays as `to` says. */
  flicker(times: number) {
    this.blinkLeft = times * 2;
    this.blink = 0;
  }
  /** The beam, room frame. */
  shine(
    x: number,
    y: number,
    z: number,
    toX: number,
    toY: number,
    toZ: number,
    power: number,
    edge = 0.8,
  ) {
    Object.assign(this.beam, { x, y, z, toX, toY, toZ, power, edge });
    this.beam.plane = undefined;
  }
  /**
   * Cuts the beam: beyond the plane through this place, on the side where the
   * direction points, everything stays dark. Set after `shine`.
   */
  cut(x: number, y: number, z: number, nx: number, ny: number, nz: number) {
    const n = Math.hypot(nx, ny, nz) || 1;
    nx /= n;
    ny /= n;
    nz /= n;
    this.beam.plane = { x: nx, y: ny, z: nz, d: nx * x + ny * y + nz * z };
  }

  update(dt: number) {
    if (this.blinkLeft > 0) {
      this.blink -= dt;
      if (this.blink <= 0) {
        this.dark = !this.dark;
        this.blinkLeft -= 1;
        // Never faster than 2.5 times a second.
        this.blink = this.dark ? 0.16 : 0.26 + 0.2 * (this.blinkLeft % 3);
        this.onBlink?.(!this.dark);
      }
    }
    const k = this.rate ? ease(this.rate, dt) : 1;
    this.room += (this.goal - this.room) * k;
    this.people += (this.goalPeople - this.people) * k;
  }

  private put() {
    if (this.changed) return;
    this.changed = true;
    const { kept, scene, stage, beam } = this;
    let lit = false;
    for (let i = 0; i < this.lamps.length; i += 1)
      if (this.lamps[i]!.power > 0) lit = true;
    const { uPanel, uDayL, uSunL, uEmit, uOutside } = roomUniforms;
    const room = this.room * (this.dark ? 0.12 : 1),
      people = this.people * (this.dark ? 0.12 : 1);
    kept.env = scene!.environmentIntensity;
    scene!.environmentIntensity *= people;
    for (let i = 0; i < this.lights.length; i += 1) {
      const l = this.lights[i]!;
      this.power[i] = l.intensity;
      l.intensity *= people;
    }
    for (let i = 0; i < this.shiny.length; i += 1) {
      const m = this.shiny[i]!;
      this.shine0[i] = m.envMapIntensity;
      m.envMapIntensity *= people;
    }
    uPanel.value.toArray(kept.panel);
    uDayL.value.toArray(kept.dayL);
    uSunL.value.toArray(kept.sun);
    kept.emit = uEmit.value;
    kept.outside = uOutside.value;
    uPanel.value.multiplyScalar(room);
    uDayL.value.multiplyScalar(room * room);
    uSunL.value.multiplyScalar(room * room);
    uEmit.value *= room;
    uOutside.value *= room * room;
    kept.day = air.uDay.value;
    if (this.people > 0.97 && !lit && !beam.power) return;
    this.moved = true;
    // Lamps and beams are only worked out when it is dark outside.
    air.uDay.value = 0;
    const lamps = air.uLamps.value;
    for (let i = 0; i < lamps.length; i += 1) {
      lamps[i]!.toArray(kept.lamps[i]!);
      lamps[i]!.w = 0;
    }
    // The shader stops at the first empty place.
    for (let i = 0, n = 0; i < this.lamps.length; i += 1) {
      const { x, y, z, power } = this.lamps[i]!;
      if (power <= 0) continue;
      const p = stage.world(x, y, z);
      lamps[n]!.set(p[0], p[1], p[2], power * (this.dark ? 0.15 : 1));
      n += 1;
    }
    const { uTorch, uTorchDir } = air;
    uTorch.value.toArray(kept.torch);
    uTorchDir.value.toArray(kept.aim);
    if (beam.power > 0) {
      const a = stage.world(beam.x, beam.y, beam.z),
        b = stage.world(beam.toX, beam.toY, beam.toZ);
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        dz = b[2] - a[2],
        d = Math.hypot(dx, dy, dz) || 1;
      uTorch.value.set(a[0], a[1], a[2], beam.power);
      uTorchDir.value.set(dx / d, dy / d, dz / d, beam.edge);
    } else uTorch.value.w = 0;
    kept.map = air.uTorchMap.value;
    kept.shade = air.uTorchShade.value;
    kept.at.copy(air.uTorchAt.value);
    air.uTorchShade.value = 0;
    const { plane } = beam;
    if (beam.power > 0 && plane) {
      // The torch's shadow test, fed with a plane instead of a depth picture:
      // its "distance" passes the only depth there is where the plane is.
      const o = stage.world(0, 0, 0),
        p = stage.world(plane.x, plane.y, plane.z);
      const nx = (p[0] - o[0]) * STEEP,
        ny = (p[1] - o[1]) * STEEP,
        nz = (p[2] - o[2]) * STEEP;
      const w =
        (TORCH_NEAR + 0.03) / 0.985 -
        plane.d * STEEP -
        (nx * o[0] + ny * o[1] + nz * o[2]);
      air.uTorchAt.value.set(
        ...[0.5 * nx, 0.5 * ny, 0.5 * nz, 0.5 * w],
        ...[0.5 * nx, 0.5 * ny, 0.5 * nz, 0.5 * w],
        ...[0, 0, 0, 0],
        ...[nx, ny, nz, w],
      );
      air.uTorchMap.value = this.shade;
      air.uTorchShade.value = 1;
    }
  }

  private back() {
    if (!this.changed) return;
    this.changed = false;
    const { kept, scene } = this;
    const { uPanel, uDayL, uSunL, uEmit, uOutside } = roomUniforms;
    scene!.environmentIntensity = kept.env;
    for (let i = 0; i < this.lights.length; i += 1)
      this.lights[i]!.intensity = this.power[i]!;
    for (let i = 0; i < this.shiny.length; i += 1)
      this.shiny[i]!.envMapIntensity = this.shine0[i]!;
    uPanel.value.fromArray(kept.panel);
    uDayL.value.fromArray(kept.dayL);
    uSunL.value.fromArray(kept.sun);
    uEmit.value = kept.emit;
    uOutside.value = kept.outside;
    if (this.moved) {
      this.moved = false;
      air.uDay.value = kept.day;
      const lamps = air.uLamps.value;
      for (let i = 0; i < lamps.length; i += 1)
        lamps[i]!.fromArray(kept.lamps[i]!);
      air.uTorch.value.fromArray(kept.torch);
      air.uTorchDir.value.fromArray(kept.aim);
      air.uTorchMap.value = kept.map;
      air.uTorchShade.value = kept.shade;
      air.uTorchAt.value.copy(kept.at);
    }
  }
}
