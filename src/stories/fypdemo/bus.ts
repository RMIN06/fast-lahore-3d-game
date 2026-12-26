import { Group, MeshStandardMaterial, Vector3 } from 'three';
import type { Mesh } from 'three';
import { shake, slowMotion } from '../../fx/screen';
import { fxLoop } from '../../fx/sound';
import type { FxLoop } from '../../fx/sound';
import { CLAP } from '../../minigames/classroom/poses';
import { CHEER, DISMAY } from '../../minigames/sports/motion';
import { DUCK } from '../scene/moves';
import type { FilmSet } from '../scene/set';
import type { Project } from './data';
import { lerp, Machine, now, ramp } from './machine';
import type { Stage } from './machine';

// Bus Kahan Hai? A cardboard town with one road and one bus. It stops at the
// stop, or it leaves the table.

const RX = 0.52,
  RZ = 0.23,
  MID = new Vector3(-0.14, 0, -0.03);
/** Round of the road where the stop is, and where the bus waits (turns). */
const HOME = 0.25,
  STOP = 0.735;
const BAG = new Vector3(0.62, -0.78 + 0.12, -1.02);

export class BusMachine extends Machine {
  readonly seconds = 11;
  private readonly bus = new Group();
  private readonly wheels: Group[] = [];
  private doors!: Mesh;
  private lights!: MeshStandardMaterial;
  private readonly bag = new Group();
  private drive: FxLoop | undefined;
  private round = HOME;
  private speed = 0;
  private readonly tmp = new Vector3();
  private readonly jump = new Vector3();
  private flying = -1;
  private landed = false;

  constructor(set: FilmSet, project: Project) {
    super(set, project);
    const { kit, group } = this;
    kit.add(
      group,
      kit.box(1.36, 0.014, 0.66, 0.004),
      kit.paint('#6f9a58', 0.95),
      -0.12,
      0.007,
      -0.02,
    );
    // The road is painted on; the lines are white tape.
    const road = kit.sign(1.36, 0.66, 1024, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const x = (v: number) => ((v + 0.12) / 1.36 + 0.5) * w,
        y = (v: number) => ((v + 0.02) / 0.66 + 0.5) * h;
      const oval = (width: number, color: string, dash: number[] = []) => {
        g.strokeStyle = color;
        g.lineWidth = (width / 1.36) * w;
        g.setLineDash(dash);
        g.beginPath();
        g.ellipse(
          x(MID.x),
          y(MID.z),
          (RX / 1.36) * w,
          (RZ / 0.66) * h,
          0,
          0,
          7,
        );
        g.stroke();
      };
      oval(0.128, '#cfc9ba');
      oval(0.108, '#3b3f45');
      oval(0.004, '#f4f1e6', [16, 14]);
      g.setLineDash([]);
      // Zebra and the bay of the stop.
      g.fillStyle = '#f4f1e6';
      for (let i = 0; i < 6; i += 1)
        g.fillRect(
          x(MID.x + 0.2) + i * 9,
          y(MID.z + RZ - 0.09),
          5,
          (0.09 / 0.66) * h,
        );
      g.font = '700 30px sans-serif';
      g.fillStyle = '#ffd21f';
      g.fillText('BUS', x(-0.2), y(MID.z - RZ + 0.012));
      g.fillStyle = '#dfe9d6';
      g.font = '600 26px sans-serif';
      g.fillText('Lahore (small)', x(-0.27), y(0));
    });
    (road.mesh.material as MeshStandardMaterial).transparent = true;
    road.mesh.rotation.x = -Math.PI / 2;
    road.mesh.position.set(-0.12, 0.0152, -0.02);
    group.add(road.mesh);
    // A few houses and trees in the middle.
    for (const [x, z, w, h, d, c] of [
      [-0.38, -0.06, 0.09, 0.12, 0.08, '#b96a4b'],
      [-0.28, 0.03, 0.07, 0.08, 0.07, '#e0cfa8'],
      [0.06, -0.06, 0.1, 0.16, 0.08, '#a8583c'],
      [0.17, 0.02, 0.07, 0.09, 0.07, '#d8d3c6'],
    ] as const) {
      kit.add(group, kit.box(w, h, d), c, x, 0.014 + h / 2, z);
      kit.add(
        group,
        kit.box(w + 0.012, 0.008, d + 0.012),
        '#5b4a3e',
        x,
        0.018 + h,
        z,
      );
      for (let i = 0; i < 2; i += 1)
        kit.add(
          group,
          kit.box(0.016, 0.022, 0.002),
          '#ffe9a8',
          x - w * 0.24 + i * w * 0.48,
          0.014 + h * 0.62,
          z + d / 2 + 0.001,
        );
    }
    for (const [x, z] of [
      [-0.13, -0.09],
      [-0.09, 0.05],
      [0.26, -0.04],
      [-0.47, 0.03],
      [0.5, -0.27],
      [-0.72, -0.28],
    ] as const) {
      kit.add(group, kit.pipe(0.006, 0.05, 0.005, 6), '#6b4a2e', x, 0.035, z);
      kit.add(group, kit.pipe(0.032, 0.075, 0.002, 8), '#2f6b3c', x, 0.092, z);
    }
    this.shelter();
    this.build();
    // The electronics: a box with the knob, wires, a small screen.
    kit.add(
      group,
      kit.box(0.2, 0.12, 0.09, 0.01),
      kit.paint('#2c4a7a', 0.5),
      0.46,
      0.075,
      0.24,
    );
    const speedo = kit.sign(
      0.07,
      0.035,
      128,
      (g, w, h) => {
        g.fillStyle = '#0d1a12';
        g.fillRect(0, 0, w, h);
        g.fillStyle = '#ff5a3c';
        g.font = '700 34px monospace';
        g.textAlign = 'center';
        g.fillText('200', w / 2, h * 0.72);
      },
      true,
    );
    speedo.mesh.position.set(0.215, 0.1, 0.3355);
    group.add(speedo.mesh);

    const post = new Group();
    kit.add(
      post,
      kit.pipe(0.006, 0.08),
      kit.paint('#d9dade', 0.3, 0.7),
      0,
      0.04,
    );
    kit.add(post, kit.box(0.03, 0.024, 0.024, 0.005), '#22252b', 0, 0.088);
    kit.add(post, kit.pipe(0.007, 0.006), this.red, 0, 0.088, 0.013, [
      Math.PI / 2,
      0,
      0,
    ]);

    this.plug(new Vector3(0.45, 0.028, 0.24), new Vector3(0.36, 0.04, 0.27));
    this.bolt(this.wheelAt(), 0.011);
    this.knob(new Vector3(0.315, 0.082, 0.336), 2.6, 0.022);
    this.crack(
      new Vector3(-0.6, 0.0165, 0.12),
      new Vector3(-0.44, 0.0165, 0.2),
    );
    this.presses(
      new Vector3(-0.02, 0.014, -0.17),
      post,
      new Vector3(0.0, 0.085, -0.15),
    );
    this.place(this.round);
    this.bag.visible = false;
    // Ms. Shabash's handbag, open.
    kit.add(
      this.bag,
      kit.box(0.3, 0.2, 0.13, 0.03),
      kit.paint('#8a2f45', 0.5),
      0,
      -0.02,
      0,
    );
    kit.add(this.bag, kit.box(0.24, 0.02, 0.08), '#1b1014', 0, 0.082, 0);
    for (const z of [-0.055, 0.055])
      for (const x of [-0.09, 0.09])
        kit.add(
          this.bag,
          kit.pipe(0.007, 0.14),
          kit.paint('#8a2f45', 0.5),
          x,
          0.15,
          z,
        );
    for (const z of [-0.055, 0.055])
      kit.add(
        this.bag,
        kit.box(0.19, 0.014, 0.014),
        kit.paint('#8a2f45', 0.5),
        0,
        0.22,
        z,
      );
    this.bag.position.copy(BAG);
    group.add(kit.fuse(this.bag));
    kit.fuse(group);
  }

  private shelter() {
    const { kit, group } = this;
    const g = new Group();
    for (const x of [-0.07, 0.07])
      kit.add(
        g,
        kit.pipe(0.004, 0.11),
        kit.paint('#d9dade', 0.3, 0.7),
        x,
        0.055,
      );
    kit.add(
      g,
      kit.box(0.18, 0.008, 0.07),
      kit.paint('#1f6d8c', 0.45),
      0,
      0.114,
      0.01,
    );
    kit.add(g, kit.box(0.12, 0.012, 0.03), '#8a5a34', 0, 0.035, 0);
    // Three who have been waiting since the morning.
    for (const [i, c] of ['#c8973e', '#3f5f8f', '#a8452f'].entries()) {
      kit.add(
        g,
        kit.pipe(0.008, 0.036, 0.006, 8),
        c,
        -0.045 + i * 0.045,
        0.02,
        0.035,
      );
      kit.add(
        g,
        kit.pipe(0.0065, 0.012, 0.0065, 8),
        '#a87448',
        -0.045 + i * 0.045,
        0.045,
        0.035,
      );
    }
    g.position.set(-0.17, 0.014, -0.17);
    group.add(kit.fuse(g));
  }

  private build() {
    const { kit, bus } = this;
    const body = kit.paint('#e8b92e', 0.35);
    kit.add(bus, kit.box(0.24, 0.078, 0.078, 0.014), body, 0, 0.068);
    kit.add(
      bus,
      kit.box(0.232, 0.034, 0.081, 0.008),
      kit.paint('#1d2a33', 0.15),
      0,
      0.083,
    );
    kit.add(
      bus,
      kit.box(0.242, 0.012, 0.08),
      kit.paint('#1f7a4a', 0.4),
      0,
      0.045,
    );
    for (let i = 0; i < 5; i += 1)
      kit.add(
        bus,
        kit.box(0.006, 0.036, 0.0825),
        body,
        -0.096 + i * 0.048,
        0.083,
      );
    this.lights = kit.set.own(
      new MeshStandardMaterial({
        color: '#fff3c4',
        emissive: '#fff0b0',
        emissiveIntensity: 0,
      }),
    );
    for (const z of [-0.026, 0.026])
      kit.add(bus, kit.box(0.004, 0.012, 0.016), this.lights, 0.1215, 0.052, z);
    this.doors = kit.add(
      bus,
      kit.box(0.034, 0.056, 0.003),
      kit.paint('#31424c', 0.2),
      0.07,
      0.068,
      0.0405,
    );
    for (const x of [-0.072, 0.072])
      for (const z of [-0.036, 0.036]) {
        const w = new Group();
        kit.add(w, kit.pipe(0.024, 0.014, 0.024, 18), '#17181b', 0, 0, 0, [
          Math.PI / 2,
          0,
          0,
        ]);
        kit.add(
          w,
          kit.pipe(0.012, 0.0155, 0.012, 12),
          kit.paint('#c3c7cd', 0.3, 0.8),
          0,
          0,
          0,
          [Math.PI / 2, 0, 0],
        );
        kit.add(w, kit.box(0.02, 0.003, 0.0165), '#33373d');
        w.position.set(x, 0.024, z);
        bus.add(kit.fuse(w));
        this.wheels.push(w);
      }
    this.group.add(kit.fuse(bus, [this.doors]));
  }
  /** The loose wheel looks at you while the bus waits. */
  private wheelAt() {
    return new Vector3(MID.x + 0.072, 0.015 + 0.024, MID.z + RZ + 0.045);
  }

  /** Puts the bus on the road; `r` in turns, clockwise seen from above. */
  private place(r: number) {
    const a = r * Math.PI * 2;
    const x = MID.x + Math.cos(a) * RX,
      z = MID.z + Math.sin(a) * RZ;
    this.bus.position.set(x, 0.015, z);
    // The front (+x of the model) looks along the way (falling angle).
    const dx = Math.sin(a) * RX,
      dz = -Math.cos(a) * RZ;
    this.bus.rotation.set(0, Math.atan2(-dz, dx), 0);
  }

  protected live() {
    const wheel = this.wheels[3]!;
    if (this.shown) return;
    const loose = 1 - (this.parts.find((p) => p.screw)?.screw?.share ?? 1);
    wheel.rotation.x = loose * 0.22 * Math.sin(this.time * 2.2);
    this.bus.rotation.x = loose * 0.05;
  }

  protected open(stage: Stage) {
    stage.play('switch', this.tmp.set(0.6, 0.05, 0.1));
    this.drive = fxLoop('fx-demo-wheels', { gain: 0 });
    this.lights.emissiveIntensity = 1.6;
    // The hand of the repair is gone from its wheel.
    for (const p of this.parts) if (p.screw) p.thing.visible = false;
    this.bag.visible = this.broken > 0;
  }

  private roll(dt: number) {
    for (const w of this.wheels) w.rotation.z -= (this.speed * dt) / 0.024;
  }

  show(dt: number, t: number, stage: Stage) {
    const at = stage.world(this.tmp.copy(this.bus.position));
    this.drive?.set({
      gain: Math.min(1.2, this.speed * 1.9),
      rate: 0.7 + this.speed * 0.75,
      at,
    });
    if (now(t, dt, 0.5)) stage.play('horn', this.bus.position);
    if (this.broken) this.fail(dt, t, stage);
    else this.serve(dt, t, stage);
  }

  private go(dt: number) {
    const a = this.round * Math.PI * 2;
    const per = Math.PI * 2 * Math.hypot(Math.sin(a) * RX, Math.cos(a) * RZ);
    this.round -= (this.speed * dt) / per;
    this.place(this.round);
    this.roll(dt);
  }

  private serve(dt: number, t: number, stage: Stage) {
    // Down from HOME (0.25) through 0 to the stop at the back (−0.265).
    const stop = STOP - 1;
    if (t > 0.9 && this.round > stop + 0.001 && t < 6) {
      const left = this.round - stop;
      const top = Math.min(0.34, left * 2.4 + 0.02);
      this.speed += (top - this.speed) * Math.min(1, dt * 3);
      this.go(dt);
      if (left < 0.012) this.speed = 0;
    } else if (t < 6.8) this.speed = 0;
    if (now(t, dt, 5.6)) stage.play('pssh', this.bus.position);
    this.doors.position.x =
      0.07 - 0.032 * ramp(t, 5.6, 5.9) * (1 - ramp(t, 7.2, 7.5));
    if (now(t, dt, 6.2)) {
      stage.set.sound('applause', undefined, 0.8);
      for (const j of stage.judges) j.play(CLAP);
      stage.say(0, this.project.good[0]!);
      stage.zoya.play(CHEER);
      stage.hamza.play(CHEER);
    }
    if (now(t, dt, 7.6)) stage.play('horn', this.bus.position);
    if (t > 7.7 && t < 10.6) {
      this.speed += (0.34 - this.speed) * Math.min(1, dt * 2);
      this.go(dt);
    }
  }

  private fail(dt: number, t: number, stage: Stage) {
    const { bus, jump } = this;
    if (this.flying < 0) {
      // Faster, and faster, and it leans like in a film.
      this.speed = t < 0.9 ? 0 : 0.25 + 1.75 * ramp(t, 0.9, 4.4);
      const before = this.round;
      this.go(dt);
      bus.rotation.x = -0.34 * ramp(t, 1.8, 4.2);
      if (now(t, dt, 2.4)) stage.play('horn', bus.position, 1, 1.1);
      if (now(t, dt, 2.6)) stage.say(0, this.project.bad[0]!);
      // It leaves the road at the back, where the judges stand.
      const r = ((this.round % 1) + 1) % 1,
        was = ((before % 1) + 1) % 1;
      if (t > 3.9 && was > 0.93 && r <= 0.93) {
        this.flying = 0;
        jump.copy(bus.position);
        slowMotion(0.28, 1.7);
        stage.play('horn', bus.position, 1.2, 1.25);
        for (const j of stage.judges) j.play(DUCK);
        stage.zoya.play(DISMAY);
        stage.hamza.play(DISMAY);
        shake(0.03, 0.4);
      }
      return;
    }
    this.flying += dt;
    const T = 0.62;
    const u = Math.min(1, this.flying / T);
    if (u < 1) {
      bus.position.lerpVectors(jump, BAG, u);
      bus.position.y = lerp(jump.y, BAG.y + 0.1, u) + 0.42 * 4 * u * (1 - u);
      bus.rotation.y += dt * 1.2;
      bus.rotation.z = lerp(0.35, -0.75, u);
      bus.rotation.x += dt * 5;
      this.speed = 2.4;
      this.roll(dt);
      return;
    }
    if (!this.landed) {
      this.landed = true;
      this.speed = 0;
      stage.play('crash', BAG, 1);
      shake(0.04, 0.4);
      stage.say(1, this.project.bad[1]!);
    }
    bus.position.set(BAG.x, BAG.y + 0.1 - 0.01 * Math.exp(-this.flying), BAG.z);
    bus.rotation.set(0, 1.2, -1.15);
    // It is still alive in there.
    this.bag.rotation.z =
      0.05 *
      Math.sin(this.time * 24) *
      Math.max(0, 1 - (this.flying - T) / 2.6);
    for (const w of this.wheels) w.rotation.z -= dt * 30;
    if (now(this.flying, dt, 1.7)) {
      stage.play('horn', BAG, 0.8, 0.92);
      stage.say(2, this.project.bad[2]!);
    }
  }

  film(t: number, eye: Vector3, look: Vector3): number {
    const { bus } = this;
    if (!this.broken) {
      if (t < 5.3) {
        // Beside the bus, as if one ran along with it.
        const a = this.round * Math.PI * 2;
        eye.set(
          MID.x + Math.cos(a + 0.55) * (RX + 0.34),
          0.24,
          MID.z + Math.sin(a + 0.55) * (RZ + 0.42),
        );
        look.copy(bus.position).setY(0.07);
        return 46;
      }
      if (t < 7.4) {
        eye.set(-0.42, 0.22, -0.66);
        look.set(-0.12, 0.09, -0.2);
        return 44;
      }
      eye.set(0.45, 0.85, 1.15);
      look.set(-0.05, 0.4, -1.2);
      return 50;
    }
    if (this.flying < 0) {
      if (t < 2.2) {
        eye.set(0.35, 0.3, 0.75);
        look.copy(bus.position);
        return 46;
      }
      eye.set(-0.5, 0.75, 0.95);
      look.set(0, 0.2, -0.55);
      return 54;
    }
    if (this.flying < 1.4) {
      // From the side: the whole flight, and three faces.
      eye.set(1.75, 0.55, -0.35);
      look.set(0.25, 0.3, -1.05);
      return 56;
    }
    // Down on the floor, before her shoes.
    eye.set(-0.05, -0.12, -0.5);
    look.set(BAG.x, BAG.y + 0.14, BAG.z);
    return 46;
  }

  stop() {
    this.drive?.stop(0.2);
  }
}
