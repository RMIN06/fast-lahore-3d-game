import {
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  BufferGeometry,
  Float32BufferAttribute,
  Matrix4,
  MeshPhysicalMaterial,
  Quaternion,
  Vector3,
} from 'three';
import type { Mesh, Object3D } from 'three';
import type { Stance } from '../../../minigames/sports/athlete';
import { PICK_UP } from '../../../minigames/sports/motion';
import {
  ARGUE,
  ARMS_WIDE,
  CALL_FOR_IT,
  HANDS_ON_HEAD,
  HANDS_ON_HIPS,
  LEAP,
  POINT_PASSER,
} from '../../../minigames/sports/motion-futsal';
import { DISMAY } from '../../../minigames/sports/motion';
import { CLAP, GIGGLE, POINT } from '../../../minigames/classroom/poses';
import {
  balloon,
  BALLOONS,
  banner,
  bicycle,
  chutney,
  cooler,
  crocodile,
  flow,
  flowing,
  neckCard,
  paperPlate,
  plate,
  pond,
  ripple,
  rubberDuck,
  samosa,
  suitcase,
} from '../props';
import { ramp, RumourSet, spring } from './base';
import type { Kit, Solid } from './base';

const TAU = Math.PI * 2;
const m = new Matrix4(),
  q = new Quaternion(),
  p = new Vector3(),
  s = new Vector3();

// ---------------------------------------------------------------- the samosa

const CAR = 2.35;

export class SamosaSet extends RumourSet {
  private readonly pastry = new Group();
  private readonly turn = new Group();
  private readonly lake: Object3D;
  private readonly plate: Object3D;
  private readonly paper: Object3D;
  constructor(kit: Kit) {
    super(kit);
    const { shop } = this;
    const body = samosa(shop);
    this.turn.add(body);
    this.pastry.add(this.turn);
    this.own('samosa', this.pastry);
    this.lake = this.own('chutney', chutney(shop), 1.5, -0.3);
    this.plate = this.own('plate', plate(shop, 'TASTY 1', 1.15));
    this.paper = this.own('paper', paperPlate(shop));
    this.usual(['bench', 'bin', 'bag', 'umbrella']);
  }
  long(level: number): number {
    return [6.4, 6.6, 7.6, 7.4][level]!;
  }
  solids(): readonly Solid[] {
    const base: Solid[] = [[-4.4, -2.6, 0.7]];
    return this.level === 0
      ? base
      : [[this.pastry.position.x, this.pastry.position.z, 1.75], ...base];
  }
  protected open(level: number): void {
    const { pastry, turn, lake, paper } = this;
    turn.rotation.set(0, 0, 0);
    turn.position.set(0, 0, 0);
    this.plate.position.set(0, -9, 0);
    paper.position.set(0.55, 0, 0.7);
    paper.rotation.set(0, 0, 0);
    if (level === 0) {
      pastry.scale.setScalar(0.075);
      pastry.position.set(0.2, 1.0, 0.32);
      this.put(0, 0, 0, Math.PI);
      this.put(1, 1.7, -0.7, Math.PI * 0.8);
      this.put(2, -1.8, -0.6, -Math.PI * 0.8);
      this.put(3, -3.4, -3.1, Math.PI);
      this.put(4, 3.2, -2.4, Math.PI * 0.9);
      return;
    }
    pastry.scale.setScalar(CAR);
    pastry.rotation.y = 0.5;
    if (level === 1) {
      pastry.position.set(0, 11, -1.4);
      this.put(0, -0.2, 1.5, Math.PI);
      this.put(1, 2.7, 0.7, Math.PI * 0.6);
      this.put(2, -2.7, 0.4, -Math.PI * 0.6);
      this.put(3, -3.1, -2.6, Math.PI);
      this.put(4, 3.3, -3.1, Math.PI);
    } else {
      pastry.position.set(level === 2 ? -5.2 : -4.4, 0, -1.2);
      lake.scale.setScalar(0.01);
      this.put(0, -1.4, 0.9, Math.PI / 2);
      this.put(1, 1.1, 1.1, Math.PI / 2);
      this.put(2, 3.6, 0.9, Math.PI / 2);
      this.put(3, 3.7, -2.4, Math.PI / 2);
      this.put(4, -1.2, -3.4, Math.PI * 0.8);
      if (level === 3) lake.scale.set(3.1, 3.1, 3.1);
    }
  }
  protected act(t: number, dt: number): void {
    const { pastry, turn, lake } = this;
    const { level } = this;
    if (level === 0) {
      // Out of the hand, one bounce, one roll.
      this.cue(0.1, () => this.who(0).play(PICK_UP, 0.5, 0.5));
      const f = Math.max(0, t - 1.7);
      const y = Math.max(0.0, 1.0 - 4.9 * f * f);
      const hop =
        f > 0.452 ? Math.max(0, 1.1 * (f - 0.452) - 4.9 * (f - 0.452) ** 2) : 0;
      pastry.position.y = y + hop;
      pastry.position.z = 0.32 + Math.min(0.45, f * 0.6);
      turn.rotation.x = Math.min(TAU / 3, f * 3);
      if (t < 1.7) pastry.position.y = 1 + Math.sin(t * 5) * 0.008;
      this.cue(2.15, () => {
        this.sound('fx-rumours-crunch', 0.2, 0, 0.6);
        this.dust(0.2, 0.6, 0.16, 6, '#d9a75c');
        this.who(0).play(DISMAY);
      });
      this.cue(3, () => this.who(1).play(GIGGLE));
      this.cue(3.2, () => {
        this.sound(
          this.who(1).body === 'female' ? 'fx-laughs-woman' : 'fx-laughs-man',
          1.7,
          1.5,
          -0.7,
          { gain: 0.7 },
        );
        this.who(2).play(POINT);
      });
      this.watch(0, pastry.position.x, 0.1, 1, false);
      for (const i of [1, 2]) this.watch(i, 0.2, 0.3, 0.6);
      return;
    }
    if (level === 1) {
      const f = Math.max(0, t - 0.5);
      const land = 1.45;
      if (f < land) pastry.position.y = 11 * (1 - (f / land) ** 2);
      else {
        const b = f - land;
        pastry.position.y = b < 0.62 ? Math.max(0, 3 * b - 4.84 * b * b) : 0;
        const squash = Math.exp(-b * 5) * Math.cos(b * 17) * 0.17;
        pastry.scale.set(
          CAR * (1 + squash),
          CAR * (1 - squash),
          CAR * (1 + squash),
        );
      }
      this.cue(0.6, () => {
        for (let i = 0; i < 5; i += 1) this.watch(i, 0, 7, -1.4);
        this.sound('fx-rumours-swirl', 0, 6, 0, { gain: 0.6 });
      });
      this.cue(0.5 + land, () => {
        this.thud(0, -1.4, 1.1);
        this.sound('fx-rumours-crunch', 0, 1, -1.4, { gain: 1.4, rate: 0.6 });
        this.dust(0, -1.4, 2.2, 46);
        this.dust(0, -1.4, 1.5, 20, '#e0a552');
        for (let i = 0; i < 5; i += 1) this.who(i).play(LEAP, 1, 0.08);
        this.sound('fx-laughs-yelp', -1, 1.5, 0.5);
      });
      this.cue(3.3, () => {
        for (let i = 1; i < 5; i += 1)
          this.who(i).play(i % 2 ? HANDS_ON_HEAD : POINT);
        this.sound('fx-laughs-gasp', 0, 1.5, 0);
        this.walk(0, -0.5, 2.7, 2.6);
      });
      this.cue(4.5, () => {
        this.who(0).stand(ARMS_WIDE);
        this.watch(0, 0, 2, -1.4);
      });
      return;
    }
    // It rolls, over its edges, bump by bump.
    const from = level === 2 ? -5.2 : -4.4,
      to = level === 2 ? 1.3 : 1.5;
    const k = ramp(t, level === 2 ? 0.9 : 0.6, level === 2 ? 4.4 : 3.9);
    const x = from + (to - from) * k;
    const angle = -k * TAU;
    pastry.position.x = x;
    pastry.rotation.y = 0;
    turn.rotation.z = angle;
    // The middle of the pastry goes round; its low edge stays on the ground.
    const mid = 0.45,
      tilt = Math.abs(Math.sin(angle * 1.5));
    const up = mid + tilt * 0.14;
    turn.position.set(
      Math.sin(angle) * mid,
      up - Math.cos(angle) * mid - (1 - tilt) * 0,
      0,
    );
    if (k >= 1) turn.position.set(0, 0, 0);
    const rolling = k > 0.02 && k < 0.99;
    if (rolling)
      this.loop('fx-rumours-roll', {
        gain: 1.1,
        rate: 0.9 + 0.3 * Math.sin(k * Math.PI),
        at: [x, 0.5, -1.2],
      });
    else this.endLoop('fx-rumours-roll');
    for (const [i, at] of [
      [1, 1.6],
      [2, 2.2],
      [3, 2.7],
      [0, 1.2],
    ] as const)
      this.cue(at, () => {
        const g = this.who(i);
        g.play(LEAP);
        this.sound('fx-laughs-yelp', 0, 1.5, 1, {
          gain: 0.7,
          rate: 0.95 + this.kit.random() * 0.15,
        });
      });
    this.cue(1.7, () => this.walk(0, -2.6, 2.7, 3.4));
    this.cue(2.2, () => this.walk(1, 0.6, 3.6, 3.6));
    this.cue(2.8, () => this.walk(2, 4.7, 2.6, 3.6));
    if (level === 2) {
      const open = ramp(t, 3.1, 4.6);
      lake.scale.setScalar(0.01 + 3.2 * open);
    }
    const wet = level === 2 ? 3.6 : 2.9;
    this.cue(wet, () => {
      this.sound('fx-rumours-splosh', 1, 0.3, -0.5, { gain: 1.3 });
      for (let n = 0; n < 3; n += 1)
        this.kit.drops?.splash(
          this.spot(0.4 + n * 0.8, 0.3, -0.4),
          ['#4b8a22', '#3a6f18', '#76ab39'],
          34,
          4.6,
          0.055,
          this.kit.at.y,
        );
    });
    this.cue(wet + 0.9, () => {
      this.sound('fx-rumours-splosh', 1.6, 0.3, -0.5, { rate: 0.85 });
      this.kit.drops?.splash(
        this.spot(1.6, 0.4, 0.5),
        ['#4b8a22', '#3a6f18', '#8ec04a'],
        40,
        3.8,
        0.05,
        this.kit.at.y,
      );
      this.thud(1.4, -1, 0.5);
    });
    this.cue(5, () => {
      this.who(0).play(HANDS_ON_HEAD);
      this.who(1).play(ARGUE);
      this.who(2).play(POINT);
      this.who(4).play(CALL_FOR_IT);
      this.sound('fx-laughs-crowd', 1, 1.5, 1, { gain: 0.7 });
      for (const i of [0, 1, 2, 3, 4]) this.watch(i, 1.4, 1.5, -1);
    });
    if (level === 3) {
      // On the far side, low on the wall, turning with the pastry.
      this.plate.visible = k >= 0.995;
      this.plate.position.set(2.54, 0.68, -1.8);
      this.plate.rotation.set(-0.37, 2.096, 0, 'YXZ');
    }
    void dt;
  }
  shot(t: number, eye: Vector3, target: Vector3): void {
    if (this.level === 0) {
      eye.set(0.9 - t * 0.05, 1.35, 3.6 - t * 0.12);
      target.set(0.15, 0.95 - ramp(t, 1.7, 2.6) * 0.45, 0);
    } else if (this.level === 1) {
      eye.set(3.4 - t * 0.35, 1.2 + ramp(t, 2, 6) * 0.9, 7.6);
      target.set(0, 3.6 - ramp(t, 0.7, 1.9) * 2.2, -1);
    } else {
      eye.set(-1.5 + t * 0.4, 1.5 + ramp(t, 3, 7) * 1.4, 7.8);
      target.set(-1.6 + ramp(t, 0.6, 4.5) * 2.4, 1.3, -1);
    }
  }
}

// ---------------------------------------------------------------- the bicycle

/** On the saddle, hands on the bar. */
const RIDE: Stance = {
  width: 0.1,
  stagger: 0,
  hold: false,
  tracks: {
    hip: [[0, 0, 0.05, 0.2]],
    turn: [[0, -0.22, 0, 0]],
    spine: [[0, 0.3, 0, 0]],
    head: [[0, -0.1, 0, 0]],
    handL: [[0, -0.27, 1.02, -0.2]],
    handR: [[0, 0.27, 1.02, -0.2]],
    elbowL: [[0, -0.8, -0.5, 0.3]],
    elbowR: [[0, 0.8, -0.5, 0.3]],
    footL: [[0, -0.1, 0.42, 0.12]],
    footR: [[0, 0.1, 0.18, -0.05]],
    step: [[0, 1, 1]],
    toe: [[0, 0, 0]],
    reach: [[0, 1, 1]],
    curl: [[0, 0.85, 0.85]],
  },
};
const MANY = 44;

export class BicycleSet extends RumourSet {
  private readonly bike;
  private readonly bunch = new Group();
  private readonly many: InstancedMesh;
  private readonly one: Mesh;
  private readonly flag = new Group();
  private readonly case_: Object3D;
  private readonly lines: LineSegments[] = [];
  private readonly rope = new LineBasicMaterial({
    color: '#e8e2d2',
    fog: false,
  });
  constructor(kit: Kit) {
    super(kit);
    const { shop } = this;
    this.bike = bicycle(shop);
    this.own('bicycle', this.bike);
    // One balloon; and the same shape forty times.
    this.one = balloon(shop, BALLOONS[0]);
    this.many = new InstancedMesh(
      this.one.geometry,
      shop.material(
        'balloons',
        () =>
          new MeshPhysicalMaterial({
            roughness: 0.18,
            clearcoat: 0.6,
            clearcoatRoughness: 0.1,
            emissive: '#1c1210',
          }),
      ),
      MANY,
    );
    this.many.castShadow = true;
    this.many.frustumCulled = false;
    const strings: number[] = [];
    for (let i = 0; i < MANY; i += 1) {
      // On a round heap: the same distance to each other everywhere.
      const h = 1 - (i / (MANY - 1)) * 1.45,
        r = Math.sqrt(Math.max(0, 1 - h * h)),
        a = i * 2.39996;
      p.set(Math.cos(a) * r * 1.02, 3.05 + h * 1.0, Math.sin(a) * r * 1.02);
      q.setFromUnitVectors(
        s.set(0, 1, 0),
        new Vector3(p.x, p.y - 1.7, p.z).normalize(),
      );
      m.compose(p, q, s.setScalar(1.45));
      this.many.setMatrixAt(i, m);
      this.many.setColorAt(i, new Color(BALLOONS[i % BALLOONS.length]));
      // All tied to the carrier behind the saddle.
      strings.push(p.x, p.y, p.z, 0, 0.8, 0.6);
    }
    this.bunch.add(this.many, this.line(strings));
    const single = new Group();
    this.one.position.y = 1.75;
    single.add(this.one, this.line([0, 1.75, 0, 0, 0.8, 0.6]));
    single.name = 'single';
    const all = new Group();
    all.add(this.bunch, single);
    this.own('balloons', all);
    const cloth = banner(shop, 'CYCLE AIR', 'Flight 1. Bring your own helmet.');
    cloth.position.x = -2.9;
    this.flag.add(
      cloth,
      this.line([-1.35, 0.33, 0, 0, 0, 0, -1.35, -0.33, 0, 0, 0, 0]),
    );
    this.own('banner', this.flag);
    this.case_ = this.own('suitcase', suitcase(shop, 'LHE', 'MURREE'));
    this.usual(['bench', 'bin', 'bag', 'ball']);
  }
  private line(points: number[]): LineSegments {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(points, 3));
    const l = new LineSegments(g, this.rope);
    this.lines.push(l);
    return l;
  }
  long(level: number): number {
    return [6, 7, 7.2, 7.2][level]!;
  }
  solids(): readonly Solid[] {
    return this.level === 0 ? [[0, 0, 0.7]] : [[-4.4, -2.6, 0.7]];
  }
  private ride(
    x: number,
    y: number,
    z: number,
    bank: number,
    dt: number,
    roll: number,
  ) {
    const { bike } = this;
    const yaw = -Math.PI / 2;
    bike.position.set(x, y, z);
    bike.rotation.set(0, yaw, 0);
    for (const w of bike.wheels) w.rotation.x -= (roll * dt) / 0.34;
    const all = this.things.get('balloons')!;
    all.position.set(x - 0.2, y, z);
    all.rotation.set(bank * 0.6, 0, bank);
    this.flag.position.set(x - 0.62, y + 0.72, z);
    this.case_.position.set(x - 0.52, y + 0.42, z - 0.2);
    this.case_.rotation.y = Math.PI;
    const rider = this.who(0);
    if (this.level > 0) {
      const { at } = this.kit;
      rider.athlete.at.x = at.x + x;
      rider.athlete.at.z = at.z + z;
      rider.lift = y;
      rider.athlete.at.y = at.y + y;
    }
  }
  protected open(level: number): void {
    this.bunch.visible = level > 0;
    this.one.parent!.visible = level === 0;
    if (level === 0) {
      this.ride(0, 0, 0, 0, 0, 0);
      this.put(0, 0.1, 0.75, Math.PI);
      this.put(1, 2.2, 0.2, Math.PI * 0.6);
      this.put(2, -2.2, 0.1, -Math.PI * 0.6);
      this.put(3, -2.6, -2.4, Math.PI);
      this.put(4, 2.6, -2.6, Math.PI);
      return;
    }
    this.put(0, -3.6, -0.8, -Math.PI / 2);
    this.who(0).stand(RIDE);
    this.who(0).quiet = true;
    this.ride(level === 1 ? -3.8 : -4.4, level === 1 ? 0 : 1.9, -0.8, 0, 0, 0);
    this.put(1, 2.4, 1.6, Math.PI * 0.5);
    this.put(2, -1.9, 1.9, -Math.PI * 0.8);
    this.put(3, -2.2, -3.3, 0);
    this.put(4, 2.9, -3, Math.PI * 0.8);
  }
  protected act(t: number, dt: number): void {
    const { level } = this;
    if (level === 0) {
      const all = this.things.get('balloons')!;
      all.rotation.z = Math.sin(t * 1.7) * 0.12;
      all.rotation.x = Math.sin(t * 1.1) * 0.09;
      this.cue(0.4, () => this.sound('fx-rumours-squeak', 0, 1.8, 0));
      this.cue(1.2, () => this.who(0).play(HANDS_ON_HIPS));
      this.cue(2.2, () => {
        this.who(1).play(CLAP);
        this.sound('clap-other', 2.2, 1.3, 0.2, { gain: 0.6 });
      });
      this.cue(3.2, () => this.sound('fx-rumours-bell', 0, 1, -0.3));
      this.watch(0, 0, 1.9, 0, false);
      for (const i of [1, 2]) this.watch(i, 0, 1.6, 0);
      return;
    }
    const from = level === 1 ? -3.8 : -4.4;
    const k = ramp(t, 0.3, level === 1 ? 5.8 : 5.2);
    const x = from + (level === 1 ? 4.4 : 5.6) * k;
    const y =
      level === 1
        ? 2.35 * ramp(t, 1.6, 5) + Math.sin(t * 2) * 0.05 * ramp(t, 3, 4)
        : 1.9 + 0.5 * ramp(t, 0, 4) + Math.sin(t * 2) * 0.09;
    this.ride(
      x,
      y,
      -0.8,
      Math.sin(t * 1.5) * 0.06,
      dt,
      level === 1 ? 3.4 * (1 - ramp(t, 2, 6)) : 2,
    );
    if (level > 1) {
      this.flag.rotation.y = Math.sin(t * 2.2) * 0.12;
      this.flag.rotation.z = Math.sin(t * 1.7) * 0.05;
    } else this.flag.rotation.set(0, 0, 0);
    this.cue(0.35, () => this.sound('fx-rumours-bell', x, 1, -0.8));
    this.cue(1.6, () => {
      this.sound('fx-rumours-squeak', x, 2, -0.8);
      this.sound('fx-rumours-swirl', x, 2, -0.8, { gain: 0.6 });
      if (level === 1) this.dust(x, -0.8, 0.8, 18);
      for (let i = 1; i < 5; i += 1)
        this.who(i).play(i % 2 ? HANDS_ON_HEAD : CALL_FOR_IT);
      this.sound('fx-laughs-gasp', 0, 1.5, 1);
    });
    this.cue(3.6, () => {
      this.sound('fx-rumours-bell', x, 3, -0.8);
      this.who(2).play(LEAP);
      this.who(1).play(CALL_FOR_IT);
      this.who(3).play(CALL_FOR_IT);
    });
    this.cue(4.2, () =>
      this.sound('fx-laughs-cheer', 0, 1.5, 1, { gain: 0.8 }),
    );
    this.cue(5.1, () => {
      this.who(1).play(POINT);
      this.who(4).play(POINT_PASSER);
      this.who(2).play(CLAP);
    });
    if (level > 1) {
      this.cue(0.8, () => this.sound('fx-rumours-flap', x - 3, 2.6, -0.8));
      this.cue(2.4, () =>
        this.sound('fx-rumours-flap', x - 3, 2.6, -0.8, { rate: 0.85 }),
      );
      this.cue(4.6, () => this.sound('fx-rumours-flap', x - 3, 2.6, -0.8));
    }
    for (let i = 1; i < 5; i += 1) this.watch(i, x, y + 1.4, -0.8);
  }
  shot(t: number, eye: Vector3, target: Vector3): void {
    if (this.level === 0) {
      eye.set(2.1 - t * 0.08, 1.5, 4 - t * 0.1);
      target.set(0, 1.15, 0);
    } else if (this.level === 1) {
      eye.set(-1.6 + t * 0.35, 1.1, 7 - ramp(t, 1, 6) * 0.3);
      target.set(
        this.bike.position.x * 0.7,
        1.2 + this.bike.position.y * 0.95,
        -0.8,
      );
    } else {
      eye.set(-0.6 + t * 0.12, 1.5, 8.2);
      target.set(this.bike.position.x * 0.75 - 0.9, 2.9, -0.8);
    }
  }
  override dispose(): void {
    super.dispose();
    this.many.dispose();
    this.lines.forEach((l) => l.geometry.dispose());
    this.rope.dispose();
  }
}

// ---------------------------------------------------------------- the water cooler

export class CoolerSet extends RumourSet {
  private readonly water = new Group();
  private readonly lake: Mesh;
  private readonly column: Mesh;
  private readonly rings: Mesh[];
  private readonly croc;
  private readonly card: Object3D;
  private readonly duck: Object3D;
  private spray = 0;
  constructor(kit: Kit) {
    super(kit);
    const { shop } = this;
    this.own('cooler', cooler(shop), 0, -2.4);
    this.lake = pond(shop);
    this.lake.position.y = 0.03;
    this.column = shop.mesh(
      new CylinderGeometry(0.34, 0.2, 1, 24, 14, true).translate(0, 0.5, 0),
      shop.material('jet', () =>
        flowing(
          'jet',
          {
            color: '#dff3f8',
            roughness: 0.1,
            transparent: true,
            opacity: 0.7,
            side: DoubleSide,
            depthWrite: false,
          },
          {
            map: 'float a = atan(vO.z, vO.x); float n = nValue(vec2(a * 5.0, vO.y * 9.0 - uTime * 9.0)); diffuseColor.a = smoothstep(0.25, 0.75, n) * 0.75 * (1.0 - 0.4 * vO.y); diffuseColor.rgb = mix(vec3(0.55, 0.78, 0.85), vec3(1.0), n);',
          },
        ),
      ),
      undefined,
      undefined,
      false,
    );
    this.column.position.set(0, 1.35, -2.4);
    this.column.userData.air = true;
    this.rings = [0, 1, 2].map(() => {
      const r = ripple(shop);
      r.userData.air = true;
      return r;
    });
    this.water.add(this.lake, this.column, ...this.rings);
    this.own('water', this.water);
    this.croc = crocodile(shop);
    this.own('crocodile', this.croc);
    this.card = this.own(
      'card',
      neckCard(shop, ['STUDENT', 'Sem. 1', 'Swimming'], 0.3, '#1b6fb5'),
    );
    this.duck = this.own('duck', rubberDuck(shop));
    this.usual(['bench', 'cone', 'bag']);
  }
  long(level: number): number {
    return [6, 6.8, 7.2, 7.2][level]!;
  }
  solids(): readonly Solid[] {
    return [
      [0, -2.4, 0.62],
      ...(this.level > 1
        ? ([
            [-1.5, 0.6, 0.75],
            [-0.7, 0.6, 0.6],
          ] as const)
        : []),
    ];
  }
  protected open(level: number): void {
    this.column.visible = level > 0;
    this.column.scale.set(1, 0.01, 1);
    this.lake.scale.setScalar(level === 0 ? 0.3 : level === 1 ? 0.6 : 5.6);
    this.lake.position.set(
      0,
      0.03,
      level === 0 ? -1.85 : level === 1 ? -1.5 : -0.3,
    );
    this.duck.scale.setScalar(level === 0 ? 0.8 : 1.6);
    this.duck.position.set(
      level === 0 ? 0.12 : 2.3,
      0.02,
      level === 0 ? -1.8 : 0.9,
    );
    this.duck.rotation.y = 2.4;
    this.rings.forEach((r) => (r.visible = false));
    this.spray = 0;
    if (level === 0) {
      this.put(0, 1.05, -1.3, Math.PI * 0.25);
      this.put(1, -1.3, -1.1, -Math.PI * 0.25);
      this.put(2, -2.6, -2.6, -Math.PI / 2);
      this.put(3, 2.8, -3, Math.PI * 0.8);
      this.put(4, 3.2, 0.6, Math.PI * 0.6);
    } else if (level === 1) {
      this.put(0, 0.5, -0.9, 0);
      this.put(1, -1.7, -0.4, -0.5);
      this.put(2, 2.2, -0.6, 0.5);
      this.put(3, -3.2, 0.9, -0.6);
      this.put(4, 3.2, 1.6, 0.7);
    } else {
      this.croc.rotation.y = level === 2 ? 2.35 : -0.75;
      this.put(0, 1.9, -1.2, 1);
      this.put(1, -3.4, -0.6, -1.2);
      this.put(2, 3.3, 0.3, 1.2);
      this.put(3, -3, 2.3, -0.8);
      this.put(4, 1.6, 2.2, 0.6);
      this.placeCroc(level === 2 ? -0.9 : 0, 0);
    }
  }
  private placeCroc(y: number, t: number): void {
    const { croc, card } = this;
    croc.position.set(-1.2, y + Math.sin(t * 1.6) * 0.02, 0.6);
    croc.jaw.rotation.x =
      0.12 + 0.55 * Math.max(0, Math.sin(t * 1.7 - 0.6)) ** 2;
    croc.tail.forEach(
      (o, i) => (o.rotation.y = Math.sin(t * 2.4 - i * 0.8) * 0.28),
    );
    // Round the neck, the card on the side that nobody sees at once.
    croc.updateWorldMatrix(true, true);
    p.set(0, 0.42, -0.5).applyQuaternion(croc.quaternion).add(croc.position);
    card.position.copy(p);
    card.rotation.set(0, croc.rotation.y + Math.PI / 2, 0);
    card.scale.setScalar(0.85);
  }
  protected act(t: number, dt: number): void {
    const { level } = this;
    if (level === 0) {
      const n = Math.floor((t - 0.4) / 0.85);
      for (let i = 0; i < 7; i += 1)
        this.cue(0.4 + i * 0.85, () => {
          this.kit.drops?.one(
            this.spot(-0.17, 0.92, -2.03),
            0,
            -0.2,
            0,
            0.022,
            '#cfeaf2',
            0.5,
            this.kit.at.y,
          );
          this.sound('fx-farewell-drip', 0, 0.2, -1.9, {
            gain: 1.2,
            delay: 0.36,
          });
        });
      const since = t - 0.4 - n * 0.85 - 0.4;
      const r = this.rings[0]!;
      r.visible = n >= 0 && since > 0 && since < 0.4;
      r.position.set(-0.1, 0.04, -1.85);
      r.scale.setScalar(0.04 + since * 0.5);
      this.cue(1.6, () => this.who(0).play(ARGUE));
      this.cue(3.4, () => this.who(1).play(GIGGLE));
      for (const i of [0, 1]) this.watch(i, 0, 0.4, -1.9);
      return;
    }
    flow.value += dt;
    const boom = level === 1 ? 1.5 : 0;
    const high =
      level === 1
        ? 5.2 * spring(t, boom, 1.3)
        : 5.2 * (0.9 + 0.1 * Math.sin(t * 5));
    this.column.scale.set(1 + 0.1 * Math.sin(t * 23), Math.max(0.01, high), 1);
    this.column.visible = high > 0.05;
    if (level === 1) {
      const wide = ramp(t, 1.6, 5.4);
      this.lake.scale.setScalar(0.6 + 5 * wide);
      this.lake.position.z = -1.5 + 1.2 * wide;
      for (const at of [0.3, 0.7, 1.05])
        this.cue(at, () => {
          this.sound('fx-farewell-drip', 0, 0.3, -2, {
            gain: 1.5,
            rate: 1 + at * 0.4,
          });
          this.who(0).play(POINT);
        });
      this.things.get('cooler')!.rotation.z =
        t < boom ? Math.sin(t * 60) * 0.012 * t : 0;
      this.cue(boom, () => {
        this.thud(0, -2.4, 0.9);
        this.sound('fx-rumours-splosh', 0, 2, -2.4, { gain: 1.4 });
        for (let i = 0; i < 5; i += 1) this.who(i).play(LEAP);
        this.sound('fx-laughs-yelp', 0.5, 1.5, -0.5);
      });
      this.cue(2.7, () => {
        this.walk(0, 1.4, 2.1, 3.4);
        this.walk(1, -2.8, 2, 3.4);
        this.walk(2, 3.5, 0.6, 3.4);
      });
      this.cue(4.6, () => {
        this.who(0).play(HANDS_ON_HEAD);
        this.who(1).play(HANDS_ON_HEAD);
        this.who(3).play(CALL_FOR_IT);
        this.who(2).play(LEAP);
        this.sound('fx-laughs-crowd', 0, 1.5, 1, { gain: 0.7 });
        for (let i = 0; i < 5; i += 1) this.watch(i, 0, 3.5, -2.4);
      });
    } else {
      const up = level === 2 ? -0.9 + 0.86 * ramp(t, 2.1, 3.4) : -0.04;
      this.placeCroc(up, t);
      this.cue(level === 2 ? 2.4 : 0.8, () => {
        this.sound('fx-rumours-splosh', -1.2, 0.2, 0.6, { gain: 1.1 });
        this.kit.drops?.splash(
          this.spot(-1.2, 0.2, 0.6),
          ['#d5edf2', '#9fcbd4'],
          44,
          3.4,
          0.045,
          this.kit.at.y,
        );
      });
      this.cue(3.3, () => {
        for (let i = 0; i < 5; i += 1)
          this.who(i).play(i % 2 ? LEAP : HANDS_ON_HEAD);
        this.sound(
          level === 2 ? 'fx-laughs-gasp' : 'fx-laughs-crowd',
          0,
          1.5,
          0.6,
        );
      });
      this.cue(4, () => {
        this.sound('fx-rumours-snap', -1.6, 0.4, 1);
        this.walk(1, -4.4, -1.4, 3);
        if (level === 2) this.walk(4, 3, 3, 3.2);
      });
      this.cue(5.4, () => {
        this.sound('fx-rumours-snap', -1.6, 0.4, 1);
        this.who(0).play(level === 3 ? CLAP : ARGUE);
        this.who(2).play(POINT);
        this.who(3).play(level === 3 ? CALL_FOR_IT : POINT);
      });
      if (t > 1.2) for (let i = 0; i < 5; i += 1) this.watch(i, -1.2, 0.5, 0.6);
    }
    if (t > boom) {
      this.loop('fx-rumours-jet', {
        gain: Math.min(1, high / 4),
        at: [0, 2.5, -2.4],
      });
      this.spray += dt;
      while (this.spray > 0.022) {
        this.spray -= 0.022;
        const a = this.kit.random() * TAU,
          v = 0.6 + this.kit.random() * 1.7;
        this.kit.drops?.one(
          this.spot(0, 1.4 + high * 0.92, -2.4),
          Math.cos(a) * v,
          1.2 + this.kit.random() * 1.6,
          Math.sin(a) * v,
          0.03 + this.kit.random() * 0.035,
          '#d8eff5',
          1.8,
          this.kit.at.y,
        );
      }
      this.rings.forEach((r, i) => {
        const f = (t * 0.7 + i / 3) % 1;
        r.visible = true;
        r.position.set([1.4, -1.7, 0.7][i]!, 0.045, [-0.6, -1.1, 1.1][i]!);
        r.scale.setScalar(0.1 + f * 0.9);
      });
    }
    this.duck.position.y = 0.02 + Math.sin(t * 2.6) * 0.015;
    this.duck.rotation.y = 2.4 + Math.sin(t * 0.8) * 0.3;
  }
  shot(t: number, eye: Vector3, target: Vector3): void {
    if (this.level === 0) {
      eye.set(1.2 - t * 0.1, 1.2, 1.5 - t * 0.12);
      target.set(0, 0.65, -2.1);
    } else if (this.level === 1) {
      eye.set(-2.4 + t * 0.3, 1.3 + ramp(t, 1.5, 5) * 0.9, 6.8);
      target.set(0, 1 + ramp(t, 1.5, 3) * 1.7, -2);
    } else {
      eye.set(
        1.6 - t * 0.35,
        1.35 + (this.level === 3 ? 0.8 : 0),
        6.4 - ramp(t, 2, 6) * 0.9,
      );
      target.set(-0.5, 0.95, -0.3);
    }
  }
}
