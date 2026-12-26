import {
  DoubleSide,
  Group,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import type { Mesh } from 'three';
import { shake, slowMotion } from '../../fx/screen';
import { fxLoop } from '../../fx/sound';
import type { FxLoop } from '../../fx/sound';
import { CLAP } from '../../minigames/classroom/poses';
import { CHEER, DISMAY } from '../../minigames/sports/motion';
import { DUCK } from '../scene/moves';
import type { FilmSet } from '../scene/set';
import { Tube } from '../scene/tube';
import type { Project } from './data';
import { lerp, Machine, now, ramp, smooth } from './machine';
import type { Stage } from './machine';

// Paani Bot and Gulabo. She is a rose with character: she hangs her head, she
// lifts it, or she grows until she can read the judges' notes.

const POT = new Vector3(-0.24, 0, -0.06);
const LEAVES = 9;

export class PlantMachine extends Machine {
  readonly seconds = 11;
  private readonly stem: Tube;
  private readonly head = new Group();
  private readonly petals: Group[] = [];
  private readonly leaves: Group[] = [];
  private readonly glasses = new Group();
  private readonly soil: MeshStandardMaterial;
  private readonly water: Mesh;
  private readonly arm = new Group();
  private readonly fore = new Group();
  private readonly hose: Tube;
  private pump: FxLoop | undefined;
  private pour: FxLoop | undefined;
  private stretch: FxLoop | undefined;
  /** 0 thirsty, 1 happy, above 1: too much. */
  private life = 0;
  private readonly tmp = new Vector3();
  private readonly rose = new Vector3();
  private took = false;

  constructor(set: FilmSet, project: Project) {
    super(set, project);
    const { kit, group } = this;
    const clay = kit.paint('#b5613c', 0.85);
    kit.add(
      group,
      kit.lathe([
        [0, 0],
        [0.075, 0],
        [0.1, 0.13],
        [0.112, 0.13],
        [0.112, 0.155],
        [0.097, 0.155],
        [0.094, 0.135],
      ]),
      clay,
      POT.x,
      0,
      POT.z,
    );
    this.soil = set.own(
      new MeshStandardMaterial({ color: '#8a6a48', roughness: 1 }),
    );
    kit.add(group, kit.pipe(0.095, 0.01), this.soil, POT.x, 0.135, POT.z);
    const name = kit.sign(0.11, 0.045, 160, (g, w, h) => {
      g.fillStyle = '#fbf6e6';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#b3261e';
      g.font = '700 34px "Segoe Print", cursive';
      g.textAlign = 'center';
      g.fillText('Gulabo', w / 2, h * 0.68);
    });
    name.mesh.position.set(POT.x, 0.075, POT.z + 0.0945);
    name.mesh.rotation.x = -0.18;
    group.add(name.mesh);

    const green = kit.paint('#3f7d3a', 0.7);
    this.stem = new Tube(
      green,
      (t) => 0.0085 - 0.0035 * t + 0.004 * Math.max(0, this.life - 1),
    );
    set.own(this.stem.mesh.geometry);
    group.add(this.stem.mesh);
    this.flower();
    for (let i = 0; i < LEAVES; i += 1) {
      const l = new Group();
      const blade = kit.add(l, new SphereGeometry(1, 10, 6), green, 0.05, 0, 0);
      blade.scale.set(0.05, 0.004, 0.022);
      group.add(l);
      this.leaves.push(l);
    }

    // Tank with water that one can see.
    const clear = set.own(
      new MeshPhysicalMaterial({
        color: '#dff1f5',
        roughness: 0.05,
        transparent: true,
        opacity: 0.25,
        side: DoubleSide,
        depthWrite: false,
      }),
    );
    kit.add(
      group,
      kit.box(0.24, 0.04, 0.17, 0.008),
      kit.paint('#2f5d4e', 0.5),
      0.3,
      0.02,
      -0.04,
    );
    const box = kit.add(
      group,
      kit.box(0.2, 0.22, 0.14, 0.012),
      clear,
      0.3,
      0.15,
      -0.04,
    );
    box.castShadow = false;
    box.renderOrder = 4;
    this.water = kit.add(
      group,
      kit.box(0.188, 0.16, 0.128),
      set.own(
        new MeshStandardMaterial({
          color: '#4fa3c9',
          roughness: 0.1,
          transparent: true,
          opacity: 0.72,
        }),
      ),
      0.3,
      0.122,
      -0.04,
    );
    // The arm: a base, two limbs and a rose at the end.
    const steel = kit.paint('#d9dade', 0.35, 0.6);
    kit.add(
      group,
      kit.pipe(0.05, 0.05, 0.04, 20),
      kit.paint('#22252b', 0.5),
      0.04,
      0.025,
      -0.02,
    );
    this.arm.position.set(0.04, 0.05, -0.02);
    kit.add(this.arm, kit.box(0.03, 0.32, 0.03, 0.006), steel, 0, 0.16);
    this.fore.position.set(0, 0.32, 0);
    kit.add(this.fore, kit.box(0.27, 0.026, 0.026, 0.006), steel, -0.125, 0, 0);
    kit.add(
      this.fore,
      kit.pipe(0.022, 0.034),
      kit.paint('#e8b92e', 0.4),
      0,
      0,
      0,
      [Math.PI / 2, 0, 0],
    );
    kit.add(this.fore, kit.pipe(0.007, 0.05), steel, -0.26, -0.025);
    kit.add(
      this.fore,
      kit.pipe(0.024, 0.016, 0.01),
      kit.paint('#1f6d8c', 0.45),
      -0.26,
      -0.056,
    );
    this.arm.add(this.fore);
    group.add(this.arm);
    this.hose = new Tube(kit.paint('#e6e2d6', 0.5), () => 0.0095);
    set.own(this.hose.mesh.geometry);
    this.hose.a.set(0.2, 0.05, 0.03);
    this.hose.b.set(0.17, 0.05, 0.1);
    this.hose.c.set(0.1, 0.3, 0.09);
    this.hose.d.set(0.045, 0.37, 0.005);
    this.hose.update();
    group.add(this.hose.mesh);

    const lid = new Group();
    kit.add(
      lid,
      kit.box(0.21, 0.014, 0.15, 0.006),
      kit.paint('#2f5d4e', 0.5),
      0,
      0.007,
    );
    kit.add(lid, kit.pipe(0.018, 0.02), kit.paint('#22252b', 0.5), 0, 0.022);

    this.plug(new Vector3(0.42, 0.012, 0.2), new Vector3(-0.2, 0.06, 0.05));
    this.crack(
      new Vector3(0.09, 0.225, 0.092),
      new Vector3(0.16, 0.115, 0.092),
    );
    this.knob(new Vector3(0.3, 0.13, 0.034), -2.4, 0.03);
    this.bolt(new Vector3(0.04, 0.37, -0.002), 0.012);
    this.presses(
      new Vector3(0.3, 0.262, -0.04),
      lid,
      new Vector3(0.33, 0.325, -0.01),
    );
    kit.fuse(this.fore);
    kit.fuse(this.arm);
    kit.fuse(this.glasses);
    kit.fuse(group);
    this.grow();
  }

  private flower() {
    const { kit, head } = this;
    const pink = this.set.own(
      new MeshStandardMaterial({
        color: '#e0457b',
        roughness: 0.6,
        emissive: '#7a1238',
        emissiveIntensity: 0.25,
        side: DoubleSide,
      }),
    );
    kit.add(head, new SphereGeometry(0.021, 14, 10), '#f2c53d', 0, 0.012);
    for (let i = 0; i < 9; i += 1) {
      const turn = new Group();
      turn.rotation.y = (i / 9) * Math.PI * 2;
      const p = new Group();
      const leaf = kit.add(p, new SphereGeometry(1, 10, 6), pink, 0.036, 0, 0);
      leaf.scale.set(0.036, 0.005, 0.019);
      turn.add(p);
      head.add(turn);
      this.petals.push(p);
    }
    // For later: what she takes from Sir Kitna.
    const frame = kit.paint('#1b1b1e', 0.3);
    for (const x of [-0.021, 0.021])
      kit.add(
        this.glasses,
        new TorusGeometry(0.018, 0.0028, 8, 22),
        frame,
        x,
        0,
        0,
      );
    kit.add(this.glasses, kit.box(0.01, 0.003, 0.003), frame);
    this.glasses.position.set(0, 0.036, 0.012);
    this.glasses.rotation.x = -1.25;
    this.glasses.visible = false;
    head.add(this.glasses);
    this.group.add(head);
  }

  /** Stem, leaves and flower as the plant feels. */
  private grow() {
    const { stem, life, tmp } = this;
    const sad = 1 - Math.min(1, life),
      big = Math.max(0, life - 1);
    const sway = Math.sin(this.time * 1.7) * (0.008 + 0.1 * big);
    stem.a.set(POT.x, 0.135, POT.z);
    const up = 0.3 + 1.25 * Math.min(1, big * 1.5);
    // Too big: over the arm, up, and down again towards the judges.
    const over = Math.max(0, big - 0.35) / 0.65;
    stem.b.set(POT.x + sway * 0.4, 0.135 + up * 0.75, POT.z);
    stem.c.set(
      POT.x + 0.05 * sad + over * 0.25 + sway,
      0.135 + up * lerp(1.05, 1, sad) + over * 0.25,
      POT.z - over * 0.95,
    );
    stem.d.set(
      POT.x + 0.13 * sad + over * 0.32 + sway * 1.4,
      0.135 + up * lerp(1, 0.52, sad) - over * 0.62,
      POT.z + 0.05 * sad - over * 1.12,
    );
    stem.update();
    const { head } = this;
    head.position.copy(stem.d);
    stem.point(0.96, tmp);
    tmp.subVectors(stem.d, tmp).normalize();
    head.quaternion.setFromUnitVectors(UP, tmp);
    head.scale.setScalar(1 + 1.7 * Math.min(1, big));
    const shut = 1.15 * sad + 0.12 - 0.2 * Math.min(1, big);
    for (const p of this.petals)
      p.rotation.z = shut + 0.05 * Math.sin(this.time * 2 + p.id);
    for (let i = 0; i < LEAVES; i += 1) {
      const l = this.leaves[i]!;
      // Three belong to her; the others come when she is too big.
      const there = i < 3 ? 1 : smooth(big * 5 - (i - 3) * 0.45);
      l.visible = there > 0.02;
      if (!l.visible) continue;
      stem.point(
        i < 3 && big === 0 ? 0.25 + i * 0.2 : 0.1 + (i / LEAVES) * 0.82,
        l.position,
      );
      l.rotation.set(
        0,
        i * 2.4,
        lerp(0.35, -0.85, sad) + 0.05 * Math.sin(this.time * 2 + i),
      );
      l.scale.setScalar(there * (1 + big * 1.6));
    }
  }

  protected live() {
    this.grow();
    if (this.shown) return;
    const loose = 1 - (this.parts.find((p) => p.screw)?.screw?.share ?? 1);
    this.fore.rotation.z =
      0.12 + loose * (0.5 + 0.04 * Math.sin(this.time * 2.4));
  }

  protected open(stage: Stage) {
    stage.play('switch', this.tmp.set(0.6, 0.05, 0.1));
    const at = stage.world(this.tmp.set(0.2, 0.1, 0));
    this.pump = fxLoop('fx-demo-motor', { gain: 0, at });
    this.pour = fxLoop('fx-demo-pour', { gain: 0, at });
    if (this.broken) this.stretch = fxLoop('fx-demo-grow', { gain: 0, at });
    for (const p of this.parts) if (p.screw) p.thing.visible = false;
  }

  show(dt: number, t: number, stage: Stage) {
    const { arm, fore, rose, broken } = this;
    const go = ramp(t, 0.6, 2.2);
    // The arm swings round to the pot and bows.
    arm.rotation.y =
      lerp(-0.75, -0.12, go) +
      (broken ? 0.16 * Math.sin(t * 9) * ramp(t, 3, 4) : 0);
    fore.rotation.z = lerp(0.12, 0.02, go) + 0.02 * Math.sin(t * 5);
    const wet = broken
      ? ramp(t, 2.3, 2.5)
      : ramp(t, 2.3, 2.6) * (1 - ramp(t, 5.4, 5.6));
    this.pump?.set({
      gain: go * (broken ? 1 : 1 - ramp(t, 5.6, 6)),
      rate: broken ? 1 + 0.8 * ramp(t, 3, 6) : 1,
    });
    this.pour?.set({ gain: wet, rate: 1.2 });
    fore.updateWorldMatrix(true, false);
    if (wet > 0.1 && t < 9.6) {
      rose.set(-0.26, -0.066, 0).applyMatrix4(fore.matrixWorld);
      stage.drops.emit(
        rose,
        0,
        -0.5,
        0,
        Math.ceil(dt * (broken ? 240 : 110)),
        broken ? 1.6 : 0.26,
        0.005,
      );
      this.water.scale.y = Math.max(0.12, this.water.scale.y - dt * 0.09);
      this.water.position.y = 0.042 + 0.08 * this.water.scale.y;
      this.soil.color.lerp(WET, dt * 0.8);
    }
    if (!broken) {
      this.life = ramp(t, 3.6, 6.2);
      if (now(t, dt, 4.6)) stage.play('leaf', this.head.position);
      if (now(t, dt, 6.3)) {
        stage.set.sound('applause', undefined, 0.8);
        for (const j of stage.judges) j.play(CLAP);
        stage.zoya.play(CHEER);
        stage.hamza.play(CHEER);
        stage.say(2, this.project.good[0]!);
      }
      return;
    }
    this.life = ramp(t, 2.8, 4) + 1.05 * smooth((t - 4) / 3.6);
    const fast = t > 4 && t < 7.6 ? 1 : 0;
    this.stretch?.set({ gain: fast, rate: 1 + 0.1 * (t - 4) });
    this.group.rotation.z = 0.004 * fast * Math.sin(t * 50);
    for (const at of [4.3, 5, 5.7, 6.4])
      if (now(t, dt, at)) stage.play('leaf', this.head.position);
    if (now(t, dt, 4.4)) {
      stage.say(0, this.project.bad[0]!);
      shake(0.03, 2.4);
      stage.zoya.play(DISMAY);
    }
    if (now(t, dt, 6.3)) for (const j of stage.judges) j.play(DUCK);
    if (now(t, dt, 7.4)) {
      // Face to face with Sir Kitna: the second pair, up in his hair, is hers now.
      slowMotion(0.45, 1);
      this.took = true;
      this.glasses.visible = true;
      stage.play('pop', this.head.position, 1);
      stage.say(1, this.project.bad[1]!);
      stage.hamza.play(DISMAY);
    }
    if (now(t, dt, 9.2))
      stage.set.say('Zoya', this.project.bad[2]!, stage.zoya, 'shout');
  }
  get hasGlasses() {
    return this.took;
  }

  film(t: number, eye: Vector3, look: Vector3): number {
    if (!this.broken) {
      if (t < 6.2) {
        const k = ramp(t, 0.4, 5.6);
        eye.set(lerp(0.18, -0.62, k), lerp(0.5, 0.36, k), 0.62);
        look.set(lerp(-0.06, POT.x + 0.02, k), 0.27, -0.04);
        return 44;
      }
      eye.set(0.42, 0.7, 1.05);
      look.set(-0.12, 0.5, -1.1);
      return 50;
    }
    if (t < 3.9) {
      eye.set(0.1, 0.45, 0.72);
      look.set(-0.18, 0.26, -0.04);
      return 46;
    }
    if (t < 7.2) {
      // She grows past the camera, and it has to look up.
      eye.set(-0.95, 0.35, 0.85);
      look.set(-0.2, lerp(0.35, 1.15, ramp(t, 4, 6.6)), -0.6);
      return 60;
    }
    eye.set(-1.05, 0.95, -0.55);
    look.set(0.02, 0.82, -1.3);
    return 50;
  }

  stop() {
    this.pump?.stop(0.4);
    this.pour?.stop(0.2);
    this.stretch?.stop(0.3);
  }
}
const UP = new Vector3(0, 1, 0);
const WET = new MeshStandardMaterial({ color: '#4a3422' }).color;
