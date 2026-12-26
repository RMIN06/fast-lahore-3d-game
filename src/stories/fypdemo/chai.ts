import {
  DoubleSide,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Vector3,
} from 'three';
import { fxLoop } from '../../fx/sound';
import type { FxLoop } from '../../fx/sound';
import { shake, slowMotion } from '../../fx/screen';
import { CHEER } from '../../minigames/sports/motion';
import { CLAP } from '../../minigames/classroom/poses';
import { DUCK } from '../scene/moves';
import type { FilmSet } from '../scene/set';
import { ChaiGlass } from '../scene/things';
import { Tube } from '../scene/tube';
import type { Project } from './data';
import { lerp, Machine, now, ramp, wave } from './machine';
import type { Stage } from './machine';

// Chai Kab? A kettle with a brain. It fills six glasses in one long arc, or it
// paints the judges.

const CUPS = 6;
const SPOUT = new Vector3(0.13, 0.5, -0.03);
const EACH = 0.95;

export class ChaiMachine extends Machine {
  readonly seconds = 10.5;
  private readonly cups: ChaiGlass[] = [];
  private readonly stream: Tube;
  private readonly hose: Tube;
  private readonly tea: Mesh;
  private readonly lamp: Mesh;
  private readonly head = new Group();
  private bubble: FxLoop | undefined;
  private pour: FxLoop | undefined;
  private hiss: FxLoop | undefined;
  private readonly tmp = new Vector3();
  private readonly end = new Vector3();
  private drip = 0;
  private wild = 0;
  private hit = 0;

  constructor(set: FilmSet, project: Project) {
    super(set, project);
    const { kit, group } = this;
    const steel = kit.paint('#b9bec4', 0.28, 0.85);
    const wood = kit.paint('#8a5a34', 0.7);
    kit.add(group, kit.box(0.62, 0.05, 0.27, 0.012), wood, -0.06, 0.025, 0);
    // The kettle of glass, half full.
    const glass = set.own(
      new MeshPhysicalMaterial({
        color: '#dcebea',
        roughness: 0.05,
        transparent: true,
        opacity: 0.26,
        clearcoat: 1,
        side: DoubleSide,
        depthWrite: false,
      }),
    );
    kit.add(
      group,
      kit.pipe(0.1, 0.03, 0.09, 24),
      kit.paint('#2b2e34', 0.5),
      -0.24,
      0.065,
      0,
    );
    const pot = kit.add(
      group,
      kit.lathe([
        [0.085, 0],
        [0.115, 0.06],
        [0.108, 0.15],
        [0.06, 0.215],
        [0.052, 0.235],
      ]),
      glass,
      -0.24,
      0.082,
      0,
    );
    pot.renderOrder = 4;
    pot.castShadow = false;
    this.tea = kit.add(
      group,
      kit.lathe([
        [0, 0.002],
        [0.083, 0.002],
        [0.112, 0.06],
        [0.108, 0.125],
        [0, 0.127],
      ]),
      kit.set.own(
        new MeshStandardMaterial({
          color: '#b26a34',
          roughness: 0.3,
          emissive: '#5a2a0e',
          emissiveIntensity: 0.4,
        }),
      ),
      -0.24,
      0.082,
      0,
    );
    // Tower with the spout.
    kit.add(group, kit.pipe(0.014, 0.42, 0.014), steel, 0.13, 0.26, 0.03);
    kit.add(
      group,
      kit.box(0.09, 0.16, 0.07, 0.012),
      kit.paint('#1f6d8c', 0.45),
      0.13,
      0.17,
      0.03,
    );
    this.head.position.set(SPOUT.x, SPOUT.y - 0.03, SPOUT.z + 0.06);
    kit.add(
      this.head,
      kit.box(0.07, 0.055, 0.09, 0.014),
      kit.paint('#1f6d8c', 0.45),
    );
    kit.add(
      this.head,
      kit.pipe(0.012, 0.075, 0.009),
      steel,
      0,
      0.012,
      -0.07,
      [-1.25, 0, 0],
    );
    group.add(this.head);
    this.lamp = kit.add(
      group,
      kit.pipe(0.008, 0.008),
      kit.set.own(
        new MeshStandardMaterial({
          color: '#511',
          emissive: '#ff3010',
          emissiveIntensity: 0.2,
        }),
      ),
      0.155,
      0.225,
      0.067,
      [Math.PI / 2, 0, 0],
    );
    // Six glasses in an arc before the judges.
    for (let i = 0; i < CUPS; i += 1) {
      const c = new ChaiGlass(kit, 0.95);
      c.level = 0;
      c.update();
      const a = (i / (CUPS - 1) - 0.5) * 1.7;
      c.group.position.set(
        0.05 + Math.sin(a) * 0.42,
        0,
        -0.03 - Math.cos(a) * 0.24,
      );
      group.add(c.group);
      this.cups.push(c);
    }
    const chai = set.own(
      new MeshStandardMaterial({
        color: '#c07a40',
        roughness: 0.15,
        emissive: '#6b3413',
        emissiveIntensity: 0.35,
      }),
    );
    this.stream = new Tube(chai, (t) => 0.0052 - 0.0016 * t);
    this.stream.mesh.visible = false;
    set.own(this.stream.mesh.geometry);
    this.hose = new Tube(kit.paint('#e6e2d6', 0.5), () => 0.011);
    set.own(this.hose.mesh.geometry);
    group.add(this.stream.mesh, this.hose.mesh);
    this.rest();

    const lid = new Group();
    kit.add(
      lid,
      kit.pipe(0.056, 0.012, 0.05, 22),
      kit.paint('#c33a2c', 0.4),
      0,
      0.006,
    );
    kit.add(
      lid,
      kit.pipe(0.012, 0.022, 0.016),
      kit.paint('#22252b', 0.5),
      0,
      0.022,
    );

    this.plug(new Vector3(0.36, 0.012, 0.22), new Vector3(0.2, 0.03, 0.12));
    this.crack(
      new Vector3(-0.1, 0.468, 0.062),
      new Vector3(0.02, 0.488, 0.062),
    );
    this.bolt(new Vector3(0.13, SPOUT.y - 0.03, 0.078));
    this.knob(new Vector3(0.13, 0.155, 0.068), 2.2, 0.026);
    this.presses(
      new Vector3(-0.24, 0.318, 0),
      lid,
      new Vector3(-0.21, 0.372, 0.03),
    );
    kit.fuse(this.head);
    kit.fuse(group);
  }

  /** The hose lies as it should: from the kettle up to the spout. */
  private rest() {
    const { hose } = this;
    hose.a.set(-0.16, 0.26, 0.03);
    hose.b.set(-0.15, 0.47, 0.05);
    hose.c.set(-0.08, 0.48, 0.05);
    hose.d.set(SPOUT.x - 0.03, SPOUT.y - 0.012, SPOUT.z + 0.06);
    hose.update();
  }

  protected live(dt: number) {
    if (this.shown) return;
    // The loose head of the spout hangs until its screw sits.
    const loose = 1 - (this.parts.find((p) => p.screw)?.screw?.share ?? 1);
    this.head.rotation.z = loose * (0.16 + 0.03 * Math.sin(this.time * 2.3));
    this.drip += dt;
  }

  protected open(stage: Stage) {
    this.lamp.material = this.kit.set.own(
      new MeshStandardMaterial({
        color: '#1f9d4a',
        emissive: '#2bff70',
        emissiveIntensity: 1.4,
      }),
    );
    stage.play('switch', this.tmp.set(0.6, 0.05, 0.1));
    const at = stage.world(this.tmp.set(-0.24, 0.2, 0));
    this.bubble = fxLoop('fx-demo-bubble', { gain: 0, at });
    this.pour = fxLoop('fx-demo-pour', { gain: 0, at });
    if (this.broken) this.hiss = fxLoop('fx-demo-hiss', { gain: 0, at });
  }

  private cupTop(i: number, out: Vector3) {
    return out.copy(this.cups[i]!.group.position).setY(0.075);
  }
  /** The stream from the spout to a place. */
  private arc(from: Vector3, to: Vector3, high: number, k: number) {
    const { stream } = this;
    stream.a.copy(from);
    stream.d.copy(to);
    stream.b.lerpVectors(from, to, 0.3).setY(from.y + high);
    stream.c.lerpVectors(from, to, 0.85).setY(from.y + high * 0.75);
    stream.length = Math.max(0.03, k);
    stream.mesh.visible = k > 0.02;
    stream.update();
  }

  show(dt: number, t: number, stage: Stage) {
    const boil = ramp(t, 0.2, 1.4);
    this.bubble?.set({ gain: boil * (1 - ramp(t, 8.6, 9.6)) });
    this.tea.scale.y = 1 + 0.02 * boil * Math.sin(t * 23);
    if (stage.random() < dt * 14 * boil)
      stage.steam.emit({
        x: -0.24,
        y: 0.34,
        z: 0,
        vx: 0.02,
        vy: 0.22,
        vz: -0.02,
        life: 1.6,
        from: 0.04,
        to: 0.22,
        thick: 0.2,
      });
    if (this.broken) this.fail(dt, t, stage);
    else this.serve(dt, t, stage);
  }

  private serve(dt: number, t: number, stage: Stage) {
    const s = (t - 1.7) / EACH;
    const i = Math.min(CUPS - 1, Math.max(0, Math.floor(s)));
    const k = s - i;
    const on = s >= 0 && s < CUPS;
    const mouth = this.tmp.set(SPOUT.x, SPOUT.y - 0.005, SPOUT.z - 0.045);
    if (on) {
      this.cupTop(i, this.end);
      // From glass to glass in one line, without a drop between them.
      if (i > 0 && k < 0.22) {
        const before = this.cups[i - 1]!.group.position;
        this.end.x = lerp(before.x, this.end.x, k / 0.22);
        this.end.z = lerp(before.z, this.end.z, k / 0.22);
        this.end.y += 0.03 * Math.sin((k / 0.22) * Math.PI);
      }
      this.end.y = 0.02 + this.cups[i]!.level * 0.06;
      this.arc(mouth, this.end, 0.2, ramp(s, 0, 0.35));
      const c = this.cups[i]!;
      c.level = Math.min(1, c.level + (dt / EACH) * 1.12);
      c.update();
      this.head.rotation.y =
        Math.atan2(-(this.end.x - SPOUT.x), -(this.end.z - SPOUT.z)) * 0.6;
    } else if (this.stream.mesh.visible && s >= CUPS) {
      // The last bit falls.
      this.stream.mesh.visible = false;
      stage.play('pop', this.cups[CUPS - 1]!.group.position, 0.7);
    }
    this.pour?.set({
      gain: on ? 1 : 0,
      rate: 0.9 + 0.35 * Math.max(0, Math.min(1, k)),
    });
    // All together: a cheer, and each judge has a glass.
    if (now(t, dt, 7.7)) {
      stage.set.sound('applause', undefined, 0.8);
      for (const j of stage.judges) j.play(CLAP);
      stage.zoya.play(CHEER);
      stage.hamza.play(CHEER);
      stage.say(1, this.project.good[0]!);
    }
  }

  private fail(dt: number, t: number, stage: Stage) {
    const { hose, tmp } = this;
    const GO = 2.1;
    if (t < GO) {
      // It shakes, it swells…
      const k = ramp(t, 0.8, GO);
      this.group.rotation.z = Math.sin(t * 61) * 0.008 * k;
      this.head.rotation.z = Math.sin(t * 40) * 0.12 * k;
      hose.b.y = 0.47 + 0.06 * k * Math.sin(t * 30);
      hose.update();
      return;
    }
    if (now(t, dt, GO)) {
      this.group.rotation.z = 0;
      stage.play('pop', tmp.set(0, 0.5, 0), 1.3);
      stage.play('spark', tmp, 0.25);
      shake(0.05, 0.5);
      slowMotion(0.35, 1.5);
      for (const j of stage.judges) j.play(DUCK);
      stage.zoya.play(DUCK);
      this.crackAway();
    }
    const force = 1 - ramp(t, 7, 8.6);
    this.wild += dt * (9 + 5 * Math.sin(t * 1.7));
    // The hose is a snake now. Its head looks from judge to judge.
    const aim = Math.floor((t - GO) / 1.05) % 3;
    const who = stage.judges[aim]!;
    const x = (aim - 1) * 0.55 + Math.sin(this.wild) * 0.18 * force;
    hose.d.set(
      lerp(0.02, 0.12, 0.5) + Math.sin(this.wild * 0.8) * 0.2 * force,
      0.2 + (0.36 + 0.12 * Math.sin(this.wild * 1.3)) * force,
      -0.02 + Math.cos(this.wild * 0.9) * 0.1 * force,
    );
    hose.c.set(hose.d.x * 0.6 - 0.05, hose.d.y - 0.03 * force, hose.d.z + 0.16);
    hose.b.set(-0.15, 0.5 * force + 0.2, 0.05);
    hose.update();
    this.hiss?.set({
      gain: force,
      rate: 0.9 + 0.2 * Math.sin(this.wild),
      at: stage.world(tmp.copy(hose.d)),
    });
    if (force > 0.05) {
      stage.world(tmp.copy(hose.d), tmp);
      const w = stage.world(this.end.set(x, 1.4 - 0.78, -1.5), this.end);
      const T = 0.42;
      const v = [
        (w[0] - tmp.x) / T,
        (w[1] - tmp.y) / T + 0.5 * 9.8 * T,
        (w[2] - tmp.z) / T,
      ];
      stage.drops.emit(
        tmp,
        v[0]! * force,
        v[1]! * force,
        v[2]! * force,
        Math.ceil(dt * 190),
        0.9,
        0.009,
      );
    }
    // Who is hit gets spots, glass after glass falls over.
    if (
      t > GO + 0.5 &&
      this.hit < Math.floor((t - GO + 0.55) / 1.05) &&
      this.hit < 3
    ) {
      stage.stain(this.hit);
      stage.play('splash', this.end.set((this.hit - 1) * 0.55, 0.7, -1.5), 1);
      who.play(DUCK);
      stage.say(this.hit, this.project.bad[this.hit]!);
      const cup = this.cups[this.hit * 2]!;
      cup.group.rotation.z = 1.5;
      cup.group.position.y = 0.024;
      this.hit += 1;
    }
    for (let i = 0; i < CUPS; i += 1) {
      const c = this.cups[i]!;
      if (c.group.rotation.z > 1) continue;
      c.level = Math.min(0.8, c.level + dt * 0.12);
      c.update();
    }
  }
  private crackAway() {
    for (const p of this.parts) if (p.tape) p.thing.visible = false;
    this.stream.mesh.visible = false;
  }

  film(t: number, eye: Vector3, look: Vector3): number {
    if (!this.broken) {
      if (t < 1.7) {
        eye.set(-0.55 + t * 0.08, 0.34, 0.62);
        look.set(-0.18, 0.24, 0);
        return 44;
      }
      const k = ramp(t, 1.7, 7.2);
      if (t < 7.5) {
        // Low along the glasses: the arc passes over the camera's nose.
        eye.set(lerp(-0.62, 0.72, k), 0.17, -0.62);
        look.set(lerp(-0.12, 0.16, k), 0.17, -0.06);
        return 50;
      }
      eye.set(0.35, 0.72, 1.15);
      look.set(0, 0.55, -1.4);
      return 50;
    }
    if (t < 2.1) {
      eye.set(0.42, 0.42, 0.62);
      look.set(-0.05, 0.32, 0);
      return 46;
    }
    const k = wave(t, 2.1, 2.6, 6, 7.4);
    eye.set(lerp(0.75, -0.85, k * 0.5), 0.6, 0.75 - 0.2 * k);
    look.set(0, 0.52, -0.95);
    return 56;
  }

  stop() {
    this.bubble?.stop(0.3);
    this.pour?.stop(0.1);
    this.hiss?.stop(0.3);
  }
}
